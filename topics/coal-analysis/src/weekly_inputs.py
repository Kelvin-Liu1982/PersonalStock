"""周度样本方向判断。只比较同一序列、相邻 ISO 周，不把样本量相加。"""
from dataclasses import dataclass
from datetime import date, timedelta
from math import isfinite

from research import weekly_change


def number(v):
    try:
        n=float(str(v).replace(',','').replace('−','-'))
        return n if isfinite(n) else None
    except (ValueError,TypeError):
        return None


def monday(label, anchor=None):
    """短日期以数据更新时间为锚，处理跨年周。"""
    try:
        if '-W' in label:
            year,w=label.split('-W')
            return date.fromisocalendar(int(year),int(w),1)
        if len(label)==5:
            d=date.fromisoformat(f'{anchor.year}-{label}')
            if d>anchor+timedelta(days=3):
                d=d.replace(year=anchor.year-1)
        else:
            d=date.fromisoformat(label[:10])
        return d-timedelta(days=d.weekday())
    except (ValueError,TypeError,AttributeError):
        return None


@dataclass(frozen=True)
class Reading:
    value: float
    delta: float
    week: date

    def direction(self, week):
        if not week or self.week!=week or self.value is None or self.delta is None:
            return None
        return (self.delta>0)-(self.delta<0)


def observed(value,delta,week):
    return Reading(number(value),number(delta),week)


def pair(value,previous,week,prior):
    v,p=number(value),number(previous)
    adjacent=week and prior and week-prior==timedelta(days=7)
    return Reading(v,round(v-p,8) if adjacent and v is not None and p is not None else None,week)


def series(raw,updated):
    dates=raw.get('labels',[])
    values=raw.get('vals',[])
    if len(dates)!=len(values) or not values:
        return Reading(None,None,None)
    anchor=date.fromisoformat(updated)
    current=monday(dates[-1],anchor)
    if len(values)<2:
        return observed(values[-1],None,current)
    return pair(values[-1],values[-2],current,monday(dates[-2],anchor))


def sample(tile, period=None):
    try:
        delta=weekly_change(tile)
    except (KeyError,ValueError,TypeError):
        delta=None
    return observed(tile.get('v'),delta,period or monday(tile.get('sn')))


def inputs(data,book):
    tw,cw=book['weekly']['thermal'],book['weekly']['coking']
    mine=data[2]['output']['sample']
    clean=data[1]['coaldist']['coking_clean_monthly']['sample']['latest']
    stock=data[4]['stock']
    ratio=data[1]['coaldist']['ratio']
    steel=data[3]['steel']['hotmetal']
    iron=sample(steel[0])
    mills=next((r for r in steel if r['k']=='钢厂盈利率'),{})
    fuel=sample(data[3]['season']['tiles'][0])
    thermal_week=monday(tw.get('week'))
    inventory=observed(tw.get('inventory'),tw.get('stock_change'),thermal_week)
    burn=number(tw.get('avg_burn'))
    days=round(inventory.value/burn,1) if burn and burn>0 and inventory.value is not None else None
    if fuel.week==thermal_week and fuel.value!=burn:
        days=None  # 00 与 03 的样本未同步时，不引用过期的可用天数。
    mine_week=monday(mine.get('date'))
    mine_prior=monday((mine.get('prev_date') or '').rstrip('周'),mine_week)
    mine_delta=mine.get('chg') if mine_week and mine_prior==mine_week-timedelta(days=7) else None
    thermal=dict(
        supply=observed(mine.get('value'),mine_delta,mine_week),
        demand=fuel, inventory=inventory,
        price=series(data[5]['spot']['series'],data[5]['meta']['updated']),
        days=observed(days,tw.get('days_change'),thermal_week),
        port=observed(stock['tiles'][0].get('v'),stock.get('port_pct'),monday(stock.get('week'))))
    coking=dict(
        supply=observed(clean.get('daily'),clean.get('wow'),
                        monday(clean.get('label'),date.fromisoformat(data[1]['meta']['updated']))),
        demand=iron,
        inventory=observed(cw.get('inventory'),cw.get('stock_change'),monday(cw.get('week'))),
        price=pair(ratio.get('coking_price'),ratio.get('prev_coking'),
                   monday(ratio.get('date')),monday(ratio.get('prev_date'))),
        profit=series(data[6]['coke']['series'],data[6]['meta']['updated']),
        mills=sample(mills,iron.week))
    weeks=[monday(book.get('as_of'))]+[r.week for line in (thermal,coking) for r in line.values()]
    anchor=max(w for w in weeks if w)
    return anchor,thermal,coking


CORE=('supply','demand','inventory','price')
NAMES={'thermal':('煤矿利用率','电厂耗煤','电厂存煤','秦港现货'),
       'coking':('精煤产量','铁水产量','焦企库存','主焦煤价')}


