"""01A 历史电量模型。构建时对照 01 校验公式缓存，底表变化时刷新 01A。

日常构建使用已有 Excel 缓存。首次生成或输入变化时需 Node 和 @oai/artifact-tool。
运行 python3 src/balance.py 可强制从 01 重建。模型生成后不保留手工覆盖值。
"""
import json
import math
import subprocess
import tempfile
from pathlib import Path
from paths import DATA
from forecast import forecast_source, forecast_data, retain_assumptions
from xlsx_read import read_workbook

SOURCE = DATA / '01_供需格局与装机容量.xlsx'
MODEL = DATA / '01A_电力供需平衡模型.xlsx'
TABS = ['年度电量平衡', '月度电量平衡', '累计电量平衡']
FIELDS = 'use gen thermal hydro nuclear wind solar start end hours published'.split()
HEAD = '全社会用电量 全口径发电量 火电 水电 核电 风电 太阳能 火电期初GW 火电期末GW 公布小时 同比变化h'.split()
# Table layout shared with the Excel builder. "space" excludes the independently
# observed reconciliation gap, which is retained in the waterfall.
METRICS = {
    5:('use','全社会用电量'),6:('gen','全口径发电量'),7:('adjust','发电减用电'),
    8:('thermal','火电'),9:('hydro','水电'),10:('nuclear','核电'),
    11:('wind','风电'),12:('solar','太阳能'),13:('gap','总量减五类发电量'),
    15:('dUse','全社会用电增量'),16:('dAdjust','发用差额变化'),17:('dGen','全口径发电增量'),
    18:('dHydro','水电增量'),19:('dNuclear','核电增量'),20:('dWind','风电增量'),
    21:('dSolar','太阳能增量'),22:('dGap','分项差额变化'),23:('dThermal','火电实际增量'),
    24:('check','增量核对差额'),
    26:('ws','风光增量'),27:('clean','水核风光增量'),
    28:('wsRate','风光增量覆盖率'),29:('cleanRate','水核风光增量覆盖率'),
    30:('residual','扣除水核风光后增量'),31:('space','扣除分项差额后火电增量'),
    33:('start','期初装机（GW）'),34:('end','期末装机（GW）'),35:('mean','期初期末均值（GW）'),
    36:('est','估算利用小时（h）'),37:('dEst','估算小时同比差（h）'),
    38:('hours','公布利用小时（h）'),39:('published','公布同比变化（h）'),
    40:('dHours','公布值直接相减（h）'),41:('growth','火电发电量增速'),
    43:('prevUse','同期用电量'),44:('prevGen','同期发电量'),45:('prevThermal','同期火电'),
    46:('prevHydro','同期水电'),47:('prevNuclear','同期核电'),48:('prevWind','同期风电'),
    49:('prevSolar','同期太阳能'),50:('prevStart','同期初装机（GW）'),51:('prevEnd','同期末装机（GW）'),
    52:('prevEst','同期估算小时（h）'),53:('prevHours','同期公布小时（h）'),
    54:('prevGap','同期分项差额'),55:('prevAdjust','同期发用差额'),
    56:('useRate','用电量增速（直接计算）'),57:('genRate','发电量增速（直接计算）')
}


def inputs(s):
    def series(name):
        return {str(row[0]): row for row in s[name][3:] if row[0]}
    cap = series('分类型发电装机')
    hours = series('分电源发电设备利用小时')
    q = series('分电源发电设备利用小时(季度)')
    annual, months, prior = [], [], []
    for monthly in (False, True):
        suffix = '（月度）' if monthly else ''
        u, g, mix = [series(k+suffix) for k in
                     ('全社会用电量','全口径发电量','分类型全口径发电量' if monthly else '分类型发电量')]
        if not monthly:
            for y in sorted(u.keys() & g.keys() & mix.keys()):
                annual.append([y,u[y][1],g[y][1],*mix[y][1:6],cap[str(int(y)-1)][1],cap[y][1],hours[y][2],hours[y][10]])
            continue
        mc = series('分类型发电装机（月度）')
        dates = sorted(mc.keys() & u.keys() & g.keys() & mix.keys())
        year = int(dates[-1][:4])
        for m in range(2,int(dates[-1][-2:])+1):
            t = f'{year}-{m:02}'
            periods = [f'{year}-01',t] if m==2 else [t]
            for prev,target in enumerate((months,prior)):
                def total(source,j):
                    return round(sum(source[p][j] for p in periods), 6)
                start = target[-1][9] if target else cap[str(year-prev-1)][1]
                target.append([f'{year-prev}-'+('01~02' if m==2 else f'{m:02}'),
                               total(u,1+2*prev),total(g,1+2*prev),
                               *[total(mix,i+10*prev) for i in range(1,6)],
                               start,mc[t][1+10*prev],None,None])
    # Quarter reports measure cumulative hours only.
    quarter = []
    for m in range(2,len(months)+2):
        key = f'{year}Q{m//3}'
        a = q.get(key) if m%3==0 else None
        b = q.get(f'{year-1}Q{m//3}') if a else None
        quarter.append([f'{year}年1–{m}月',a[2] if a else None,a[10] if a else None,b[2] if b else None])
    cumulative=series('全社会用电量累计')
    ytd=[cumulative[t][:3] for t in dates if t.endswith('-01') is False]
    assert len(ytd)==len(months)
    return dict(annual=annual,months=months,prior=prior,quarter=quarter,ytd=ytd)


