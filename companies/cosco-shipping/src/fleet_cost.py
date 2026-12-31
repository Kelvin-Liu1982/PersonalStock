"""主看板的船队快照、半年报成本与月均汇率。"""
from datetime import date

from build_weekly_pages import read_alphaliner


def fleet_cost(macro, alpha, ops, annual, reports):
    fields = ('equip', 'voyage', 'vessel', 'other')
    half = []
    for period, raw in sorted(reports.items()):
        quarters = [r for r in ops if r['d'] in (period[:4]+'Q1', period[:4]+'Q2')]
        if len(quarters) != 2:
            raise ValueError(period+' 缺少上半年货量')
        half.append(dict(period=period, vol=sum(r['vol'] for r in quarters),
                         report=raw['report'], **{k: raw[k]/1e8 for k in (*fields,'total')}))
    for r in half + annual:
        if abs(sum(r[k] for k in fields)-r['total']) > 1e-6 or r['vol'] <= 0:
            raise ValueError(r['period']+' 航运成本分项或货量异常')

    fleet = []
    for r in read_alphaliner(alpha):
        total = r['cosco']
        split = (r['_split_gap'] == 0)
        row = {k:r[k] for k in ('d','cosco','cosco_ships','fleet','share','rank','order','order_ships')}
        row.update(owned=r['owned'] if split else None, charter=r['chart'] if split else None,
                   mismatch=r['_split_bad'] or r['_split_gap'] not in (0,None),
                   ownPct=100*r['owned']/total if split and total else None,
                   orderPct=100*r['order']/total if total and r['order'] is not None else None)
        fleet.append(row)
    fx = []
    for month, value in macro['美元兑人民币(月均)'].iter_rows(min_row=2, max_col=2, values_only=True):
        if month is None and value is None:
            continue
        key = str(month)[:7]
        date.fromisoformat(key+'-01')
        if value is None or not float(value)>0:
            raise ValueError(key+' 月均汇率缺失或无效')
        fx.append(dict(d=key, rate=float(value)))
    if [r['d'] for r in fx] != sorted({r['d'] for r in fx}):
        raise ValueError('月均汇率日期应递增且唯一')
    return dict(half=half, fleet=fleet, fx=fx)
