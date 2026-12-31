"""Exercise 00 P2 data binding, the shared calculator and version retention without editing project data."""
import json,sys,subprocess,tempfile
from pathlib import Path
from math import isclose
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'src'))
from paths import DATA,HTML,MARK_START,MARK_END,SRC
from transition import read
from industry import build,compare

html=HTML.read_text()
data=json.JSONDecoder().raw_decode(html.split(MARK_START)[1].split(MARK_END)[0].split('=',1)[1].strip())[0]
s=data['overview']['industry']
book=read('00')
assert (SRC/'linked.js').read_text() in html
assert book['预测偏差跟踪'][3:]==s['history']
assert book['情景映射'][3:]==[[name,*[s['axes'][j][v] for j,v in enumerate(ids)]] for name,*ids in s['presets']]
assert len(book['联动口径'][3:])==6
for sheet,keys in [('三年行业展望','fields'),('公共假设','drivers')]:
    rows=[[label,r['year'],*[r[k[0]] for k in s[keys]]] for (label,*_),case in zip(s['presets'],s['results']) for r in case['rows']]
    assert rows==book[sheet][3:],sheet
assert book['电源盈利联动'][3:]==[[label,r[2],r[1],r[3],r[7],r[8],r[9],r[14],r[16]] for (label,*_),case in zip(s['presets'],s['results']) for r in case['plants']]
assert book['企业情景联动'][3:]==[[label,r['year'],*x] for (label,*_),case in zip(s['presets'],s['results']) for r in case['rows'] for x in r['firms']]
assert book['政策影响联动'][3:]==[[label,r['year'],r['plantHours'],r['carbon'],r['before'],r['after'],r['policyDelta']] for (label,*_),case in zip(s['presets'],s['results']) for r in case['rows']]
for case in s['results']:
    for r in case['rows']:
        assert isclose(r['fuel'],r['coal']*r['burn']/100*7000/r['heat'])
        assert isclose(r['policyDelta'],r['after']-r['before'])
        assert isclose(r['profit'],sum(f[1] for f in r['firms']))
    for r in case['plants']:assert isclose(r[16],r[7]+r[8]-r[14],abs_tol=1e-7)
archive='00_forecast_history.json'
history=json.loads((DATA/archive).read_text())
assert history[-1]['version']==s['version'] and history[-1]['results']==s['results']
assert compare(history)==s['history']
for row in s['history']:
    if row[9] is None:assert row[10:13]==[None,None,'待公布']
    else:assert isclose(row[10],row[8]-row[9],abs_tol=1e-6)
with tempfile.TemporaryDirectory() as tmp:
    folder=Path(tmp)
    (folder/archive).write_text(json.dumps(history))
    assert build(data,folder)==history
    data['forecast']['cases'][1][0]['load']+=.1
    updated=build(data,folder)
    assert updated[:-1]==history and updated[-1]['values']!=history[-1]['values']
print('00 P2 八张工作表、三条路径、六电源、四企、政策差额、历史偏差与版本追加验证通过')
