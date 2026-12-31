"""Retrospective validation against external fuel inputs. No observed fuel enters 06 estimates."""
from statistics import mean,stdev
from math import sqrt,log,exp,isfinite
from provincial_rates import load

ACT='电煤实际消费'
HIST='电煤历史回测'
SCORE='分省误差评估'
BAND='电煤区间检验'
NAMES={'coalActual':ACT,'coalHistory':HIST,'coalScore':SCORE,'coalBand':BAND}
# Two-sided Student-t 95% quantiles by degrees of freedom. Conservative lower df for large samples.
T={4:2.776445,5:2.570582,6:2.446912,7:2.364624,8:2.306004,9:2.262157,10:2.228139,
   11:2.200985,12:2.178813,13:2.160369,14:2.144787,15:2.13145,16:2.119905,17:2.109816,
   18:2.100922,19:2.093024,20:2.085963,25:2.059539,30:2.042272,40:2.021075,60:2.000298}
def interval(xs,prediction=False):
    n=len(xs)
    if n<5:return None,None
    width=stdev(xs)*T[max(d for d in T if d<n)]*sqrt(int(prediction)+1/n)
    return mean(xs)-width,mean(xs)+width

def inputs():
    obs={}
    for t,p,physical,standard,scope,title,url in load('coal_actual'):
        mass=float(physical);std=float(standard) if standard else None
        if (t,p) in obs or not isfinite(mass) or mass<=0 or not url.startswith(('http://','https://')):
            raise ValueError((t,p,'电煤披露重复或来源缺失'))
        if std is not None and not (0<std<=mass and scope=='全省发电' and len(t)==4):
            raise ValueError((t,p,'禁止不完整口径进入水平回测'))
        kind='水平回测' if std else '增速参考' if scope=='全省发电' else '局部披露'
        obs[t,p]=[t,p,scope,mass,std,kind,title,url]
    return obs

def compute(places,years,models,ratio):
    # models maps (year, province) to (P1, P0) in 5500-equivalent tonnes.
    obs=inputs()
    if not set(obs).issubset(models):raise ValueError('地方披露期间不在06')
    history=[];scores=[];bands=[]
    for p in places:
        for version,k in [('分省煤耗',0),('全国煤耗',1)]:
            rec=[];growth=[];tested=[]
            for y in sorted(years):
                r=obs.get((y,p));v=models[y,p][k]
                lag=str(int(y)-1);a=obs.get((lag,p));prev=models.get((lag,p),[None,None])[k]
                value=r[4]*ratio if r and r[4] is not None else None
                err=v-value if value else None
                pct=100*err/value if value else None
                da=dm=dg=hit=None
                if r and a and r[2]==a[2]=='全省发电' and prev and r[5]==a[5]:
                    j=4 if value else 3
                    da=100*(r[j]/a[j]-1);dm=100*(v/prev-1);dg=dm-da
                    hit=int((da>0)-(da<0)==(dm>0)-(dm<0))
                    growth.append((dg,hit))
                level_delta=(r[4]-a[4])*ratio if da is not None and value else None
                history.append([y,p,version,r[5] if r else '缺披露',value,v,err,pct,abs(pct) if value else None,
                                da,dm,dg,hit,level_delta,v-prev if prev is not None else None,
                                v-prev-level_delta if level_delta is not None else None])
                # Two full calendar years of lag, never use t or t-1 errors in a t band.
                past=[x for x in rec if int(x[0])<=int(y)-2]
                lo,hi=interval([x[3] for x in past],True)
                if lo is not None and v>0:
                    low,high=v*exp(lo),v*exp(hi)
                    covered=int(low<=value<=high) if value else None
                    bands.append([y,p,version,len(past),past[-1][0],v,low,high,value,covered])
                    if covered is not None:tested.append(covered)
                if value and v>0:
                    rec.append((y,err,pct,log(value/v),value))
            n=len(rec);pct=[x[2] for x in rec];err=[x[1] for x in rec]
            ci=interval(pct)
            quality='水平回测' if n else '增速参考' if growth else '局部披露' if any(q==p for t,q in obs) else '缺披露'
            scores.append([p,version,quality,n,rec[-1][0] if n else None,
                           mean(map(abs,err)) if n else None,sqrt(mean(e*e for e in err)) if n else None,
                           mean(map(abs,pct)) if n else None,mean(pct) if n else None,*ci,
                           100*sum(map(abs,err))/sum(x[4] for x in rec) if n else None,
                           len(growth),mean(abs(x[0]) for x in growth) if growth else None,
                           mean(x[1] for x in growth)*100 if growth else None,len(tested),
                           mean(tested)*100 if tested else None])
    return {ACT:sorted(obs.values(),key=lambda r:(r[1],r[0])),HIST:history,SCORE:scores,BAND:bands}

