"""取已复核的合并现金流、债务及分红回购数据并核对跨表关系。"""
from datetime import date
import math

import openpyxl


def records(book, tab, fields):
    rows = book[tab].iter_rows(min_row=2, values_only=True)
    return [dict(zip(fields.split(), row)) for row in rows if row and row[0] is not None]


def check(actual, expected, context):
    if not math.isclose(actual, expected, rel_tol=1e-9, abs_tol=1e-6):
        raise ValueError(f"{context} 核对失败，表内 {actual}，复算 {expected}")


def financial_detail(book, repurchase_path, fin, dividends):
    fields = ('period ocf capex fcf net conversion money cash principal due '
              'leaseLong leaseCurrent leases debt debtAll netEx netIncl approx')
    flow = {key: records(book, name+'现金与负债', fields)
            for key, name in [('annual','年度'), ('q','季度')]}
    for key, items in flow.items():
        if [r['period'] for r in items] != [r['period'] for r in fin[key]]:
            raise ValueError('现金流与财务报告期不一致')
        for r in items:
            period = r['period']
            check(r['fcf'], r['ocf']-r['capex'], period+'自由现金流')
            check(r['approx'], r['cash']-r['principal']-r['due']-r['leaseLong'], period+'净现金估算')
            if r['leaseCurrent'] is not None:
                check(r['leases'], r['leaseLong']+r['leaseCurrent'], period+'租赁负债')
                check(r['netEx']-r['netIncl'], r['leases'], period+'净现金差额')
                check(r['cash']-r['debtAll'], r['netIncl'], period+'含租赁净现金')
            r['conversion'] *= 100
    for y, ref in zip(flow['annual'], fin['annual']):
        check(y['ocf'], ref['ocf'], y['period']+'经营净现金流')
        for k in ('ocf','capex','fcf','net'):
            check(y[k], sum(r[k] for r in flow['q'] if r['period'][:4]==y['period']), y['period']+k)
    fin['cash'] = flow
    payments = records(book, '分红实施', 'year stage ps amount date url')
    dividends['payments'] = payments
    for year in dividends['annual']:
        paid = [r for r in payments if r['year']==year['period']]
        if paid and any(p['stage']=='末期' for p in paid):
            check(sum(p['ps'] for p in paid),year['ps'],year['period']+'每股分红')
            year['actual'] = sum(p['amount'] for p in paid)/1e8
            year['ratio'] = 100*year['actual']/year['np']

    buy = openpyxl.load_workbook(repurchase_path, data_only=True)
    batches = records(buy,'回购汇总','market start end shares amount low high avg status cancel url')
    daily = records(buy,'H股回购(2026逐日)','date shares high low amount cumulative total')
    daily = [d for d in daily if str(d['date']).startswith('2026-')]
    for row in batches:
        check(row['shares']*row['avg'], row['amount'], row['market']+'回购均价')
        if row['market']=='H股' and row['start'][:4]=='2026':
            days = [d for d in daily if row['start']<=d['date']<=row['end']]
            check(sum(d['shares'] for d in days)*10000,row['shares'],'H 股回购数量')
            if abs(sum(d['amount'] for d in days)*10000-row['amount'])>len(days)*50:
                raise ValueError('H 股回购逐日金额超出舍入误差')
    return {'batches': batches,'daily': daily,'limit':buy['数据说明']['B12'].value}


def disclosures(book):
    """原始累计数据同时用于盈利归因和按公告日回测。"""
    reports, half = {}, {}
    for r in book['季度底稿'].iter_rows(min_row=2, max_col=14, values_only=True):
        key = r[0]
        if not key or key < '2021Q1':
            continue
        if key in reports or len(r)<14 or any(v is None for v in r[8:14]):
            raise ValueError(f'季度底稿 {key} 重复或 I:N 缺项')
        reports[key] = dict(source=r[8], release=date.fromisoformat(str(r[9])[:10]).isoformat(), pretax=r[10],
                            net=r[11], parent=r[12], shippingEbitCNY=r[13])
    for r in book['业务底稿'].iter_rows(min_row=2, max_col=12, values_only=True):
        key = str(r[0])
        if not key.endswith('H1'):
            continue
        if key in half or any(v is None for v in (*r[1:6], r[9], r[10])):
            raise ValueError(f'业务底稿 {key} 重复或缺少成本、码头数据')
        half[key] = dict(equip=r[1], voyage=r[2], vessel=r[3], other=r[4],
                         total=r[5], revenue=r[9], cost=r[10],
                         report=reports[key[:4]+'Q2']['source'])
    return reports, half


def profit_and_returns(reports, annual_dividends, fin, dividends):
    for annual in (False, True):
        for row in fin['annual' if annual else 'q']:
            key = row['period'] + ('Q4' if annual else '')
            prev = key[:5]+str(int(key[-1])-1) if not annual and key[-1]!='1' else None
            if key not in reports or (prev and prev not in reports):
                raise ValueError(key+' 缺少原报累计利润')
            def period(field):
                return (reports[key][field] - (reports[prev][field] if prev else 0))/1e8
            ship = period('shippingEbitCNY')
            pretax, net, parent = [period(k) for k in ('pretax','net','parent')]
            values = dict(ship=ship,other=pretax-ship,tax=net-pretax,minority=parent-net,
                          basis=row['np']-parent)
            check(sum(values.values()),row['np'],key+'归母利润勾稽')
            row['bridge'] = dict(**values,url=reports[key]['source'])
    for y, row in zip(dividends['annual'], annual_dividends):
        key = y['period']+'Q4'
        y['url'] = reports[key]['source']
        raw = dict(reportedDividend=row['方案现金分红（亿元）'], countedBuyback=row['计入分红的回购（亿元）'],
                   reportedTotal=row['披露合计（亿元）'], reportedRatio=row['披露比例（%）'])
        if any(v is not None for v in raw.values()):
            check(raw['reportedDividend']+(raw['countedBuyback'] or 0),raw['reportedTotal'],key+'年报分红')
            y.update(raw)
        if row['实际回购付款（元）'] is not None and y.get('actual') is not None:
            y['buyback'] = row['实际回购付款（元）']/1e8
            y['combined'] = y['actual']+y['buyback']
            y['combinedRatio'] = y['combined']/y['np']*100 if y['np']>0 else None
