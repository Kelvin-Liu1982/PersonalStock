"""python3 src/outlook.py | node src/outlook.mjs data/03A_能源转型情景预测模型.xlsx"""
import json
from paths import DATA
from forecast import forecast_data
from xlsx_read import read_workbook

BOOK=DATA/'03A_能源转型情景预测模型.xlsx'
BASE='use gen waterGen atomGen windCap solarCap wind solar coal gas other burn'.split()
SOURCES='Coal Gas Hydro Nuclear Wind Solar Bioenergy'.split()+['Other fossil']
FIELDS='use gen waterGen atomGen windCap solarCap windMax solarMax windPlan solarPlan gas other room scale wind solar coal windLoss solarLoss windRate solarRate green clean check'.split()
IMPACT='fixed avoided burn fuel saved coalMt gasMt hydroMt nuclearMt windMt solarMt bioMt fossilMt mt intensity cut delta'.split()

def source():
    power=forecast_data(next(DATA.glob('01A_*.xlsx')))
    old=read_workbook(next(DATA.glob('03_*.xlsx')))[0]
    rates=old['全国风光消纳'][-1]
    assert rates[0]=='26Q3'
    raw=json.loads((DATA/'03A_ember_2025.json').read_text())
    def totals(k):
        rows=[r for r in raw if r[1]==k]
        assert sorted(r[0] for r in rows)==[f'2025-{i:02}' for i in range(1,13)]
        return [round(sum(r[i] for r in rows),4) for i in (2,3)]
    total=totals('Total generation')
    prev=next(r for r in old['电力碳排放'] if r[1]=='2025')
    assert all(abs(a-b)<.001 for a,b in zip(total,prev[2:4]))
    drivers=[d for d in power['drivers'] if d[0]!='add']
    drivers.extend([['windRate','风电目标利用率（%）',0,100,.1],['solarRate','光伏目标利用率（%）',0,100,.1]])
    inputs=[]
    for key,*_ in drivers:
        if key.endswith('Rate'):
            anchor=rates[1 if key=='windRate' else 2]
            inputs.append([[round(anchor+sign*j,1) for j in (1,2,3)] for sign in (0,1,-1)])
        else:
            inputs.append([[y[key] for y in case] for case in power['cases']])
    return dict(cutoff=power['history'][-2][0],base=[power['base'][k] for k in BASE]+rates[1:3]+[power['standard'],power['heat']],
                drivers=drivers,inputs=inputs,factors=[totals(k) for k in SOURCES],
                url=json.loads((DATA/'01A_fuel.json').read_text())['url'])

def dashboard():
    d=source()
    s=read_workbook(BOOK)[0]
    p=s['情景参数']
    selected=['基准','转型加快','消纳承压'].index(s['三年展望'][2][1])
    src=s['基期与因子']
    if any(abs(r[1]-v)>1e-7 for r,v in zip(src[3:19],d['base'])):
        raise ValueError('03A 基期与 01A 或 03 不符，请更新情景工作簿')
    cases=[[{} for _ in range(3)] for _ in range(3)]
    for i,(key,label,lo,hi,step) in enumerate(d['drivers']):
        for k in range(3):
            for j in range(3):
                v=p[4+i*4+k][1+j]
                if not isinstance(v,(int,float)) or not lo<=v<=hi:
                    raise ValueError(f'03A {key} 参数越界或缺失')
                cases[k][j][key]=v
    results=[]
    for j in range(1,4):
        row={}
        for name,keys in [('电量与消纳',FIELDS),('煤炭与排放',IMPACT)]:
            row.update({k:s[name][i+3][j] for i,k in enumerate(keys)})
        if abs(row['check'])>1e-5 or min(row['coal'],row['room'])<0:
            raise ValueError('03A 情景无法平衡')
        results.append(row)
    return dict(base=dict(zip(BASE+['wr','sr','standard','heat'],d['base'])),
        drivers=d['drivers'],cases=cases,selected=selected,results=results,
        factors=[r[3] for r in src[20:28]],bio=src[28][1])

if __name__=='__main__':
    print(json.dumps(source(),ensure_ascii=False))
