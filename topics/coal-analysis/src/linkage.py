"""按快照衔接年、月、周。方向统一为正值趋紧，负值趋松。"""
from datetime import date, timedelta
from weekly_inputs import CORE


def periods(book, anchor):
    stamp = date.fromisoformat(book['as_of']) if book.get('as_of') else anchor + timedelta(days=4)
    return stamp, stamp.replace(day=1) - timedelta(days=1)


def sign(x):
    return (x > 0) - (x < 0)


def monthly_signal(year, rows, target):
    end = 12 * (target.year - year) + target.month
    valid = {m: round(r['gap'], 2) for m, r in rows.items()
             if m <= end and r.get('gap') is not None and not r.get('forecast')}
    if not valid:
        return None, '待补', None
    m = max(valid)
    lag = end - m
    if lag:
        return m, f'滞后 {lag} 个月' + ('，仅供参考' if lag == 1 else '，仅作历史记录'), None
    if m-1 not in valid:
        return m, '缺上月可比值', None
    change = sign(valid[m-1] - valid[m])
    return m, {1:'环比趋紧', -1:'环比趋松', 0:'差额持平'}[change], change


def verdict(annual_gap, month, metrics):
    s,d,i,p = (metrics[k].direction for k in CORE)
    if None in (s,d,i,p):
        return '周度待补', '本周证据不足，等待同周数据'
    flow = sign(d-s)
    signals = {flow, -i, p} - {0}
    if len(signals) > 1:
        return '周度分歧', '周内信号相反，松紧方向待确认'
    if not signals:
        return '周度观察', '周度方向不明，等待库存和价格变化'
    direction = signals.pop()
    bias = '偏紧' if direction > 0 else '偏松'
    if not p or i != -p:
        if month and month != direction:
            return '月周分歧', '周度初步信号与月度相反，等待库存和价格验证'
        return '周度观察', f'短期有{bias}迹象，库存与价格尚未共同确认'
    if month is None:
        return '仅周度', f'本周{bias}，月度趋势待确认'
    if not month:
        return '月度持平', f'本周{bias}，月度差额尚无变化'
    if direction != month:
        return '月周分歧', f'本周{bias}，与月度变化方向相反'
    if not annual_gap:
        return '月周一致', f'月度与周度均指向{bias}'
    if sign(annual_gap) == -direction:
        return '三期一致', '供需趋紧得到验证' if direction > 0 else '供需偏弱延续'
    return '月周一致', ('上年盈余，近期出现阶段性反弹' if direction > 0
                        else '上年短缺，近期供需转松')


def review_months(year, rows, target):
    """只要求补齐用于环比的两个相邻自然月。"""
    previous = target.replace(day=1) - timedelta(days=1)
    missing = []
    for period in (previous, target):
        row = rows.get(period.month, {}) if period.year == year else {}
        if row.get('gap') is None or row.get('forecast'):
            missing.append(f'{period.month} 月' if period.year == target.year else f'{period:%Y-%m}')
    return '、'.join(missing)
