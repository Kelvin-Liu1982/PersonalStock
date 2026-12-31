"""Rolling ex-post attribution. Everything is measured in basis points of the 10Y move."""
import numpy as np
import pandas as pd

def factors(d,basis,curve):
    ending=basis=='月末'
    def yield_level(k):
        return d[('月末10年' if k=='中债10年' else k+'月末') if ending else k]
    y=yield_level('中债10年').diff()*100
    blocks={'资金面':{'1周Shibor':yield_level('Shibor1W').diff()*100,'3个月Shibor':yield_level('Shibor3M').diff()*100},
            '增长与信用':{'制造业PMI':d.制造业PMI.diff(),'M2同比':d.M2.diff(),'贷款同比多增':d.贷款同比多增千亿},
            '物价':{'CPI同比':d.CPI.diff(),'PPI同比':d.PPI.diff()},
            '海外利率':{'美国10年':yield_level('美债10年').diff()*100}}
    if curve: blocks['短端联动']={'中国2年':yield_level('中债2年').diff()*100}
    return y,blocks,yield_level('中债10年')

def estimate(d,basis,curve,window):
    y,blocks,level=factors(d,basis,curve)
    X=pd.DataFrame({k:v for z in blocks.values() for k,v in z.items()})
    out=[];details=[]
    for i in range(61,len(d)):
        past=pd.concat([y.rename('Y'),X],axis=1).iloc[max(0,i-window):i].dropna()
        if len(past)<60 or X.iloc[i].isna().any() or pd.isna(y.iloc[i]):continue
        target=past.pop('Y')
        mu=past.mean();sd=past.std().replace(0,1)
        a=((past-mu)/sd).to_numpy()
        # Ridge with unpenalized intercept. Training never includes month i.
        coef=np.linalg.solve(np.einsum('ij,ik->jk',a,a)+10*np.eye(a.shape[1]),
                             np.einsum('ij,i->j',a,(target-target.mean()).values))
        part=(X.iloc[i]-mu)/sd*coef
        meta={'月份':d.index[i],'口径':basis,'模型':'含2年期' if curve else '不含2年期','窗口':window}
        item={**meta,'样本':len(past),'训练开始':past.index[0],'训练结束':past.index[-1],
              '收益率':level.iloc[i],'变动':y.iloc[i],'历史均值':target.mean()}
        for label,cols in blocks.items():
            item[label]=part[list(cols)].sum()
            for k in cols:
                details.append({**meta,'分组':label,'变量':k,'输入':X.iloc[i][k],'均值':mu[k],'标准差':sd[k],'系数':coef[X.columns.get_loc(k)],'贡献':part[k]})
        item['拟合']=item['历史均值']+part.sum()
        item['残差']=item['变动']-item['拟合']
        item['短端联动']=item.get('短端联动',0.)
        item['主要项']=max(blocks,key=lambda k:abs(item[k]))
        item['提示']='未解释部分较大' if abs(item['残差'])>=abs(item[item['主要项']]) else item['主要项']
        assert abs(sum(item[k] for k in blocks)+item['历史均值']+item['残差']-item['变动'])<1e-8
        out.append(item)
    return out,details

def build(db):
    d=pd.read_sql('select * from 宏观 order by 月份',db).set_index('月份')
    allrows=[];details=[]
    for b in ['月均','月末']:
        for curve in [False,True]:
            for w in [120,60]:
                rows,parts=estimate(d,b,curve,w)
                if not rows or rows[-1]['月份']!=d.index[-1]:raise ValueError('归因缺少当月输入或连续历史不足')
                allrows.extend(rows);details.extend(parts)
    for name,data in [('驱动归因',allrows),('因子明细',details)]:
        df=pd.DataFrame(data)
        df.to_sql(name,db,if_exists='replace',index=False)
        df.to_json('output/'+name+'.json',orient='records',force_ascii=False)
    return d
