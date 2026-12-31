"""Observable policy, government financing and matched-bucket credit data."""
from pathlib import Path
import json,re,subprocess,io
from urllib.parse import urljoin
import pandas as pd
import numpy as np

DATA=Path('addons')
SWITCH='2026-11-02'
CURVES={'aaa':'8a8b2ca0408e9fa7014094a20f21001f','gov':'2c9081e50e8767dc010e879acb220021'}
PBC='https://www.pbc.gov.cn'
OMO='https://ic.yolo.blue/rate/omo/'

def refresh(end):
    from bs4 import BeautifulSoup
    def fetch(url,post=False):
        return subprocess.check_output(['curl','-fsSL','--max-time','40','--retry','2']+(['-X','POST'] if post else [])+[url])
    def links(url):
        return BeautifulSoup(fetch(url).decode(),'html.parser').select('a[href]')
    def follow(anchors,name):
        return urljoin(PBC,next(a['href'] for a in anchors if a.get_text(strip=True)==name))
    urls=json.loads((DATA/'urls.json').read_bytes())
    years=links(PBC+'/diaochatongjisi/116219/116319/index.html')
    for y in range(max(int(k[:4]) for k in urls),int(end[:4])+1):
        pages=links(follow(years,str(y)+'年统计数据'))
        for label,series,k in [('货币统计概览','其他存款性公司资产负债表','bank'),('社会融资规模','社会融资规模增量统计表','flow')]:
            page=links(follow(pages,label))
            url=urljoin(PBC,next(a['href'] for a in page if '.xls' in a['href'] and series in a.find_parent('tr').get_text(strip=True)))
            name=str(y)+k+'.xls'
            (DATA/name).write_bytes(fetch(url))
            urls[name]=url
    (DATA/'urls.json').write_text(json.dumps(urls,indent=2))
    for k,id in CURVES.items():
        url=f'https://yield.chinabond.com.cn/cbweb-mn/indices/singleIndexQueryResult?indexid={id}&qxlxt=03&ltcslx=&zslxt=PJSZFDQSYL&zslxt1=PJSZFDQSYL&lx=1&locale=zh_CN'
        (DATA/k).write_bytes(fetch(url,True))
    path=re.search(r'(/assets/rate_omo_index[^"]+?\.js)',fetch(OMO).decode())[1]
    data=dict(sorted(re.findall(r'date:"(\d{4}-\d\d-\d\d)",rate:"([\d.]+)"',fetch(urljoin(OMO,path)).decode())))
    old=json.loads((DATA/'policy.json').read_bytes())
    assert old.items()<=data.items() and all(k>max(old) for k in data.keys()-old.keys())
    (DATA/'policy.json').write_text(json.dumps(data,indent=2))

def inputs(end):
    months=pd.period_range('2016-12',end,freq='M')
    bank={};flow={}
    for name in sorted(json.loads((DATA/'urls.json').read_bytes())):
        if int(name[:4])>int(end[:4]):continue
        a=pd.read_excel(io.BytesIO((DATA/name).read_bytes()),header=None)
        if 'bank' in name:
            assert '对政府债权' in a.iloc[11,0]
            for j,v in enumerate(a.iloc[11,1:],1):
                if pd.notna(v):
                    assert abs(float(a.iloc[5,j])-int(name[:4])-j/100)<1e-6
                    bank[f'{name[:4]}-{j:02d}']=float(v)
        else:
            assert '政府债券' in a.iloc[:12,8].values
            # The 2019 workbook contains a 2017–19 backfill before the percentage table.
            for dt,v in zip(a.iloc[:,0],a.iloc[:,8]):
                if not re.fullmatch(r'20\d\d\.\d{1,2}',str(dt).strip()) or pd.isna(v):continue
                key=f'{float(dt):.2f}'.replace('.','-')
                if key[:4]==name[:4] or (name[:4]=='2019' and key[:4] in ['2017','2018']):
                    flow.setdefault(key,float(v))
    def series(data):
        return pd.Series(data).reindex(months.astype(str)).set_axis(months)
    out=pd.DataFrame({'政府债净融资':series(flow),'对政府债权':series(bank)})
    out['债权增量']=out.对政府债权.diff()
    rates=pd.Series(json.loads((DATA/'policy.json').read_bytes()),dtype=float)
    rates.index=pd.to_datetime(rates.index)
    out['操作利率']=rates.sort_index().reindex(months.to_timestamp(how='end'),method='ffill').values
    out['操作期限']=np.where(months.astype(str)<SWITCH[:7],'7天','隔夜')
    out['政策变动']=out.操作利率.diff().where(out.操作期限.eq(out.操作期限.shift()),0).mul(100).round(5)
    daily={}
    for k in CURVES:
        a=pd.Series(json.loads((DATA/k).read_bytes())['PJSZFDQSYL_03'])
        a.index=pd.to_datetime(a.index.astype('int64'),unit='ms',utc=True).tz_convert('Asia/Shanghai').tz_localize(None)
        daily[k]=a
    pair=pd.DataFrame(daily).sort_index().dropna()
    pair['spread']=(pair.aaa-pair.gov)*100
    g=pair.groupby(pair.index.to_period('M'))
    out['共同报价日']=g.size()
    assert out.共同报价日.min()>=12 and pair.index.max().to_period('M')>=months[-1]
    for basis,panel in [('月均',g.mean()),('月末',g.last())]:
        for k,n in [('aaa','企业债AAA'),('gov','国债'),('spread','信用利差')]:out[n+basis]=panel[k]
        out['利差变动'+basis]=out['信用利差'+basis].diff()
        out['上月利差变动'+basis]=g.last().spread.diff().shift() if basis=='月末' else g.mean().spread.diff().shift()
    out.index=out.index.astype(str)
    out=out.iloc[1:]
    assert out.notna().all().all(),out[out.isna().any(axis=1)].index.tolist()
    return out

