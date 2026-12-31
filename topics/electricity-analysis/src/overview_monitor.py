"""00 monitoring. Never carry prices forward or rescale a basket around missing provinces."""
import json
from paths import DATA
from transition import read

def shift(key,n):
    y,m=map(int,key.split('-'))
    y,m=divmod(12*y+m-1+n,12)
    return f'{y}-{m+1:02}'

def price_index(pricing,six):
    provinces=['广东','江苏','浙江']
    weights={r[1]:r[2] for r in six['分省用电增量贡献'][3:] if str(r[0])=='2025'}
    js={m:(v,url) for m,v,url in json.loads((DATA/'00_js_auction.json').read_text())}
    for area,m,v,*_ in pricing['contracts']:
        if area=='江苏' and m in js and abs(v-js[m][0])>.001:
            raise ValueError(f'江苏集中竞价与04不一致 {m}')
    regions={r[0]:r for r in pricing['regions']}
    gd={r[0]:r for r in pricing['months'] if r[0]>='2026-01'}
    links={r[0]:r[3] for r in read('04')['数据来源'][3:]}
    annual={str(2025+i):{k:(regions[k][i+2],regions[k][8]) for k in provinces} for i in range(2)}
    monthly={t:{'广东':(gd[t][5],links.get(gd[t][14],gd[t][14])) if t in gd else (None,''),'江苏':js.get(t,(None,''))} for t in sorted(gd.keys()|js.keys())}
    t='2026-01'
    while t<=max(monthly):
        monthly.setdefault(t,{k:(None,'') for k in provinces[:2]})
        t=shift(t,1)
    result=[];details=[]
    for freq,obs,areas,base in [('月度',monthly,provinces[:2],'2026-01'),('年度',annual,provinces,'2025')]:
        total=sum(weights[k] for k in areas)
        for t,values in sorted(obs.items()):
            valid=0;index=equal=0
            for k in areas:
                v,source=values[k]
                start=obs[base][k][0]
                weight=weights[k]/total
                points=None
                if v is not None:
                    points=100*v/start
                    index+=points*weight
                    equal+=points/len(areas)
                    valid+=1
                product='年度交易' if freq=='年度' else '集中竞价' if k=='江苏' else '月度综合'
                details.append([freq,t,k,product,v,start,weights[k],100*weight,points,source])
            full=valid==len(areas)
            result.append([freq,t,base,valid,len(areas),index if full else None,equal if full else None])
    return result,details

def monitor(data,one,three,six):
    pricing=data['dims'][3]['pricing']
    policy=data['dims'][1]['policy']
    index,details=price_index(pricing,six)
    prices={r[0]:r for r in pricing['months']}
    gen={r[0]:r for r in three['发电结构月度'][3:]}
    use={r[0]:r[2] for r in one['全社会用电量（月度）'][3:] if '合计÷2' not in str(r[4])}
    trade={r['date']:r['share'] for r in policy['电力交易月度'] if not (r['date'].endswith('-02') and shift(r['date'],-1) not in {x['date'] for x in policy['电力交易月度']})}
    cea={r['date']:r['close'] for r in policy['碳市场月度']}
    green={r['date']:r['traded'] for r in policy['绿证月度']}
    composite={r[1]:r[5] for r in index if r[0]=='月度'}
    anchor=max(use)
    end=max(max(x) for x in (prices,gen,use,trade,cea,green,composite))
    months=[shift(end,i) for i in range(-11,1)]
    def yoy(j):
        return {t:100*(r[j]/gen[shift(t,-12)][j]-1) for t,r in gen.items()
                if shift(t,-12) in gen and gen[shift(t,-12)][j] and r[j]!=None}
    def price(j):return {t:r[j] for t,r in prices.items()}
    metrics=[];diffs=[]
    def add(group,name,unit,values,limit,src,target):
        method='百分点' if unit=='%' else '%'
        metrics.append([group,name,unit,limit,method,src,target,[values.get(t) for t in months]])
        for t in months:
            a,b=values.get(shift(t,-1)),values.get(t)
            delta=rate=None
            if a!=None and b!=None:
                delta=b-a
                rate=delta if unit=='%' else 100*delta/a if a else None
            if b is None:status='缺报或合并'
            elif rate is None:status='无可比基数'
            elif abs(rate)>=limit*2-1e-9:status='重点关注'
            elif abs(rate)>=limit-1e-9:status='关注'
            else:status='常规'
            diffs.append([t,name,unit,a,b,delta,rate,method,limit,status])
    add('供需','用电量同比','%',use,2,'01 公布同比，1–2 月合报留空','demand')
    for name,col,limit in [('发电量',1,3),('火电',2,5),('水电',3,10),('煤电',8,5)]:
        add('供需',name+'同比','%',yoy(col),limit,'03 同版月报估算','power-mix' if col!=8 else 'displacement')
    add('供需','风光发电占比','%',{t:100*r[9]/r[1] for t,r in gen.items() if r[1]},3,'03 当月风光发电量÷总发电量','transition-gen')
    add('价格','广东月度交易','元/MWh',price(5),5,'04 月度综合价','power-prices')
    add('价格','江苏集中竞价','元/MWh',{r[1]:r[4] for r in details if r[0]=='月度' and r[2]=='江苏'},5,'00 电价指数样本','index00')
    add('价格','粤苏交易指数','点',composite,5,'00 固定用电权重','index00')
    add('价格','秦港现货','元/吨',price(2),5,'04 5500 大卡采样价','coal-cost')
    add('价格','长协煤','元/吨',price(3),3,'04 市场价格月度','coal-cost')
    add('市场','市场交易占比','%',trade,3,'02 交易占比，合报留空','market')
    add('市场','碳配额收盘价','元/吨',cea,5,'02 月末收盘','carbon')
    add('市场','绿证交易量','万张',green,30,'02 当月成交','green')
    diffs.sort(key=lambda r:r[0],reverse=True)
    laws=[list(map(r.get,['date','topic','name','plants','term','impact','issuer','url']))
          for r in policy['核心政策跟踪库'] if shift(end,-11)<=r['date']<=end]
    return dict(months=months,anchor=anchor,metrics=metrics,diffs=diffs,index=index,details=details,laws=laws,
                dates=[[t,prices[t][1]] for t in months if t in prices])