def extend(add,places,years,levels,ratio,index):
    models={(t,p):(r[0]*(r[2] or 0)/100*ratio,r[3]*years[t][10]/100*ratio if t in years else None)
            for (t,p),r in levels.items()}
    out=compute(places,years,models,ratio)
    add(ACT,'年鉴取火力发电行煤合计投入绝对值，排除供热。标准量为万吨标煤，实物量为万吨。主力或统调与全省分列。年报和月报不可相加。空白为未核实。','期间 省份 范围 实物煤 标准煤 用途 出处 原始链接',out[ACT],[14,12,17,15,15,16,46,88])
    for i,r in enumerate(out[HIST],4):
        j=index[tuple(r[:2])]
        r[5]=f"='火电空间与动力煤'!{'L' if r[2]=='分省煤耗' else 'U'}{j}"
        if r[4]:
            r[6:9]=[f'=F{i}-E{i}',f'=100*G{i}/E{i}',f'=ABS(H{i})']
        if r[9] is not None:r[11]=f'=K{i}-J{i}'
        if r[13] is not None:r[15]=f'=O{i}-N{i}'
    add(HIST,'当前版本历史复算，非当年发布预测。等热值万吨。误差＝模型减实际，正数为高估。实物煤只看增速，局部披露不评分。全国煤耗为原模型，分省煤耗含地方电量校准。','年份 省份 模型 用途 实际等热值 模型万吨 误差万吨 相对误差% 绝对误差% 实际增速% 模型增速% 增速差百分点 同向 实际增量 模型增量 增量误差',out[HIST])
    add(SCORE,'年度同省可比样本。平均相对误差的95%置信区间为均值±t×样本标准差/√n，n≥5。WAPE为绝对误差合计÷实际总量。增速单位为百分点。覆盖率仅对可检验区间计算。','省份 模型 用途 样本数 最新实际 MAE万吨 RMSE万吨 MAPE% 平均偏差% 偏差下限% 偏差上限% WAPE% 增速样本 增速MAE 同向率% 检验年数 覆盖率%',out[SCORE])
    add(BAND,'年度等热值万吨。仅用截至目标年减两年的同省历史对数比 ln(实际/模型)，至少5年。模型×exp(均值±t×标准差×√(1+1/n))。名义95%参考区间依赖独立、稳定、近似正态假设，非实时报送回放。','目标年 省份 模型 样本数 最晚训练年 模型值 下限 上限 实际值 覆盖标记',out[BAND])

def audit(book,check):
    places=[r[0] for r in book['省份字典'][3:]]
    models={(r[0],r[1]):(r[11],r[20]) for r in book['火电空间与动力煤'][3:]}
    years=sorted({t for t,p in models if len(t)==4})
    prm=book['区域分析参数'][3]
    out=compute(places,years,models,prm[8]/prm[9])
    for name,expected in out.items():
        actual=book[name][3:]
        check(name+'记录',years[-1],len(expected),len(actual),'行',0)
        def same(a,b):
            if isinstance(a,(int,float)) and isinstance(b,(int,float)):return abs(a-b)<1e-6
            return a==b
        errors=sum(len(a)!=len(b) or not all(same(x,y) for x,y in zip(a,b)) for a,b in zip(expected,actual))
        check(name+'逐行复核',years[-1],0,errors,'不一致行',0)
    check('区间样本截止及边界',years[-1],0,sum(int(r[4])>int(r[0])-2 or r[3]<5 or not 0<r[6]<=r[7] for r in book[BAND][3:]),'异常行',0)
    return dict(coalScore=out[SCORE],coalBand=out[BAND])
