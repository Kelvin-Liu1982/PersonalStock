"""Run after src/build_html.py to check 06 workbook, embedded JSON and migration."""
import sys
from pathlib import Path
from math import isclose
import json
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'src'))
from paths import DATA,HTML
from regional import dashboard,read,read_workbook,REG,NUC,CAP,summarize

w=read('06')
assert not {'煤电基地','原档上市平台权益汇总','原档核电厂清单'}.intersection(w)
assert not {'运营主体','原持股','上市平台','集团'}.intersection(w[NUC][2])
embed=json.JSONDecoder().raw_decode(HTML.read_text().split('window.ELEC_GEO = ',1)[1])[0]
assert dashboard(w)==embed
assert list(summarize(w[NUC][3:]))==w['基地汇总'][3:]
assert len(w[NUC][3:])==120
assert all(r[9] is None or r[9][:4]<='2026' for r in w[NUC][3:])
for name,rows in w.items():
    assert not any(x in ('#N/A','#REF!','#VALUE!','#DIV/0!','#NAME?','#NUM!') for row in rows for x in row),name
totals={2017:63627,2018:69001,2019:72486,2020:75214,2021:83313,2022:86369,2023:92238,2024:98723,2025:103686}
for year,val in totals.items():
    assert abs(sum(r[2] for r in w[REG[0]][3:] if r[0]==str(year))-val)<=3
for t,nd,ng,nc,nb,*_ in w['数据覆盖'][3:]:
    if t=='2015':continue
    rows=embed['periods'][t]
    assert [nd,ng,nc,nb]==[sum(r[i]!=None for r in rows) for i in [1,0,4,2]]
    assert abs(sum(r[11] or 0 for r in rows))<.001
    assert len(rows)==31 and ng==31
    if len(t)==4:assert nd==31
for sheet in REG:
    for r in w[sheet][3:]:
        if r[0]=='2015':continue
        record=embed['periods'][r[0]][embed['provinces'].index(r[1])]
        for ix,j in [(4,2),(5,3),(6,21),(7,20),(19,11),(20,23),(21,24)]:
            a,b=r[ix],record[j]
            assert a==b or (a!=None and b!=None and isclose(a,b,abs_tol=.00006)),(r[:2],ix,a,b)
for r in w[CAP][3:]:
    if r[0]=='2015':continue
    a,b=r[14],embed['periods'][r[0]][embed['provinces'].index(r[1])][22]
    assert a==b or (a!=None and b!=None and isclose(a,b,abs_tol=.00006)),(r[:2],a,b)
assert len({r[3] for r in embed['plants']})==len(embed['plants'])>=4000
assert {r[1] for r in embed['plants']}==set('煤电 气电 水电 风电 光伏'.split())
assert len(set(r[0] for r in embed['routes']))==len(embed['routes'])
for r in embed['routes']:
    assert r[1] in embed['provinces'] and r[2] in embed['provinces']
    if r[12] is not None:assert isclose(r[12],r[6]*10000/(8760*r[3]))
for t,p,d,c,nd,nc,ud,uc,g,diff,pct in w['分省补估'][3:]:
    i=embed['provinces'].index(p)
    a=embed['periods'][t][i]
    b=embed['filled'][t][i]
    assert (a[1] is None)==(d is not None) and (a[4] is None)==(c is not None)
    assert b[1]==(a[1] or d)==ud and b[4]==(a[4] or c)==uc and min(ud,uc)>0
    assert isclose(b[2],diff,abs_tol=.00001) and isclose(b[3],pct,abs_tol=.0001)
    if d:assert abs(sum(x[1] for x in embed['filled'][t])-nd)<1
    if t=='2025' and p in ['青海','重庆']:assert uc>={'青海':84,'重庆':42}[p]
for t,n,local,gap,count in w['装机补估核对'][3:]:
    assert abs(sum(x[4] for x in embed['filled'][t])-n-gap)<.001
for t in ['2025-03','2025-06','2025-09','2026-03','2026-06','2026-09']:
    assert all(x[25]>0 for x in embed['periods'][t])
for t,p,*r in w[REG[0]][3:]:
    if t in ('2017','2020','2023'):
        for j in (1,2):
            assert abs(sum(x[3] for x in embed['flows'] if x[0]==t and x[j]==p)-r[8-j])<.001
for i,r in enumerate(embed['reserve']):
    assert abs(sum(embed['filled'][f'2025-{m:02}'][i][1] for m in range(1,13))-r[1])<1
    assert isclose(r[3],r[1]*100/r[2]) and isclose(r[10],r[4]*r[5]/100+r[6]-r[7]-r[3]*(1+r[8]/100))
print('06 工作簿、区域电站、31省补估、输电矩阵、情景公式和正式 HTML 一致')

# The source panel may have missing months. Never silently treat those as zero.
analysis=embed['analysis']
for t,d,prev,delta,fossil,coal,gas,rate,standard,heat in embed['params']:
    rows=[x for x in analysis['thermal'] if x[0]==t]
    assert len(rows)==31 and isclose(sum(x[2] for x in rows),fossil)
    if coal is not None:
        for ix,total in [(6,coal),(7,gas),(11,coal*rate/100*standard/heat)]:
            assert isclose(sum(x[ix] for x in rows),total), (t,ix)
    else:assert all(x[11] is None for x in rows)
    for x in analysis['growth']:
        if x[0]!=t:continue
        assert isclose(x[4],x[2]-x[3],abs_tol=1e-7)
        if delta:assert isclose(x[6],x[4]*100/delta,abs_tol=1e-7)
        assert isclose(x[7],x[4]*100/prev,abs_tol=1e-7)
