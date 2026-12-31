"""码头业务与行业数据。金额统一亿元，吞吐量万 TEU，同比为百分点数。"""
import re

import openpyxl


def mot_months(book):
    monthly = {}
    for r in book['港口吞吐量&出口'].iter_rows(min_row=2, values_only=True):
        if not r[0] or r[9] is None:
            continue
        d = str(r[0])[:7]
        combined = str(r[11]).replace('–','-').replace(' ','') in ('1-2月合计','1至2月合计')
        if not combined and r[11]!='单月':
            raise ValueError(d+' 统计期间请填单月或 1–2 月合计')
        if combined and not d.endswith('-02'):
            raise ValueError(d+' 合并月份应放在 2 月')
        for key in ([d[:4]+'-01',d] if combined else [d]):
            if key in monthly or r[10] is None or not r[12]:
                raise ValueError(key+' 交通运输部月报重复或缺项')
            monthly[key] = (r[9]/(2 if combined else 1), r[10], r[12])
    return monthly


def port_industry(finance, book, macro, drewry, annual, series, official, interim):
    sources, pmi = {}, {}
    for d, us, eu, *links in macro['PMI明细(月度)'].iter_rows(min_row=2, max_col=6, values_only=True):
        if not d:
            continue
        d = str(d)[:7]
        if d in pmi:
            raise ValueError(d+' PMI 重复')
        pmi[d] = (us,eu)
        sources.update({k:v for k,v in zip(('pmi','us','eu'),links) if v})
    for r in book['港口吞吐量&出口'].iter_rows(min_row=2, values_only=True):
        if r[0] and r[13]:
            sources['exp'] = r[13]
    accounts = {r[0]:r for r in finance['季度底稿'].values}
    def result(period, rev, cost):
        row = accounts[period]
        group_rev, group_cost = row[4]/1e8, row[5]/1e8
        gp = rev-cost
        return dict(d=period.replace('Q2','H1').replace('Q4',''), rev=rev, cost=cost,
                    gp=gp, gm=100*gp/rev, share=100*rev/group_rev, groupGP=group_rev-group_cost,
                    gpShare=100*gp/(group_rev-group_cost), url=row[8])

    half = [result(k[:4]+'Q2',v['revenue']/1e8,v['cost']/1e8)
            for k,v in sorted(interim.items())]
    years = [result(y+'Q4',r,c) for y,r,c in zip(annual['years'],annual['rev'],annual['cost'])]
    equity = {str(r[0]):r[3] for r in book['年度港口吞吐量 (2021-)'].values if isinstance(r[0],int)}
    for row,thru in zip(years,annual['thru']):
        row.update(thru=thru,equity=equity.get(row['d']))

    # 权益量仅在已有同口径累计数时还原单季，不以控股码头吞吐量代替。
    eq = {}
    quarter_rows = {}
    for r in book['季度港口吞吐量(2021-)'].iter_rows(min_row=2, values_only=True):
        if not r[0]:
            continue
        key = str(r[0]).replace(' ','')
        if not re.fullmatch(r'20\d\dQ[1-4]',key):
            continue
        if key in quarter_rows:
            raise ValueError(key+' 季度港口吞吐量重复')
        quarter_rows[key] = r
        if r[7] is not None:
            eq[key] = r[7]
        if r[8] is not None:
            if not key.endswith('Q3'):
                raise ValueError(key+' 前三季累计请填在 Q3 行')
            eq[key[:4]+'M9'] = r[8]
        if r[9]:
            sources[key[-2:].lower()] = r[9]
    for key,n in list(eq.items()):
        if not key.endswith('M9'):
            continue
        y = key[:4]
        if y+'Q1' in eq and y+'Q3' in eq:
            eq.setdefault(y+'Q2',n-eq[y+'Q1']-eq[y+'Q3'])
        if equity.get(y):
            eq.setdefault(y+'Q4',round(equity[y]*10000)-n)
    quarters = []
    for d,r in quarter_rows.items():
        quarters.append(dict(d=d,thru=r[1],controlled=r[3],equity=eq[d]/1e4 if d in eq else None,
                             yoy=r[2]*100 if r[2] is not None else None))

    monthly = {}
    for i,d in enumerate(series['de_dates']):
        if d in monthly:
            raise ValueError(d+' 港口吞吐量与出口月份重复')
        row = monthly[d] = dict(d=d)
        if series['thru'][i] is not None or series['thru_y'][i] is not None:
            row['thru'] = series['thru'][i]
        row['exp'] = series['exp'][i]
        if d in official:
            row['mot'] = official[d][2]
        for k in ('thru_y','exp_y','asean_y','eu_y','us_y'):
            value = series[k][i]
            if value is not None or 'thru' in row:
                row[k] = value*100 if value is not None else None
    dates = sorted(monthly)
    def rolling(d,k):
        y,m = map(int,d.split('-'))
        def get(offset):
            year,month = divmod(y*12+m-1-offset,12)
            return monthly.get(f'{year}-{month+1:02}',{}).get(k)
        values = [get(i) for i in (0,1,2,12,13,14)]
        # 1、2 月合并统计。窗口只含其中一个月时不计算港口滚动同比。
        if None in values or (k=='thru' and m in (1,4)) or not sum(values[3:]):
            return None
        return (sum(values[:3])/sum(values[3:])-1)*100
    for d in dates:
        monthly[d].update(rollThru=rolling(d,'thru'),rollExp=rolling(d,'exp'))
    cst = []
    for r in openpyxl.load_workbook(drewry,data_only=True)['CST'].values:
        d=str(r[0])[:10]
        if re.fullmatch(r'20\d\d-\d\d-\d\d',d) and r[4] is not None:
            cst.append(dict(d=d,window=r[1],plan=r[2],cancel=r[3],blank=r[4]))
    return dict(half=half,annual=years,quarters=quarters,demand=[monthly[d] for d in dates],
                pmi=[dict(d=d,us=v[0],eu=v[1]) for d,v in sorted(pmi.items())],
                cst=sorted(cst,key=lambda x:x['d']),sources=sources)
