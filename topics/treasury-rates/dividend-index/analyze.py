import json,pandas as pd,numpy as np
from pathlib import Path
def read(code):
 a=pd.DataFrame(json.load(open('raw/'+code+'.json'))['data'])
 a.index=pd.to_datetime(a.tradeDate)
 assert a.index.is_monotonic_increasing and a.index.is_unique
 return a
import sqlite3,os
basis=os.environ['RATES_BASIS']
db=sqlite3.connect('../output/rates.sqlite')
rate='中债10年' if basis=='月均' else '月末10年'
other='月末10年' if basis=='月均' else '中债10年'
d=pd.read_sql_query('SELECT * FROM 宏观 ORDER BY 月份',db).set_index('月份')[['月末10年','中债10年','制造业PMI','PPI']].copy()
d.index=pd.PeriodIndex(d.index,freq='M')
for n,k in [('红利','00922'),('沪深300','00300')]:
 a=read('0'+k);b=read('H'+k)
 b=b.loc[a.index]
 assert a.index.equals(b.index) and a.peg.equals(b.peg)
 p=a.close;t=b.close
 def mon(x):return x.groupby(x.index.to_period('M'))
 P=mon(p).last();T=mon(t).last()
 div=mon((t.pct_change()-p.pct_change())*p.shift()).sum().rolling(12).sum()
 d[n+'价格']=P;d[n+'全收益']=T;d[n+'总回报']=T.pct_change()*100
 d[n+'股息率']=100*div/P
 d[n+'利差']=d[n+'股息率']-d[rate]
 d[n+'PE']=mon(a.peg).last()
 d[n+'PE变化']=100*d[n+'PE'].pct_change(fill_method=None)
 d[n+'盈利收益率']=100/d[n+'PE']
 d[n+'盈利利差']=d[n+'盈利收益率']-d[rate]
d['红利超额']=d.红利总回报-d.沪深300总回报
d['相对PE变化']=100*(d.红利PE/d.沪深300PE).pct_change(fill_method=None)
d['国债变动BP']=d[rate].diff()*100
d['红利股息优势']=d.红利股息率-d.沪深300股息率
assert d.红利超额.notna().all() and d.沪深300总回报.notna().all()
print(d.tail(1).T.round(4),d.红利利差.rank(pct=True).iloc[-1])
def fit(Y,X,h=3):
 z=pd.concat([Y,X],axis=1).dropna()
 y=z.values[:,0];x=np.column_stack([np.ones(len(z)),z.values[:,1:]])
 inv=np.linalg.pinv(x);b=inv@y
 u=inv[1]*(y-x@b)
 se=np.sqrt((u@u+2*sum((1-j/(h+1))*(u[j:]@u[:-j]) for j in range(1,h+1)))*len(y)/(len(y)-len(b)))
 return [len(z),z.iloc[:,0].corr(z.iloc[:,1]),b[1],b[1]-1.96*se,b[1]+1.96*se]
s=[]
for n in ['红利PE变化','沪深300PE变化','相对PE变化','红利总回报','沪深300总回报','红利超额']:
 for label,x in [('全样本',d.国债变动BP),('2010—2019',d.国债变动BP.loc[:'2019']),('2020年起',d.国债变动BP.loc['2020':]),('另一利率口径',d[other].diff()*100),('滞后1个月',d.国债变动BP.shift()),('滞后3个月',d.国债变动BP.shift(3))]:
  s.append([n,label,*fit(d[n],-x/10)])
s=pd.DataFrame(s,columns=['指标','口径','样本','降息方向相关','估计','下界','上界'])
s['与收益率变化相关']=-s.pop('降息方向相关')
print(s.round(3).to_string(index=False))
print(d.groupby(d.国债变动BP.dropna().gt(0))[['红利总回报','沪深300总回报','红利超额']].mean())
print('levels',d[['月末10年','红利PE','沪深300PE','红利股息率']].corr())
u=[];f=[]
for h in [1,3,6,12,24]:
 A,B=[100*(d[n].shift(-h)/d[n]-1) for n in ['红利全收益','沪深300全收益']]
 for label,y in [('红利',A),('沪深300',B),('超额',A-B)]:
  for n in ['红利利差','红利股息率',rate,'红利股息优势','红利盈利收益率','国债变动BP','沪深300利差']:
   x=d[n]
   j=pd.concat([x,y],axis=1).dropna()
   g=j.iloc[:,1].groupby(pd.qcut(j.iloc[:,0],3,labels=False)).mean()
   u.append([h,label,n,*fit(y,x,max(h,3)),*g.values])
   preds=[]
   for i in range(96,len(d)-h):
    train=j.loc[:d.index[i]-h]
    if len(train)<60:continue
    beta=np.polyfit(train.iloc[:,0],train.iloc[:,1],1)
    preds.append([(np.polyval(beta,x.iloc[i])-y.iloc[i])**2,(train.iloc[:,1].mean()-y.iloc[i])**2])
   err=np.sqrt(np.mean(preds,axis=0))
   f.append(100*(1-err[0]/err[1]))
u=pd.DataFrame(u,columns=['月数','对象','变量','样本','相关','斜率','下界','上界','低组','中组','高组'])
u['误差降幅']=f
print(u[(u.月数==12)|(u.变量=='红利利差')].round(2).to_string(index=False))
for n,y in [('红利',d.红利全收益),('沪深300',d.沪深300全收益)]:
 print(n,fit(100*(y.shift(-12)/y-1),d[['月末10年',n+'股息率']],12))
d['滚动相关']=d.国债变动BP.rolling(36).corr(d.红利超额)
print(d.滚动相关.agg(['min','max']))
for k,v in [('月度',d.rename_axis('月份').reset_index().assign(月份=d.index.astype(str))),('联动',s),('预测',u)]:v.to_json(k+'.json',orient='records',force_ascii=False,indent=1)
cells=[]
for side,mask in [('下行',d.国债变动BP<0),('上行',d.国债变动BP>0)]:
 for market,fl in [('全部',mask),('大盘跌',d.沪深300总回报<0),('大盘涨',d.沪深300总回报>=0)]:
  t=d[mask&fl]
  cells.append([side,market,len(t),*t[['红利总回报','沪深300总回报','红利超额']].mean(),100*(t.红利超额>0).mean(),100*(t.红利总回报>0).mean()])
print(cells)
ctrl=fit(d.红利超额,pd.concat([-d.国债变动BP/10,d.沪深300总回报],axis=1))
print(ctrl)
data=[json.load(open(k+'.json')) for k in ['月度','联动','预测']]+[cells,ctrl]
Path('统计.json').write_text(json.dumps([cells,ctrl],ensure_ascii=False))
pd.read_json('月度.json').to_sql('指数'+basis,db,index=False,if_exists='replace')
for k,v in [('联动',s),('预测',u)]:v.to_sql(k+basis,db,index=False,if_exists='replace')
db.close()
