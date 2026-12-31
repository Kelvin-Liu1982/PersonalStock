"""Compare the browser calculator against the saved 05A formula results."""
import json
import subprocess
import sys
from math import isclose
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'src'))
from paths import HTML
from finance_forecast import dashboard,read

html=HTML.read_text()
js=html[html.index('function project05('):html.index('function sim05Markup(')]
js+="""
const q=JSON.parse(require('fs').readFileSync(0,'utf8'));
const results=q.base.flatMap((b,i)=>q.cases.flatMap((_,j)=>{
  const n=9*i+3*j;
  return project05(b,q.params.slice(n,n+3));
}));
const [loss,zero]=project05(q.base[0],[[0,-5,70,10,1,4],[0,20,0,10,1,4]]);
if(loss[3]!==0||loss[7]!==null||loss[9]!==null||loss[11]!==loss[8]||
   zero[9]!==null||zero[11]!== (zero[7]+zero[8])/2)throw Error('loss / zero payout');
console.log(JSON.stringify(results));
"""
data=dashboard()
results=json.loads(subprocess.check_output(['node','-e',js],input=json.dumps(data).encode()))
w=read('05A')
assert len(results)==36
for i,r in enumerate(results,3):
    for sheet,cols in [('盈利与分红',[0,1,2,3,4,None,None,6,5]),
                       ('合理估值',[7,8,9,10,11,12,13,14,15]),
                       ('预测总览',[1,2,3,4,5,10,11,12,14,15])]:
        row=w[sheet][i]
        assert row[:3]==w['情景参数'][i][:3]
        for k,j in enumerate(cols,3):
            expect=r[j] if j is not None else (r[1]-r[3] if k==8 else r[6]*data['base'][(i-3)//9][6])
            assert (expect is None and row[k] in ('',None)) or isclose(row[k],expect,abs_tol=1e-8),(sheet,i,k,expect,row[k])
print('05A 36 组盈利、分红、估值与总览一致，亏损及零分红验证通过')
