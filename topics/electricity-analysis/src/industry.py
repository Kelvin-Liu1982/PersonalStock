"""Run the dashboard's own calculators and retain dated, immutable forecast vintages."""
from datetime import date
import json,subprocess,math
from paths import DATA,HTML,SRC
from transition import read

PRESETS=[['基准',0,0,0,0],['低需求与转型加快',1,1,2,2],['高需求与消纳承压',2,2,1,1]]
FIELDS=[
 ['use','全社会用电量','亿千瓦时'],['load','用电增速','%'],['gen','发电需求','亿千瓦时'],['green','风光发电占比','%'],
 ['thermal','火电发电量','亿千瓦时'],['coal','煤电发电量','亿千瓦时'],['hours','火电利用小时','h'],
 ['fuel','发电用动力煤','万吨'],['mt','电力碳排放','百万吨CO₂e'],['price','煤电电能量价','元/MWh'],
 ['cost','煤电发电成本','元/MWh'],['ebit','煤电单位息税前利润','元/MWh'],
 ['policyDelta','政策样本净利变化','万元'],['profit','四企归母净利','亿元'],['div','四企现金分红','亿元']]
DRIVERS=[['load','用电增速%'],['water','水电增速%'],['atom','核电增速%'],['gasGrowth','气电增速%'],['otherGrowth','其他火电增速%'],
 ['add','火电净增GW'],['windAdd','风电净增GW'],['solarAdd','光伏净增GW'],['windH','风电参考h'],['solarH','光伏参考h'],
 ['windRate','风电目标%'],['solarRate','光伏目标%'],['burn','发电煤耗gce/kWh'],['heat','热值kcal/kg'],
 ['carbon','碳价元/吨'],['fuelChange','燃料变动%'],['capacity','净容量元/kW年'],['rawCapacity','含税容量元/kW年']]

def simulate(data):
    d=data['dims']
    models=[data['forecast'],d[1]['impact'],d[2]['transition']['outlook'],d[3]['pricing']['forecast'],d[4]['finance']['forecast']]
    power,policy,trans,price,fin=models
    if price['years']!=fin['years'] or len(price['years'])!=3:raise ValueError('预测年度不一致')
    for k,v in trans['base'].items():
        if k in power['base'] and not math.isclose(power['base'][k],v,abs_tol=1e-6):raise ValueError('预测基期不一致 '+k)
    for k in ['heat','standard']:
        if trans['base'][k]!=power[k]:raise ValueError('热值不一致')
    html=HTML.read_text()
    js=(SRC/'linked.js').read_text()
    for start,end in [('simulatePower','function mountScenarios'),('projectTransition','const outlookNames='),('projectForecast','const priceSections='),('project05','function sim05Markup')]:
        pos=html.index('function '+start+'(')
        js+='\n'+html[pos:html.index(end,pos)]
    js+="""
    const [models,presets]=JSON.parse(require('fs').readFileSync(0,'utf8'));
    const result=presets.map(([name,...ids])=>runIndustry(models,ids));
    console.log(JSON.stringify(result,(k,x)=>{if(typeof x==='number'&&!isFinite(x))throw Error(k);return x}));
    """
    result=json.loads(subprocess.run(['node','-e',js],input=json.dumps([models,PRESETS],allow_nan=False),text=True,capture_output=True,check=True).stdout)
    for i,r in enumerate(result[0]['rows']):
        if power['selected']==0 and trans['selected']==0:
            for key,other in [('use',power['active'][i]),('coal',power['active'][i]),('fuel',power['active'][i]),('mt',trans['results'][i])]:
                if not math.isclose(r[key],other[key],abs_tol=.001):raise ValueError('基准不一致 '+key)
        if not math.isclose(r['ebit'],price['results'][i][16],abs_tol=.001):raise ValueError('04A 基准不一致')
    axes=[power['names'],['基准','转型加快','消纳承压'],price['cases'],fin['cases']]
    return dict(presets=PRESETS,axes=axes,fields=FIELDS,drivers=DRIVERS,results=result,years=price['years'])

