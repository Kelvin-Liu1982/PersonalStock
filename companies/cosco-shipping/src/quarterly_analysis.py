"""按发布日汇总周度指数，按当年累计披露还原集团航运单季数据。"""
import datetime as dt
import math
from statistics import mean

import openpyxl


def quarter(date):
    return date.year * 4 + (date.month - 1) // 3


def label(key):
    return f"{key // 4}Q{key % 4 + 1}"


def freight_data(path, wci_dates, wci):
    # 综合指数直接读长历史表，不和仅当年可用的分航线周表做内连接。
    wb = openpyxl.load_workbook(path, data_only=True)
    records = {k: {} for k in ('scfi', 'ccfi', 'wci', 'ratio')}

    def add(key, date, amount):
        if isinstance(amount, (int, float)) and amount > 0:
            day = dt.date.fromisoformat(str(date)[:10])
            if day in records[key] and records[key][day] != amount:
                raise ValueError(f'{key} {day} 重复且数值不同')
            records[key][day] = amount

    for date, scfi, _, ccfi, *_ in wb['SCFI&CCFI'].iter_rows(min_row=2, values_only=True):
        add('scfi', date, scfi)
        add('ccfi', date, ccfi)
    for date, value in zip(wci_dates, wci):
        add('wci', date, value)
    for day in records['scfi'].keys() & records['ccfi'].keys():
        add('ratio', day, records['scfi'][day] / records['ccfi'][day])

    result = {}
    for key, series in records.items():
        for day, value in sorted(series.items()):
            data = result.setdefault(quarter(day), {}).setdefault(key, [])
            data.append((day.isoformat(), value))

    def stats(index, key, cutoff=None):
        obs = result[index].get(key, [])
        if cutoff:
            obs = [x for x in obs if x[0] <= cutoff]
        if not obs:
            return None
        n = len(obs)
        def avg(seq):
            return mean(v for _, v in seq) if seq else None
        item = dict(value=avg(obs), count=n, end=obs[-1][0])
        for name, offset in [('prev', 1), ('year', 4)]:
            base = result.get(index-offset, {}).get(key, [])
            if name == 'prev':
                item[name] = avg(base)
            if cutoff:
                item[name+'Matched'] = avg(base[:n]) if len(base) >= n else None
        return item

    def snapshot(index, cutoff=None):
        return dict(d=label(index), t=index, **{k: stats(index,k,cutoff) for k in records})
    return [snapshot(i) for i in range(min(result), max(result)+1)], snapshot


def operating_data(wb, names, order, periods):
    reports = {}
    for row in wb['集团披露'].iter_rows(min_row=2, values_only=True):
        if not row[0]:
            continue
        if row[0] in reports:
            raise ValueError(f'集团披露重复期间 {row[0]}')
        reports[row[0]] = row
    usd = {k:r[9] for k,r in reports.items() if r[9] is not None}
    routes = {}
    for row in wb['航线底稿'].iter_rows(min_row=2, values_only=True):
        if row[0] and row[1] in names:
            vol, cny, dollars = row[7:10]
            routes.setdefault(row[0], {})[names[row[1]]] = dict(vol=vol/1e4, rev=cny/1e5,
                cny=cny*1000/vol, usd=dollars*1000/vol)
    result = []
    # 2020 只用于最早四季的同比、环比，避免用列表负下标跨期。
    first = int(periods[0][:4])
    prior = [f"{first-1}Q{i}" for i in range(1,5)]
    for t, period in enumerate(prior + periods, start=-4):
        key = period.replace(' ', '')
        idx = int(key[:4])*4 + int(key[-1])-1
        prev = label(idx-1)
        base = reports[prev] if idx % 4 else [0]*6
        row = reports[key]
        vol = row[1]-base[1]
        ebit = row[5]-base[5]
        rev = None
        if key in usd and (not idx % 4 or prev in usd):
            rev = usd[key]
            if idx % 4:
                rev -= usd[prev]
        # 三季报有单季航线收入直报值，使用底稿同口径数据，保留千元级尾差。
        lines = [routes[key][name] for name in order]
        if not math.isclose(sum(r['vol'] for r in lines)*1e4, vol, abs_tol=.01):
            raise ValueError(f'{key} 分航线与集团箱量不一致')
        result.append(dict(d=key, t=t, vol=vol/1e4, ebit=ebit/1e5, unit=ebit*1000/vol,
            business=rev*1000/vol if rev else None, margin=ebit*100/rev if rev else None,
            freight=sum(r['usd']*r['vol'] for r in lines)*1e4/vol, routes=lines))
    return result[4:], result[:4]