def calculate(raw):
    """Independent numerical control for all schedules, including missing data."""
    def accumulate(rows):
        return [[row[0],*[sum(x[j] for x in rows[:i+1]) for j in range(1,8)],
                 rows[0][8],row[9],None,None] for i,row in enumerate(rows)]
    a,m,p = [raw[k] for k in ('annual','months','prior')]
    result = []
    for mode,(current,previous) in enumerate([(a,[None]+a[:-1]),(m,p),(accumulate(m),accumulate(p))]):
        records = []
        for i,(row,prev) in enumerate(zip(current,previous)):
            if mode==2:
                row[1],prev[1]=raw['ytd'][i][1:3]
            x = dict(zip(FIELDS,row[1:]))
            q = raw['quarter'][i] if mode==2 else None
            if q:
                x.update(hours=q[1],published=q[2])
            x.update(label=q[0] if q else row[0],gap=x['gen']-sum(row[3:8]),
                     adjust=x['gen']-x['use'],mean=(x['start']+x['end'])/2)
            x['est'] = 100*x['thermal']/x['mean']
            if prev:
                for j,field in enumerate(FIELDS[:9],1):
                    name = field.title()
                    x['prev'+name] = prev[j]
                    if j<=7:
                        x['d'+name] = row[j]-prev[j]
                x.update(prevGap=prev[2]-sum(prev[3:8]),prevAdjust=prev[2]-prev[1],
                         prevHours=q[3] if q else prev[10],prevEst=200*prev[3]/(prev[8]+prev[9]),
                         ws=x['dWind']+x['dSolar'],clean=sum(row[4:8])-sum(prev[4:8]),
                         growth=row[3]/prev[3]-1,useRate=row[1]/prev[1]-1,genRate=row[2]/prev[2]-1)
                x.update(dAdjust=x['adjust']-x['prevAdjust'],dGap=x['gap']-x['prevGap'],
                         residual=x['dGen']-x['clean'],dEst=x['est']-x['prevEst'])
                x['space'] = x['residual']-x['dGap']
                x['check'] = x['dThermal']-x['space']
                if x['prevHours'] is not None and x['hours'] is not None:
                    x['dHours'] = x['hours']-x['prevHours']
                if x['dGen']>0:
                    x.update(wsRate=x['ws']/x['dGen'],cleanRate=x['clean']/x['dGen'])
            records.append(x)
        result.append(records)
    return result


def checked(path,raw):
    sheets = read_workbook(path)[0]
    out = []
    for name,expected in zip(TABS,calculate(raw)):
        rows = sheets[name]
        if len(rows[2]) != len(expected)+1:
            raise ValueError(name+' 期数不匹配')
        batch = []
        for col,ref in enumerate(expected,1):
            label = str(rows[2][col])
            if label != ref['label']:
                raise ValueError(name+' 期次不匹配')
            entry = {'label':label}
            for r,(k,_) in METRICS.items():
                v = rows[r-1][col] if len(rows[r-1])>col else None
                val = None if v in ('n.a.',None,'') else v
                target = ref.get(k)
                if val!=target and not (isinstance(val,(float,int)) and target is not None and
                                        math.isclose(val,target,abs_tol=1e-7)):
                    raise ValueError(f'{name} {label} {k} {val} != {target}')
                entry[k] = None if val is None else round(val,9)
            batch.append(entry)
        out.append(batch)
    for col,records in enumerate(out,1):
        for r,metric in enumerate((5,6,15,17,26,27,28,29,30,22,31,36,37,38,39,40),3):
            row = sheets['电量平衡概览'][r]
            v = row[col] if len(row)>col else None
            expected = records[-1][METRICS[metric][0]]
            if v in ('n.a.',None) and expected is None:
                continue
            if not isinstance(v,(float,int)) or expected is None or not math.isclose(v,expected,abs_tol=1e-7):
                raise ValueError(f'01A 概览与平衡表不符，行 {r+1}，列 {col+1}')
    return out


def build_balance(force=False):
    sheets = read_workbook(SOURCE)[0]
    raw = inputs(sheets)
    fuel = forecast_source(sheets)
    if MODEL.exists() and not force:
        saved=read_workbook(MODEL)[0]
        retain_assumptions(saved,fuel)
        try:
            data = checked(MODEL,raw)
            if [r[:8] for r in saved['燃料月报'][3:]]!=fuel['months'] or [r[1:4] for r in saved['煤气电历史'][19:21]]!=fuel['capacity']:
                raise ValueError('燃料月报或装机基期已更新')
            history=saved['煤气电历史']
            if [r[10] for r in history[3:11]]!=fuel['intensity'] or [r[11] for r in history[11:13]]!=fuel['change']:
                raise ValueError('煤耗基期已更新')
            forecast_data(MODEL)
            return data
        except (ValueError,KeyError,IndexError) as exc:
            print('[01A] 底表或模型已变化，重新生成',exc)
    with tempfile.TemporaryDirectory(dir=DATA) as tmp:
        dest = Path(tmp)/MODEL.name
        spec = dict(**raw,fuel=fuel,tabs=TABS,metrics=METRICS,head=HEAD,output=str(dest))
        subprocess.run(['node',str(Path(__file__).with_name('balance.cjs'))],
                       input=json.dumps(spec),text=True,check=True)
        data = checked(dest,raw)
        forecast_data(dest)
        dest.replace(MODEL)
        return data


if __name__=='__main__':
    for tab,rows in zip(TABS,build_balance(True)):
        print(tab,len(rows),rows[-1]['label'],rows[-1]['space'])
