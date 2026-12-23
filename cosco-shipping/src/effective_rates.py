"""Walk-forward freight estimates and lagged VLSFO snapshots for the freight and cost model."""
from datetime import date, timedelta
from statistics import mean
from quarterly_analysis import label, quarter
from update_bunker import SOURCE, weekly_prices

LAGS = (0, 2, 4, 6, 8)


def window(series, start, end, lag, fuel=False):
    offset = timedelta(weeks=lag)
    left, right = start-offset, end-offset
    days = sorted(d for d in series if left <= d <= right)
    # Do not interpret a truncated archive or stale series as a full window.
    if (not days or (days[0]-left).days > 13 or (right-days[-1]).days > 13
            or any((b-a).days > (7 if fuel else 21) for a,b in zip(days,days[1:]))):
        return None
    return dict(value=mean(series[d] for d in days), n=len(days), start=str(days[0]), end=str(days[-1]))


def estimate(rows, current):
    xs = [r['index'] for r in rows]
    ys = [r['foreign'] for r in rows]
    changes = [(b['index']/a['index']-1, b['foreign']/a['foreign']-1)
               for a,b in zip(rows,rows[1:]) if b['t']==a['t']+1]
    if len(changes)<8:
        return None
    mx, my = mean(xs), mean(ys)
    variance = sum((x-mx)**2 for x in xs)
    energy = sum(x*x for x,_ in changes)
    if not variance or not energy:
        return None
    slope = sum((x-mx)*(y-my) for x,y in zip(xs,ys))/variance
    beta = sum(x*y for x,y in changes)/energy
    return [ys[-1]*(1+beta*(current/xs[-1]-1)), my+slope*(current-mx),
            current-mean(r['gap'] for r in rows[-4:]), current-200]


def enrich(macro, weekly, sample, forecasts, first_day, asof):
    prices = {d:v for d,v in weekly_prices(macro).items() if d < asof}
    def period(k, lag, fuel=False, cutoff=None):
        return window(prices if fuel else weekly,first_day(k),
                      cutoff or first_day(k+1)-timedelta(days=1),lag,fuel)

    history = []
    for lag in LAGS:
        rows = []
        for k,a in sorted(sample.items()):
            w = period(k,lag)
            if w and a['release']<=str(asof):
                rows.append(dict(t=k,d=a['d'],index=w['value'],foreign=a['foreign'],
                                 gap=w['value']-a['foreign']))
        history.append(rows)

    trials = []
    for r in forecasts:
        if r.get('reason'):
            continue
        end = date.fromisoformat(r['cutoff'])
        k = quarter(end)
        predicted, windows, fuels = [], [], []
        for lag,rows in zip(LAGS,history):
            known = [a for a in rows if a['t']<k and sample[a['t']]['release']<=r['cutoff']]
            w = period(k,lag,cutoff=end)
            p = estimate(known,w['value']) if w and known and known[-1]['t']==k-1 else None
            predicted.extend(p or [None]*4)
            windows.append(w)
            prev, now = period(k-1,lag,True), period(k,lag,True,end)
            fuels.append(dict(prev=prev,now=now) if prev and now else None)
        # Select only on earlier common folds with outcomes already published.
        past = [errors for release,errors in trials if release<=r['cutoff']]
        losses = [mean(c) for c in zip(*past)]
        valid = [i for i,x in enumerate(predicted) if x is not None and x>0]
        if not valid:
            continue
        pick = min(valid,key=losses.__getitem__) if len(past)>=4 else valid[0]
        e = dict(predicted=predicted,windows=windows,fuels=fuels,pick=pick,prior=len(past))
        r['effective']=e
        if 'actual' in r:
            e['realized']=sample[k]['foreign']
            if all(x is not None for x in predicted):
                trials.append((sample[k]['release'],[abs(x-e['realized']) for x in predicted]))
    return dict(history=history,lags=LAGS,source=SOURCE,
                fuel=[dict(d=str(d),value=v) for d,v in sorted(prices.items())])
