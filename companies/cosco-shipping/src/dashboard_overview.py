"""按完整报告期计算经营概览。所有比率使用期间分子、分母重算。"""
import datetime as dt
import re


def overview_data(fin, ops, book):
    income = fin['q']
    cash = fin['cash']['q']
    periods = [r['period'] for r in income]
    if periods != [r['period'] for r in cash] or periods != [r['d'] for r in ops]:
        raise ValueError('概览的利润表、现金流和航运业务季度不一致')
    indexes = [int(d[:4])*4+int(d[-1]) for d in periods]
    if indexes != list(range(indexes[0],indexes[-1]+1)):
        raise ValueError('缺少季度，不能计算累计及 TTM')
    quarters = []
    for f,c,o in zip(income,cash,ops):
        international = [x for j,x in enumerate(o['routes']) if j != 3]
        quarters.append(dict(rev=f['rev'],np=f['np'],deduct=f['deduct'],
                             foreign_volume=sum(x['vol'] for x in international),
                             foreign_revenue=sum(x['vol']*x['usd'] for x in international),
                             ocf=c['ocf'],capex=c['capex'],vol=o['vol'],ebit=o['ebit'],
                             shipping=o['business']*o['vol']/10000 if o['business'] is not None else None,
                             gross=f['rev']*f['gm']/100 if f['gm'] is not None else None))

    def aggregate(end, length):
        window = quarters[end+1-length:end+1]
        def total(key):
            values = [r[key] for r in window]
            return None if None in values else sum(values)
        row = {k:total(k) for k in quarters[0]}
        row.update(start=periods[end+1-length],end=periods[end],
                   foreign=row.pop('foreign_revenue')/row.pop('foreign_volume'),
                   fcf=row['ocf']-row['capex'],unit=row['ebit']*10000/row['vol'],
                   margin=100*row['ebit']/row['shipping'] if row['shipping'] else None,
                   gm=100*row['gross']/row['rev'] if row['gross'] is not None and row['rev'] else None)
        return row

    result = dict(single=[],ytd=[],ttm=[],adjustments={})
    for i,d in enumerate(periods):
        result['single'].append(aggregate(i,1))
        n = int(d[-1])
        if i+1 >= n:
            result['ytd'].append(aggregate(i,n))
        if i >= 3:
            result['ttm'].append(aggregate(i,4))
    for row in book['追溯调整'].iter_rows(min_row=2,values_only=True):
        if not row or not re.fullmatch(r'20\d\d',str(row[0])):
            break
        result['adjustments'].setdefault(str(row[0]),[]).append(
            dict(report=row[1],old=row[2]/1e8,new=row[3]/1e8,reason=row[5].split('，')[0].rstrip('。')))
    return result


def sse_calendar():
    """上海航运交易所 2026、2027 年 SCFI / CCFI 公告。跨年移期按实际发布日列示。"""
    shifts = {'2026-01-02':None,'2026-02-20':None,'2026-05-01':'2026-04-30',
              '2026-06-19':'2026-06-18','2026-09-25':'2026-09-24','2026-10-02':'2026-09-30',
              '2027-01-01':'2026-12-31','2027-02-05':'2027-02-04','2027-02-12':None,
              '2027-10-01':'2027-09-30'}
    days = []
    day = dt.date(2026,1,2)
    while day.year <= 2027:
        published = shifts.get(day.isoformat(),day.isoformat())
        if published:
            days.append(published)
        day += dt.timedelta(days=7)
    return days
