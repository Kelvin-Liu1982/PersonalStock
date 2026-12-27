"""Build with python3 src/price_forecast.py | node src/price_forecast.mjs."""
import json
from math import isclose, isfinite
from transition import read

CASES = ['基准','盈利改善','盈利承压']
YEARS = ['2027E','2028E','2029E']
FIELDS = [
    ['合约价同比%',-50,50],['合约占比%',0,100],['现货元/MWh',-1000,2000],
    ['捕获率%',0,200],['小时调整%',-90,100],['燃料变动%',-100,300],
    ['碳价元/吨',0,500],['容量元/kW年',0,1000],['运维同比%',-30,50]]


def snapshot():
    p,a,t=read('04'),read('01A'),read('03A')
    if a['情景参数'][2][1]!='基准' or t['三年展望'][2][1]!='基准':
        raise ValueError('04A 需要 01A 和 03A 基准情景')
    power=a['三年电量预测']
    gen=t['电量与消纳']
    if power[2][2:]!=YEARS or gen[2][1:4]!=YEARS:
        raise ValueError('预测年份不一致')
    base={r[0]:r[1] for r in t['基期与因子'][3:]}
    mix={r[0]:r[1:4] for r in gen[3:]}
    burn=next(r[1:4] for r in t['煤炭与排放'] if r[0]=='煤耗 gce/kWh')
    thermal=next(r[1:] for r in power if r[0]=='估算火电利用小时')
    carbon=p['煤电盈利与平衡'][10][1]
    cea=next(r[3] for r in p['标准机组参数'] if r[0]=='cea')
    if cea<=0:
        raise ValueError('需要正的基期配额价格以折算净履约强度')
    plants=[]
    paths=[]
    for j,r in enumerate(p['分电源盈利参数'][3:]):
        name,capex,life,_,hours,aux,price,fuel,other,fixed,capacity,_=r
        coal=name=='煤电'
        plants.append([name,price,hours,aux,fuel,other-carbon if coal else other,
                       fixed,capex,life,capacity,carbon/cea if coal else 0])
        for y,year in enumerate(YEARS):
            h,method=hours,'04 小时持平'
            if coal:
                h*=thermal[y+1]/thermal[0]
                method='01A 火电小时指数'
            if name in ('陆风','光伏'):
                key='风电' if name=='陆风' else name
                caps=mix[key+'年末装机 GW']
                prev=caps[y-1] if y else base[key+'年末装机']
                h=mix[key+'实际消纳'][y]*200/(prev+caps[y])
                method='03A 消纳量÷平均装机'
            paths.append([name,year,h,burn[y]/base['发电煤耗'] if coal else 1,method])
    return plants,paths,cea


def source():
    plants,paths,cea=snapshot()
    params=[]
    for case,sign in zip(CASES,[0,1,-1]):
        for j,r in enumerate(plants):
            for y,year in enumerate(YEARS):
                growth=[[-2,-1,0],[-1,0,0],[0,0,0],[-1,-1,0],[-3,-2,-1],[-4,-3,-2]][j][y]
                capture=[100,100,100,100,90-y*2,72-y*3][j]
                params.append([case,r[0],year,growth+sign*2,[80,80,90,90,70,65][j],
                    [310,320,330][y]+sign*40,capture+(sign*8 if j>=4 else 0),
                    sign*[5,6,3,1,3,4][j],([0,2,4][y]-sign*12 if j<2 else 0),
                    round(cea*(1.05**(y+1))*(1-sign*.1),2) if j==0 else 0,
                    r[9]*(1+sign*.1),2-sign])
    return dict(plants=plants,paths=paths,params=params,fields=FIELDS)


def dashboard():
    book=read('04A')
    def rows(sheet):
        return book[sheet][3:]
    plants,paths,_=snapshot()
    def same(a,b):
        return a==b or (isinstance(a,(float,int)) and isinstance(b,(float,int)) and isclose(a,b,abs_tol=1e-8))
    for name,values in [('项目基期',plants),('利用小时与煤耗',paths)]:
        if len(rows(name))!=len(values) or any(not same(v,w) for r,s in zip(rows(name),values) for v,w in zip(r,s)):
            raise ValueError('请用最新上游数据重建 04A '+name)
    params,results=rows('情景参数'),rows('分电源测算')
    if len(params)!=54 or len(results)!=54:
        raise ValueError('04A 预测维度不完整')
    for i,(r,s) in enumerate(zip(params,results)):
        keys=[CASES[i//18],plants[i//3%6][0],YEARS[i%3]]
        if r[:3]!=keys or s[:3]!=keys or any(not isinstance(x,(float,int)) or not lo<=x<=hi for x,(_,lo,hi) in zip(r[3:],FIELDS)):
            raise ValueError(f'04A 情景参数第 {i+4} 行异常')
        if any(not isinstance(v,(float,int)) or not isfinite(v) for v in s[3:17]+s[18:]) or abs(s[20])>1e-6:
            raise ValueError(f'04A 预测第 {i+4} 行未对平')
    return dict(plants=rows('项目基期'),paths=rows('利用小时与煤耗'),params=params,
                results=results,fields=FIELDS,cases=CASES,years=YEARS)


if __name__=='__main__':
    print(json.dumps(source(),ensure_ascii=False))
