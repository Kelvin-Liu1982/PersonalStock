import os,sys,subprocess,json,sqlite3
from pathlib import Path
import pandas as pd,numpy as np
from .drivers import build
from .addons import compare
from . import flows

def read(name):
    return json.loads(Path(name+'.json').read_bytes())

def index_lags(basis,db):
    d=pd.read_sql('select * from 指数'+basis+' order by 月份',db)
    x=-d.国债变动BP/10
    rows=[]
    for metric in ['红利总回报','沪深300总回报','红利超额','红利PE变化','沪深300PE变化','相对PE变化']:
        ab=d.红利全收益 if '回报' in metric or metric=='红利超额' else d.红利PE
        bb=d.沪深300全收益 if '回报' in metric or metric=='红利超额' else d.沪深300PE
        for h in range(25):
            for mode in ['单月','累计','纯后续']:
                if mode=='纯后续' and h==0:continue
                def move(z):
                    start=z.shift(1-h if mode=='单月' else 1 if mode=='累计' else 0)
                    return (z.shift(-h)/start-1)*100
                if metric=='红利超额':y=move(ab)-move(bb)
                elif metric=='相对PE变化':y=move(ab/bb)
                else:y=move(ab if metric.startswith('红利') else bb)
                ix=x.notna()&y.notna()
                a=x[ix].values;b=y[ix].values;n=len(a)
                v=a-a.mean()
                beta=v@(b-b.mean())/(v@v)
                u=np.zeros(len(x));u[ix]=v*(b-b.mean()-v*beta)/(v@v)
                L=max(h+1,4)
                se=np.sqrt((u@u+2*sum((1-j/(L+1))*(u[j:]@u[:-j]) for j in range(1,L+1)))*n/(n-2))
                rows.append([metric,mode,h,n,beta,beta-1.96*se,beta+1.96*se])
    a=pd.DataFrame(rows,columns=['指标','模式','期数','样本','估计','下界','上界'])
    a.to_sql('指数时滞'+basis,db,index=False,if_exists='replace')
    return json.loads(a.to_json(orient='records',force_ascii=False))

def compute(end):
    payload={};files={}
    with sqlite3.connect('output/rates.sqlite') as db:
        for basis in ['月均','月末']:
            print('计算',end,basis,flush=True)
            for folder,script in [('.','study.py'),('dividend-index','analyze.py'),('sector-dividends','model.py')]:
                p=subprocess.run([sys.executable,script],cwd=folder,env={**os.environ,'RATES_END':end,'RATES_BASIS':basis},stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
                if p.returncode:raise RuntimeError(script+'\n'+p.stderr.decode()[-1400:])
            A=[read(k) for k in ['月度数据','回归结果','滚动检验']]
            B=[read('dividend-index/'+k) for k in ['月度','联动','预测']]+read('dividend-index/统计')+[index_lags(basis,db)]
            C=[read('sector-dividends/'+k) for k in ['行业月度','代表股月度','回归']]
            payload[basis]=[A,B,C]
            for k in (['月度数据','回归结果','滚动检验'] if basis=='月均' else ['dividend-index/月度','dividend-index/联动','dividend-index/预测','sector-dividends/行业月度','sector-dividends/代表股月度','sector-dividends/回归']):
                f=Path(k+'.json');files[f]=f.read_bytes()
            db.commit()
        for f,v in files.items():f.write_bytes(v)
        macro=build(db)
        compare(macro,db)
        flows.run(macro,db)
        assert macro.index[-1]==end and macro.交易日数.min()>=12
        assert len(macro)==len(pd.period_range('2010-01',end,freq='M'))
        assert macro[['中债10年','中债2年','中债30年','月末10年','Shibor1W','Shibor3M','CPI','PPI','制造业PMI']].notna().all().all()
        for b,(A,B,C) in payload.items():
            assert A[0][-1]['月份']==B[0][-1]['月份']==C[0][-1]['月份']==end
            assert len(C[1])==30*len(macro) and len(C[0])==6*len(macro)
            assert len(B[2])==105 and all(x['误差降幅'] is not None for x in B[2])
            assert all(x['系数'] is not None for x in C[2])
            assert sum(t[2] for t in B[3] if t[1]=='全部')==(macro['月末10年' if b=='月末' else '中债10年'].diff().abs()>1e-10).sum()
            key='中债10年' if b=='月均' else '月末10年'
            levels={r['月份']:r[key] for r in A[0]}
            for row in B[0]+C[0]:
                assert abs(row[key]-levels[row['月份']])<1e-8
                dividend='红利股息率' if '红利股息率' in row else '股息率'
                if row[dividend] is not None:
                    assert abs(row[dividend]-row[key]-row[dividend.replace('股息率','利差')])<1e-7
            for items,col,h in [(A[1],'模型','期数'),(B[5],'模式','期数'),(C[2],'口径','滞后')]:
                assert min(r[h] for r in items if r[col]=='纯后续')==1
            assert len({r['行业'] for r in C[0] if r['月份']==end and r['家数']})==6
        if db.execute('pragma integrity_check').fetchone()[0]!='ok':raise ValueError('数据库检验失败')
    Path('output/数据覆盖.json').write_text(json.dumps({k:macro[k].last_valid_index() for k in macro},ensure_ascii=False))
    return payload
