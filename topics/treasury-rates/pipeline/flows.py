"""ChinaBond monthly balances, net issuance, incremental models and lag profiles."""
from pathlib import Path
import warnings,json, subprocess, re, io, math
import pandas as pd
import numpy as np
from .drivers import factors
from .addons import blocks,trial

ROOT=Path('holdings')
BONDS=['国债','地方政府债','政策性银行债','商业银行债券','企业债券']
HOLD=['商业银行','保险机构','证券公司','境外机构','非法人产品']
DUR={'durG':'2c9081e50e8767dc010e879acb220021','durL':'8a8b2ca0447ffe14014486b77f2a0002'}
def refresh(end):
    def post(url,*args):
        return subprocess.check_output(['curl','-fsSL','--max-time','35','--retry','2','-X','POST',url,*args])
    for m in pd.period_range('2016-06',end,freq='M'):
        s=m.strftime('%Y%m')
        for code in (['05','06'] if s<'202103' else ['02','03','05','06']):
            p=ROOT/(s+'_'+code)
            if not p.exists() or m>=pd.Period(end)-1:
                p.write_bytes(post('https://www.chinabond.com.cn/cbiw/GetMonthReport/GetDataByte','-d',f'sBbly={s}&sCode={code}&sWjlx=3'))
    for k,v in DUR.items():
        (ROOT/k).write_bytes(post(f'https://yield.chinabond.com.cn/cbweb-mn/indices/singleIndexQueryResult?indexid={v}&qxlxt=00&ltcslx=&zslxt=PJSZFJQ&zslxt1=PJSZFJQ&lx=1&locale=zh_CN'))

def monthly(end):
    data={}
    for m in pd.period_range('2016-06',end,freq='M'):
        s=m.strftime('%Y%m')
        def sheet(code):
            with warnings.catch_warnings():
                warnings.filterwarnings('ignore',message='Workbook contains no default style',category=UserWarning)
                a=pd.read_excel(io.BytesIO((ROOT/(s+'_'+code)).read_bytes()),header=None)
            assert s in ''.join(map(str,a.iloc[:3].values.flat)).replace('-',''),(s,code)
            a.index=[re.sub(r'^[\d.\s]+','',str(v)).strip() for v in a[0]]
            return a
        x,y=sheet('05'),sheet('06')
        row=data[str(m)]={}
        if s<'202103':
            for k in BONDS:
                row[k]=float(x.at[k,1]) if k!='国债' else float(x.at['记账式国债',1])+float(x.at['储蓄国债（电子式）',1])
            x=y
        else:
            issue,paid=sheet('02'),sheet('03')
            assert paid.iloc[4,1]=='本金兑付' and issue.iloc[4,1]=='本月'
            for j,k in enumerate(BONDS,1):
                assert y.iloc[4,j]==k
                row[k]=float(y.at['合计',j])
                row[k+'发行']=float(issue.at[k,1])
                row[k+'偿还']=float(paid.at[k,1])
                for bank in HOLD:row[bank+'持有'+k]=float(y.at[bank,j])
        for k in HOLD:
            if k!='非法人产品' or s>='201709':row[k]=float(x.at[k,1])
    stock=pd.DataFrame.from_dict(data,orient='index').sort_index()
    flow=stock.diff()
    for k in BONDS:
        flow[k+'净发行']=stock[k+'发行']-stock[k+'偿还']
        flow[k+'发行']=stock[k+'发行']
        flow[k+'偿还']=stock[k+'偿还']
    for k,f in zip(BONDS,DUR):
        z=pd.Series(json.loads((ROOT/f).read_bytes())['PJSZFJQ_00'])
        z.index=pd.to_datetime(z.index.astype(int),unit='ms',utc=True).tz_convert('Asia/Shanghai')
        z=z.sort_index()
        dur=z.groupby(z.index.strftime('%Y-%m')).last()
        flow[k+'上月久期']=dur.reindex(stock.index).shift()
        flow[k+'久期加权']=flow[k]*flow[k+'上月久期']/10
    assert flow.loc['2017-10':,BONDS+HOLD].notna().all().all()
    assert flow.loc['2021-04':].notna().all().all()
    return stock,flow.iloc[1:]

def lag_panel(y,base,f,period):
    # Explanatory variables dated t-h; controls and the yield change dated t.
    month=pd.get_dummies(pd.to_datetime(base.index).month,drop_first=True,dtype=float)
    month.index=base.index
    controls=pd.concat([base,month,y.shift().rename('上月变动')],axis=1)
    results=[]
    for name in f:
        for h in range(7):
            frame=pd.concat([y.rename('目标'),f[name].shift(h).rename('变量')/1000,controls],axis=1).loc[base.index].dropna()
            target=frame.pop('目标').to_numpy()
            z=frame.to_numpy(dtype=float)
            z[:,1:]=(z[:,1:]-z[:,1:].mean(0))/np.maximum(z[:,1:].std(0),1e-10)
            x=np.column_stack([np.ones(len(z)),z])
            u0,s0,v0=np.linalg.svd(x,full_matrices=False)
            assert s0.min()>s0.max()*1e-12
            inv=np.einsum('ji,j,kj->ik',v0,1/s0,u0)
            beta=np.einsum('ij,j->i',inv,target)
            u=inv[1]*(target-np.einsum('ij,j->i',x,beta))
            n=len(u);L=max(4,h+1)
            se=np.sqrt((u@u+2*sum((1-j/(L+1))*(u[j:]@u[:-j]) for j in range(1,L+1)))*n/(n-x.shape[1]))
            v=beta[1]
            results.append(dict(样本组=period,指标=name,时滞=h,系数=v,下界=v-1.96*se,上界=v+1.96*se,p=math.erfc(abs(v/se)/math.sqrt(2)),期数=n,首月=frame.index[0],末月=frame.index[-1]))
    a=pd.DataFrame(results)
    p=a.p.sort_values()
    a['校正p']=(p*len(p)/np.arange(1,len(p)+1))[::-1].cummin().clip(upper=1)
    return a

