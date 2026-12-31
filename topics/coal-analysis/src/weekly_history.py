"""本地周度快照、波动过滤、连续趋势与历史位置。"""
from dataclasses import dataclass
from datetime import date, timedelta
import json

from weekly_inputs import CORE, NAMES, monday, number

# 初始研究阈值，不代表统计检验；百分比用上周值作分母。
LIMITS={
    'thermal':{'supply':(.5,'个百分点'),'demand':(2,'%'),'inventory':(1,'%'),
               'price':(1,'%'),'days':(.5,'天'),'port':(1,'%')},
    'coking':{'supply':(1,'%'),'demand':(.5,'%'),'inventory':(1,'%'),
              'price':(1,'%'),'profit':(20,'元/吨'),'mills':(1,'个百分点')},
}
AUX={'thermal':('电厂可用天数','北方三港库存'),'coking':('吨焦利润','钢厂盈利率')}
WEEK=timedelta(weeks=1)
MIN_HISTORY=26
WINDOW=52


def collect(history,data,signals):
    """只存实测值。带月份的旧序列以各自的更新时间定位年份。"""
    anchor,thermal,coking=signals
    def put(kind,key,week,value):
        v=number(value)
        if week and week<=anchor and v is not None:
            history.setdefault(kind,{}).setdefault(key,{})[week.strftime('%G-W%V')]=v

    clean=data[1]['coaldist']['coking_clean_monthly']['sample']
    for kind,key,module,raw,field in [
        ('thermal','price',5,data[5]['spot']['series'],'vals'),
        ('coking','supply',1,clean,'daily'),
        ('coking','profit',6,data[6]['coke']['series'],'vals')]:
        updated=date.fromisoformat(data[module]['meta']['updated'])
        if len(raw['labels'])==len(raw[field]):
            for label,value in zip(raw['labels'],raw[field]):
                put(kind,key,monday(label,updated),value)
    ratio=data[1]['coaldist']['ratio']
    put('coking','price',monday(ratio.get('prev_date')),ratio.get('prev_coking'))
    mine=data[2]['output']['sample']
    put('thermal','supply',monday((mine.get('prev_date') or '').rstrip('周'),
                                 monday(mine.get('date'))),mine.get('prev'))
    for kind,line in [('thermal',thermal),('coking',coking)]:
        for key,r in line.items():
            put(kind,key,r.week,r.value)
    return history


def save(path,history):
    content=json.dumps(history,ensure_ascii=False,indent=2,sort_keys=True)+'\n'
    if path.exists() and path.read_text()==content:
        return
    tmp=path.with_suffix('.tmp')
    tmp.write_text(content)
    tmp.replace(path)


@dataclass(frozen=True)
class Evidence:
    direction: int
    change: float
    trend: int
    rank: float
    count: int
    weeks: int
    limit: float
    unit: str


def measure(kind,key,r,anchor,history):
    limit,unit=LIMITS[kind][key]
    prior=[number(history.get((anchor-WEEK*n).strftime('%G-W%V'))) for n in range(1,WINDOW+1)]
    levels=[v for v in prior if v is not None]
    current=r.value if r.week==anchor else None
    run=[]
    for value in [current]+prior[:3]:
        if value is None:
            break
        run.append(value)
    rank=None
    if current is not None and len(levels)>=MIN_HISTORY:
        rank=100*sum(1 if x<current else .5 if x==current else 0 for x in levels)/len(levels)

    def magnitude(delta,base):
        if unit!='%':
            return delta
        return round(100*delta/base,8) if base>0 else None

    trend=None
    if len(run)==4:
        moves=[a-b for a,b in zip(run,run[1:])]
        cumulative=magnitude(run[0]-run[-1],run[-1])
        if cumulative is not None:
            trend=0
            if abs(cumulative)>=2*limit:
                trend=int(all(x>0 for x in moves))-int(all(x<0 for x in moves))
    change=direction=None
    if r.direction(anchor) is not None:
        # 三港库存的原始周变化已经是百分数。
        change=r.delta if key=='port' else magnitude(r.delta,r.value-r.delta)
        if change is not None:
            direction=(change>=limit)-(change<=-limit)
            if not direction and trend and change*trend>0:
                direction=trend
    return Evidence(direction,change,trend,rank,len(levels),len(run),limit,unit)


def evaluate(kind,readings,week,history):
    return {k:measure(kind,k,r,week,history.get(k,{})) for k,r in readings.items()}


def context(kind,metrics):
    """只用同向极值验证当前变化。高位下降、低位回升不按趋势延续处理。"""
    confirmations=[]
    extremes=[]
    for key,label in zip(CORE,NAMES[kind]):
        e=metrics[key]
        if not e.direction:
            continue
        if e.trend==e.direction:
            confirmations.append(label+('连升' if e.direction>0 else '连降')+' 3 周')
        if e.rank is not None:
            if e.rank>=80:
                extremes.append(label+('升至高位' if e.direction>0 else '高位回落'))
            elif e.rank<=20:
                extremes.append(label+('低位回升' if e.direction>0 else '降至低位'))
    return confirmations,extremes