def blocks(a,basis):
    return {'政策利率':{'逆回购变动':a.政策变动},
            '债券供需':{'政府债净融资':a.政府债净融资/1000,'对政府债权增量':a.债权增量/1000},
            '信用利差':{'AAA利差变动':a['利差变动'+basis]}}

def trial(y,X,window,minimum=60):
    # All design matrices use identical training dates. Ridge penalty matches drivers.py.
    x=X.to_numpy(dtype=float)
    yt=y.to_numpy(dtype=float)
    result=[]
    assert np.isfinite(x).all() and np.isfinite(yt).all()
    for i in range(minimum,len(x)):
        start=max(0,i-window)
        a=x[start:i];b=yt[start:i]
        mu=a.mean(0);sd=a.std(0,ddof=1);sd[sd==0]=1
        z=(a-mu)/sd
        coef=np.linalg.solve(np.einsum('ij,ik->jk',z,z)+10*np.eye(len(mu)),np.einsum('ij,i->j',z,b-b.mean()))
        part=(x[i]-mu)/sd*coef
        result.append([b.mean(),*part])
    return pd.DataFrame(result,index=X.index[minimum:],columns=['历史均值',*X.columns])

def compare(d,db):
    from .drivers import factors
    a=inputs(d.index[-1])
    a.rename_axis('月份').reset_index().to_sql('扩展指标',db,index=False,if_exists='replace')
    comparisons=[];history=[];detail=[]
    for basis in ['月均','月末']:
        for curve in [False,True]:
            y,base,_=factors(d,basis,curve)
            extra=blocks(a,basis)
            for w in [120,60]:
                meta={'口径':basis,'模型':'含2年期' if curve else '不含2年期','窗口':w}
                # Contemporaneous tests plus the spread lagged one month.
                for label,group in [('共同基准',{}),*((k,{k:v}) for k,v in extra.items()),('仅供给',{'供给':{'政府债净融资':a.政府债净融资/1000}}),
                                    ('仅需求',{'需求':{'对政府债权增量':a.债权增量/1000}}),
                                    ('政策与利差',{k:v for k,v in extra.items() if k!='债券供需'}),
                                    ('三项合计',extra),
                                    ('利差滞后一期',{**extra,'信用利差':{'AAA利差变动':a['上月利差变动'+basis]}})]:
                    allblocks={**base,**group}
                    X=pd.DataFrame({k:v for items in allblocks.values() for k,v in items.items()}).loc[a.index]
                    pred=trial(y.loc[a.index],X,w)
                    err=y.loc[pred.index]-pred.sum(axis=1)
                    ref=y.loc[pred.index]-pred.历史均值
                    score=100*(1-err.dot(err)/ref.dot(ref))
                    assert np.isfinite(score)
                    if not group:
                        old=err.copy();baseline=score
                        if w==60:
                            check=pd.read_sql('select 月份,残差 from 驱动归因 where 口径=? and 模型=? and 窗口=60',db,params=[basis,meta['模型']]).set_index('月份')
                            assert np.allclose(old,check.loc[old.index,'残差'])
                    # Paired circular six-month blocks; conditional on fitted estimates.
                    n=len(err)
                    starts=np.random.default_rng(42).integers(n,size=(2000,(n+5)//6))
                    ix=((starts[:,:,None]+np.arange(6))%n).reshape(2000,-1)[:,:n]
                    gap=(old**2-err**2).to_numpy()
                    delta=100*gap[ix].sum(1)/(ref.to_numpy()[ix]**2).sum(1)
                    lo,hi=np.quantile(delta,[.025,.975])
                    comparisons.append({**meta,'方案':label,'首月':err.index[0],'末月':err.index[-1],'期数':n,'解释度':score,
                                        '增量':score-baseline,'下界':lo,'上界':hi,'RMSE':np.sqrt((err**2).mean()),'MAE':err.abs().mean(),'改善月数':int((err.abs()<old.abs()).sum())})
                    for month,e in err.items():
                        history.append({**meta,'方案':label,'月份':month,'变动':y[month],'历史均值':pred.at[month,'历史均值'],'拟合':y[month]-e,'残差':e})
                    if label=='三项合计':
                        split=pd.DataFrame({k:pred[list(v)].sum(axis=1) for k,v in allblocks.items()})
                        split['历史均值']=pred.历史均值
                        assert np.allclose(split.sum(axis=1)+err,y.loc[err.index])
                        for j,(month,r) in enumerate(split.iterrows()):
                            detail.append({**meta,'月份':month,'样本':min(w,60+j),'变动':y[month],**r.to_dict(),
                                           '拟合':y[month]-err[month],'残差':err[month],'基准残差':old[month],
                                           '供给贡献':pred.at[month,'政府债净融资'],'需求贡献':pred.at[month,'对政府债权增量']})
    for name,records in [('增量检验',comparisons),('扩展回测',history),('扩展归因',detail)]:
        pd.DataFrame(records).to_sql(name,db,index=False,if_exists='replace')