def run(d,db):
    stock,f=monthly(d.index[-1])
    for key,v in [('托管余额',stock),('供需明细',f)]:
        v.rename_axis('月份').reset_index().to_sql(key,db,index=False,if_exists='replace')
    a=pd.read_sql('select * from 扩展指标 order by 月份',db).set_index('月份')
    tests=[];lags=[];hist=[]
    for basis in ['月均','月末']:
        for curve in [False,True]:
            y,b,_=factors(d,basis,curve)
            extra=blocks(a,basis)
            old=pd.DataFrame(extra.pop('债券供需'))
            base=pd.DataFrame({k:v for g in {**b,**extra}.values() for k,v in g.items()}).loc[a.index]
            for period,start,minimum in [('托管长样本','2017-01',60),('净发行短样本','2021-04',36)]:
                long=minimum==60
                idx=base.loc[start:].index
                sup=f[BONDS] if long else f[[k+'净发行' for k in BONDS]]
                demand=f[HOLD[:-1] if long else HOLD]
                weighted=pd.DataFrame({'国债加权':sup.iloc[:,0]*f.国债上月久期/10,'地方债加权':sup.iloc[:,1]*f.地方政府债上月久期/10})
                both=pd.concat([sup,demand],axis=1)
                treasury=f[[k+'持有国债' for k in HOLD]]
                z=pd.concat([sup,f[HOLD]] if long else [sup,demand,treasury],axis=1)
                model='含2年期' if curve else '不含2年期'
                lags.append(lag_panel(y,base.loc[idx],z,period).assign(口径=basis,模型=model))
                cases={'政策与利差基准':None,'原粗供需':old*1000,'分券种供给':sup,'分机构需求':demand,
                       '政府债久期加权':weighted,'细分供需当月':both}
                if not long:
                    cases['各机构国债增持']=treasury
                    cases['国债净发行与机构增持']=pd.concat([sup.iloc[:,[0]],treasury],axis=1)
                    for k in treasury:cases[k]=treasury[[k]]
                # In the short panel the first six historical flows are unavailable.
                # Compare lagged variants with a separately matched baseline.
                if not long:cases['滞后对照基准']=None
                for h in range(1,7):cases[f'细分供需滞后{h}月']=both.shift(h)
                if not long:
                    cases['国债增持滞后对照当月']=treasury
                    for h in range(1,7):cases[f'国债增持滞后{h}月']=treasury.shift(h)
                for w in [120,60]:
                    for label,add in cases.items():
                        index=idx[6:] if not long and '滞后' in label else idx
                        X=base.loc[index] if add is None else base.loc[index].join(add/1000)
                        pred=trial(y.loc[index],X,w,minimum)
                        yy=y.loc[pred.index]
                        err=yy-pred.sum(axis=1)
                        ref=yy-pred.历史均值
                        score=100*(1-err.dot(err)/ref.dot(ref))
                        if add is None:
                            benchmark=err.copy();r0=score
                            if long:
                                prev=db.execute('select 解释度 from 增量检验 where 方案="政策与利差" and 口径=? and 模型=? and 窗口=?',(basis,model,w)).fetchone()[0]
                                assert abs(r0-prev)<1e-7
                        assert err.index.equals(benchmark.index)
                        n=len(err)
                        starts=np.random.default_rng(42).integers(n,size=(2000,(n+5)//6))
                        ix=((starts[:,:,None]+np.arange(6))%n).reshape(2000,-1)[:,:n]
                        delta=100*(benchmark**2-err**2).to_numpy()[ix].sum(1)/(ref.to_numpy()[ix]**2).sum(1)
                        lo,hi=np.quantile(delta,[.025,.975])
                        meta=dict(样本组=period,口径=basis,模型=model,窗口=w,方案=label)
                        gains=(benchmark**2-err**2)
                        drop=100*(gains.sum()-gains.max())/(ref.dot(ref)-ref[gains.idxmax()]**2)
                        tests.append({**meta,'首月':err.index[0],'末月':err.index[-1],'期数':n,'基准':r0,'解释度':score,'增量':score-r0,'去最佳月增量':drop,'最佳月':gains.idxmax(),'下界':lo,'上界':hi,'RMSE':np.sqrt((err**2).mean()),'改善月数':int((err.abs()<benchmark.abs()).sum())})
                        hist.append(pd.DataFrame({'月份':err.index,'变动':yy,'拟合':yy-err,'残差':err,'基准残差':benchmark,'历史均值':pred.历史均值}).assign(**meta))
    for name,obj in [('供需时滞',pd.concat(lags)),('供需增量',pd.DataFrame(tests)),('供需回测',pd.concat(hist))]:
        assert obj.notna().all().all()
        obj.to_sql(name,db,index=False,if_exists='replace')