def snapshot(data,sim):
    base=data['forecast']['base']
    year=int(sim['years'][0][:4])-1
    base=dict(base,green=(base['wind']+base['solar'])*100/base['gen'])
    values=[]
    for label,rows in [('当年估算',[dict(base,year=str(year)+'E')])]+[(p[0],s['rows']) for p,s in zip(PRESETS,sim['results'])]:
        for r in rows:
            for key,name,unit in FIELDS:
                if key in r and key in ('use','load','gen','coal','green','fuel','thermal','profit','hours','div','mt'):
                    values.append([label,r['year'][:4],key,r[key]])
    return dict(cutoff=data['meta']['updated'],heat=data['forecast']['heat'],values=values,
                presets=sim['presets'],results=sim['results'])

def compare(vintages):
    one,fuel,finance=read('01'),read('01A'),read('05')
    actual={}
    for year,v,g,*_ in one['全社会用电量'][3:]:
        actual[str(year),'use']=v
        actual[str(year),'load']=g
    for row in fuel['煤气电历史'][3:]:
        y=str(row[0])
        if not y.isdigit() or len(y)!=4:continue
        for key,j in [('gen',3),('coal',1),('thermal',8)]:actual[y,key]=row[j]
        actual[y,'green']=100*(row[6]+row[7])/row[3]
        actual[y,'std']=row[12]
    cap={int(r[0]):r[1] for r in one['分类型发电装机'][3:] if str(r[0]).isdigit()}
    for y,end in cap.items():
        volume=actual.get((str(y),'thermal'))
        if end and cap.get(y-1) and volume!=None:
            actual[str(y),'hours']=200*volume/(end+cap[y-1])
    for frequency,y,_,mt,*_ in read('03')['电力碳排放'][3:]:
        if frequency=='年度':actual[str(y),'mt']=mt
    codes=['600900','601985','600795','600863']
    dividends={}
    for code,_,t,announcement,registration,ex_date,per_share,shares,cash,*_ in finance['历史分红'][3:]:
        if str(code) in codes and ex_date:
            dividends.setdefault(t[:4],[]).append((str(code),t,cash))
    for y,rows in dividends.items():
        complete={code for code,t,v in rows if t.endswith('-12')}
        if complete==set(codes) and all(v!=None for _,_,v in rows):
            actual[y,'div']=sum(v for _,_,v in rows)
    profits={}
    for code,_,t,*rest in finance['利润表'][3:]:
        if str(t).endswith('Q4'):profits.setdefault(t[:4],{})[str(code)]=rest[19]
    for y,profits_by_code in profits.items():
        if all(profits_by_code.get(k)!=None for k in codes):actual[y,'profit']=sum(profits_by_code[k] for k in codes)
    fields={k:(name,u) for k,name,u in FIELDS}
    out=[]
    def add(source,version,scenario,y,key,low,high,link,heat=None):
        name,unit=fields[key]
        v=actual.get((y,key))
        if key=='fuel' and actual.get((y,'std'))!=None:v=actual[y,'std']*7000/heat
        center=(low+high)/2
        gap=None if v==None else center-v
        ape=abs(gap/v)*100 if v and unit!='%' else None
        status='待公布' if v==None else '区间内' if low<=v<=high and low!=high else '高估' if gap>0 else '低估' if gap<0 else '一致'
        out.append([source,version,scenario,y,name,unit,low,high,center,v,gap,ape,status,link])
    for t,lo,hi,g,h,url in json.loads((DATA/'00_cec_vintages.json').read_text()):
        add('中电联',t,'年初展望',t[:4],'use',lo,hi,url)
        add('中电联',t,'年初展望',t[:4],'load',g,h,url)
    for record in vintages:
        for label,y,key,v in record['values']:
            ref={'use':'01 公告','load':'01 发布同比','profit':'05 年报','div':'05 按归属期汇总，四企年末方案齐备','hours':'01A 火电量与 01 平均装机折算','mt':'03 Ember 年度排放估算','fuel':f"01A 折算 {record['heat']} 大卡"}.get(key,'01A 同版月报年度合计')
            add('本项目',record['version'],label,y,key,v,v,ref)
    return out

def build(data,folder):
    sim=simulate(data)
    archive=folder/'00_forecast_history.json'
    history=json.loads(archive.read_text()) if archive.exists() else []
    new=snapshot(data,sim)
    if not history or any(history[-1].get(k)!=v for k,v in new.items()):
        new['version']=f'{date.today().isoformat()} V{len(history)+1:03}'
        history.append(new)
    sim.update(version=history[-1]['version'],history=compare(history),cutoff=new['cutoff'])
    data['overview']['industry']=sim
    return history
