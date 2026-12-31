"""季度临近末期的条件测算，目标季实际财务值仅用于事后评分。"""
from datetime import date, timedelta
from statistics import mean, median

import openpyxl

from quarterly_analysis import quarter, label
from effective_rates import enrich


def first_day(q):
    return date(q//4, 3*(q%4)+1, 1)


def build_forecasts(macro, sse, quarterly, fx, statements):
    sample = {}
    for r in quarterly['ops']:
        key = int(r['d'][:4])*4+int(r['d'][-1])-1
        rec = statements.get(r['d'])
        old = statements.get(label(key-1)) if key%4 else dict(pretax=0,net=0,parent=0)
        if not rec or not old or r['business'] is None:
            continue
        dom = r['routes'][3]
        foreign = sum(x['vol']*x['usd'] for i,x in enumerate(r['routes']) if i!=3)/(r['vol']-dom['vol'])
        sample[key] = dict(d=r['d'], release=rec['release'], url=rec['source'],
                           vol=r['vol'], foreign=foreign, domestic=dom['cny'],
                           domesticShare=dom['vol']/r['vol'], other=r['business']-r['freight'],
                           spread=r['business']-r['unit'],ebit=r['ebit'],unit=r['unit'],
                           ytd=rec['parent']/1e8,
                           **{k:(rec[k]-old[k])/1e8 for k in ('pretax','net','parent')})

    weekly = {}
    sheet=openpyxl.load_workbook(sse,read_only=True,data_only=True)['SCFI&CCFI']
    for d,_,_,value,*_ in sheet.iter_rows(min_row=2,values_only=True):
        if d and isinstance(value,(float,int)) and value>0:
            weekly[date.fromisoformat(str(d)[:10])] = value
    rates = {x['t']:x for x in quarterly['rates']}
    months = [(date.fromisoformat(x['d']+'-01'),x['rate']) for x in fx]
    def growth(a,b):
        return (a/b-1)*100
    changes = []
    for k,row in sorted(sample.items()):
        if k-1 not in sample or k not in rates:
            continue
        item=rates[k]
        if not all(item[t] and item[t]['prev'] for t in ('ccfi','scfi')):
            continue
        changes.append(dict(d=row['d'],t=k,foreign=growth(row['foreign'],sample[k-1]['foreign']),
                            **{t:growth(item[t]['value'],item[t]['prev']) for t in ('ccfi','scfi')}))

    asof = date.fromisoformat(quarterly['asof'])
    forecasts=[]
    latest=quarterly['ops'][-1]['d']
    last_key=int(latest[:4])*4+int(latest[-1])-1
    # 跨季等待财报时冻结在首个未披露季度末，避免新季度进度重置回测。
    target=last_key+1
    elapsed=92 if asof>=first_day(target+1) else (asof-first_day(target)).days+1
    for k in range(min(rates)+1,last_key+2):
        start=first_day(k)
        cutoff=min(first_day(k+1)-timedelta(days=1),start+timedelta(days=elapsed-1),asof)
        record=dict(d=label(k),base=label(k-1),cutoff=cutoff.isoformat())
        forecasts.append(record)
        def skip(message):
            record['reason']=message
        prev=sample.get(k-1)
        if not prev:
            skip('缺上季公告底稿')
            continue
        record['release']=prev['release']
        if cutoff<start or prev['release']>record['cutoff']:
            skip('截点时上季财报尚未披露')
            continue
        known={j:r for j,r in sample.items() if j<k and r['release']<=record['cutoff']}
        pairs=[x for x in changes if x['t'] in known and x['t']-1 in known]
        if len(pairs)<8:
            skip('训练样本不足 8 季')
            continue
        observations=sorted(d for d in weekly if start<=d<=cutoff)
        if not observations or not rates.get(k-1,{}).get('ccfi'):
            skip('缺可比 CCFI')
            continue
        # 无截距最小二乘。0% 指数变化对应 0% 外贸单箱收入变化。
        denominator=sum(x['ccfi']**2 for x in pairs)
        if not denominator:
            skip('指数样本无变化')
            continue
        beta=sum(x['ccfi']*x['foreign'] for x in pairs)/denominator
        signal=growth(mean(weekly[d] for d in observations),rates[k-1]['ccfi']['value'])
        # 月均汇率保守滞后到下月 15 日，绝不使用目标季度最终均值。
        available=[(d,v) for d,v in months if (d.replace(day=28)+timedelta(days=4)).replace(day=15)<=cutoff]
        current=[v for d,v in available if d>=start]
        history=range(k-4,k)
        quarterly_fx={j:[v for d,v in available if quarter(d)==j] for j in history}
        if not current or any(j not in known or len(quarterly_fx[j])!=3 for j in history):
            skip('缺已知汇率或连续四季利润')
            continue
        def total(field):
            return sum(known[j][field] for j in history)
        if total('pretax')<=0 or total('net')<=0:
            skip('税率或归母比例不适用')
            continue
        residual=median(known[j]['pretax']-known[j]['ebit']*mean(quarterly_fx[j]) for j in history)
        assumptions=dict(foreign=beta*signal,domestic=0,volume=0,spread=prev['spread'],
                         fx=mean(current),residual=residual,tax=100*(1-total('net')/total('pretax')),
                         minority=100*(1-total('parent')/total('net')))
        record.update(anchor=prev,inputs=assumptions,beta=beta,n=len(pairs),signal=signal,
                      weeks=len(observations),lastWeek=observations[-1].isoformat(),
                      fxMonth=available[-1][0].strftime('%Y-%m'),remaining=4-k%4,
                      booked=prev['ytd'] if k%4 else 0)
        if k in sample and sample[k]['release']<=asof.isoformat():
            record['actual']=sample[k]['parent']
    effective = enrich(macro, weekly, sample, forecasts, first_day, asof)
    return dict(changes=changes,forecasts=forecasts,day=elapsed,effective=effective)
