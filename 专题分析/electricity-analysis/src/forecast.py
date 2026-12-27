"""P1 source contract and cached Excel -> dashboard transfer."""
import json
from paths import DATA
from xlsx_read import read_workbook

# key, Excel label, minimum, maximum, increment, base / weaker demand / stronger demand
DRIVERS = [
    ('load','用电增速（%）',-5,12,.1,[4.5,4.3,4],[3,3,3],[6,6,5.5]),
    ('water','水电增速（%）',-15,15,.5,[3,3,3],[7,5,4],[-4,2,2]),
    ('atom','核电增速（%）',-5,20,.5,[6,6,6],[7,7,7],[5,5,5]),
    ('windAdd','风电净增（GW）',0,250,5,[100,105,110],[120,125,130],[80,85,90]),
    ('windH','风电利用小时',1300,2600,10,[1900,1880,1860],[2000,1980,1960],[1800,1780,1760]),
    ('solarAdd','光伏净增（GW）',0,450,5,[210,220,230],[250,260,270],[170,180,190]),
    ('solarH','光伏利用小时',700,1500,10,[1050,1030,1010],[1100,1080,1060],[1000,980,960]),
    ('gasGrowth','气电增速（%）',-15,20,.5,[4,4,4],[6,6,6],[2,2,2]),
    ('otherGrowth','其他火电增速（%）',-10,15,.5,[2,2,2],[3,3,3],[1,1,1]),
    ('add','火电净增（GW）',-50,150,5,[60,50,40],[50,40,30],[70,60,50]),
    ('burn','发电煤耗（克标煤/kWh）',250,330,.1,[283,282,281],[281,280,279],[285,284,283])
]
OUTPUT = {5:'use',6:'gen',7:'waterGen',8:'atomGen',9:'windCap',10:'wind',11:'solarCap',
          12:'solar',13:'thermal',14:'gas',15:'other',16:'coal',17:'spill',18:'cap',
          19:'hours',20:'check',21:'ratio',22:'deltaThermal'}
CASES = ['基准','需求偏弱','需求偏强']


def forecast_source(s):
    f = json.loads((DATA/'01A_fuel.json').read_text())
    if [v[0] for v in f['months']] != [f'{2016+i//12}-{1+i%12:02d}' for i in range(len(f['months']))]:
        raise ValueError('请核对 Ember 月度起止时间及缺月情况')
    caps = s['分类型发电装机（月度）'][-1]
    if caps[0] != f['months'][-1][0] or not caps[0].startswith('2026-'):
        raise ValueError('请先同步 01A_fuel.json 和 01 的 2026 月报')
    f.update(drivers=DRIVERS,cases=CASES,capacity=[[line[i] for i in (1,4,5)]
             for line in [s['分类型发电装机'][-1],caps]])
    return f


def retain_assumptions(sheets,fuel):
    """Keep the three editable paths on normal refresh, even without formula caches."""
    if '情景参数' not in sheets:
        return
    a=sheets['情景参数']
    heat=a[3][1]
    if not isinstance(heat,(float,int)) or not 3000<=heat<=7500 or int(heat)!=heat:
        raise ValueError('情景参数 B4 需填 3000–7500 的整数')
    fuel['heat']=heat
    fuel['selector']=CASES.index(sheets['动力煤需求'][2][1])
    settings=[]
    for i,d in enumerate(DRIVERS):
        values=[row[1:4] for row in a[6+i*5:9+i*5]]
        if any(len(row)!=3 or any(not isinstance(v,(float,int)) or not d[2]<=v<=d[3] for v in row) for row in values):
            raise ValueError(f'请核对情景参数 {d[1]} 的三个年度取值')
        settings.append([*d[:5],*values])
    fuel['drivers']=settings


def forecast_data(path):
    sheets=read_workbook(path)[0]
    h,a,b,c=[sheets[k] for k in ['煤气电历史','情景参数','三年电量预测','动力煤需求']]
    cases=[]
    for i in range(3):
        years=[]
        for j in range(3):
            years.append({d[0]:a[6+5*k+i][j+1] for k,d in enumerate(DRIVERS)})
        cases.append(years)
    results=[]
    for j in range(1,5):
        x={key:b[r-1][j] for r,key in OUTPUT.items()}
        for r,key in [(6,'burn'),(7,'std'),(10,'fuel'),(11,'delta'),(12,'deltaCoal')]:
            x[key]=c[r-1][j]
        if any(not isinstance(v,(int,float)) for v in x.values()):
            raise ValueError('情景结果未计算')
        if abs(x['check'])>1e-5 or abs(x['coal']*x['burn']/100-x['std'])>1e-5:
            raise ValueError('预测电量或标煤未对平')
        results.append(x)
    return dict(history=[r[:14] for r in h[3:16]],base=results[0],active=results[1:],
                cases=cases,drivers=[d[:5] for d in DRIVERS],names=CASES,
                heat=a[3][1],standard=a[3][3],selected=CASES.index(c[2][1]))