for x in analysis['reliance']:
    if x[0] in ('2017','2020','2023'):
        assert isclose(x[8],(x[5]-x[6])/x[2]*100,abs_tol=1e-7)
    else:assert x[8] is None
assert len(analysis['bridge'])==62
for x in analysis['bridge']:
    assert isclose(x[3]-x[4]-x[5]+x[8],x[7],abs_tol=.00001)
for x in analysis['risk']:
    for j,k in enumerate([5,2,3,4,6,9]):
        v=x[k];_,_,op,limit=analysis['bounds'][j]
        assert x[11+j]==(None if v==None else int(v<limit if op=='低于' else v>limit)),(x,j)
print('06 P2 增量贡献、净依赖度、火电分解、煤气电校准与等热值煤换算、风险关注线核验通过')

fuel={(r[0],r[1]):r for r in analysis['thermal']}
assert len(fuel)==len(analysis['thermal'])==31*(10+12*10+11)
for (t,province),r in fuel.items():
    if len(t)==4:
        months=[fuel[f'{t}-{m:02}',province] for m in range(1,13)]
        for j in [6,7,14,10,11]:
            assert isclose(r[j],sum(row[j] for row in months),abs_tol=1e-7)
    if t.startswith('2016'):
        assert all(r[j] is None for j in [12,13,15,17])
assert all(abs(v)<1e-7 for row in w['分省年度月度对账'][3:] for v in row[10:14])
assert round(fuel['2025','江苏'][18]-fuel['2024','江苏'][18],2)==12.31
assert round(fuel['2025','江苏'][13],2)==1.61
assert len(analysis['rates'])==31*11
for r in analysis['verification']:
    if r[4].endswith('校准'): assert abs(r[9])<1e-7
    if r[4]=='下限核验': assert r[9]>=0
for (t,p),row in fuel.items():
    if row[6]:
        assert isclose(row[9],row[10]*100/row[6])
    else:assert row[9] is None
    if row[12] is not None:
        assert abs(row[12]-row[21]-row[24]-row[25])<1e-7
    if t=='2026-11':
        subset=[fuel[f'2026-{i:02}',p] for i in range(1,12)]
        detail=next(a for a in analysis['rates'] if a[:2]==['2026',p])
        if detail[10]:assert isclose(detail[9],sum(a[10] for a in subset)*100/detail[10])
print('06 分省煤耗、披露范围、校准前后同比影响和累计加权核验通过')
assert round(fuel['2025','广东'][7],2)==1128.73
print('06 分省燃料 4371 行、年度月度勾稽、同比空值及重点省份验证通过')

from math import exp,log,sqrt
from statistics import mean,stdev
from regional_backtest import audit as audit_coal
obs={(r[0],r[1]):r for r in analysis['coalActual']}
assert len(obs)==len(analysis['coalActual'])
assert len(analysis['coalHistory'])==620 and len(analysis['coalScore'])==62
for p,v,kind,n,last,mae,rmse,mape,bias,low,high,wape,gn,gmae,direction,bn,coverage in analysis['coalScore']:
    hist=[r for r in analysis['coalHistory'] if r[1:3]==[p,v]]
    valid=[r for r in hist if r[4] is not None]
    assert n==len(valid)
    for r in hist:
        t=r[0]
        assert isclose(r[5],fuel[t,p][11 if v=='分省煤耗' else 20])
        if r[4] is not None:
            assert obs[t,p][2]=='全省发电' and isclose(r[4],obs[t,p][4]*7000/5500)
            assert isclose(r[7],100*(r[5]/r[4]-1),abs_tol=1e-8)
        else:assert all(r[i] is None for i in (6,7,8,13,15))
    if not n:assert all(x is None for x in (mae,rmse,mape,bias,low,high,wape,coverage))
    else:
        assert isclose(mape,mean(abs(r[7]) for r in valid))
        assert isclose(wape,100*sum(abs(r[6]) for r in valid)/sum(r[4] for r in valid))
        assert isclose(rmse,sqrt(mean(r[6]**2 for r in valid)))
        assert isclose(mae,mean(abs(r[6]) for r in valid))
        if n==9:assert isclose(high-bias,2.306004*stdev(r[7] for r in valid)/3)
    if p=='山东':assert not n and gn==8
    if p in ('贵州','河南','重庆'):assert not n and not gn
    for t,q,version,count,cutoff,model,lo,hi,actual,hit in analysis['coalBand']:
        if q!=p or version!=v:continue
        train=[log(r[4]/r[5]) for r in valid if int(r[0])<=int(t)-2]
        assert count==len(train)>=5 and int(cutoff)<=int(t)-2
        assert isclose(sqrt(lo*hi),model*exp(mean(train)))
        assert hit==(None if actual is None else int(lo<=actual<=hi))
# A stale or manually changed error metric must block publication.
from copy import deepcopy
bad=dict(w)
bad['分省误差评估']=deepcopy(w['分省误差评估'])
next(r for r in bad['分省误差评估'][3:] if r[0]=='吉林')[7]+=1
issues=[]
audit_coal(bad,lambda name,t,x,y,*args:issues.append(name) if x!=y else None)
assert '分省误差评估逐行复核' in issues
print('06 真实用煤与口径隔离、同比、误差、置信区间、滚动区间及篡改拦截回归通过')
