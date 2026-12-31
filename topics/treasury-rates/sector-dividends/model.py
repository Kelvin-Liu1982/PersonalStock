from pathlib import Path
import pandas as pd,numpy as np,math,json,glob
import sqlite3,os
basis=os.environ['RATES_BASIS']
db=sqlite3.connect('../output/rates.sqlite')
rate='中债10年' if basis=='月均' else '月末10年'
other='月末10年' if basis=='月均' else '中债10年'
endmonth=os.environ['RATES_END']
base=pd.read_sql_query('SELECT * FROM 指数'+basis+' ORDER BY 月份',db).set_index('月份')
base.index=pd.PeriodIndex(base.index,freq='M')
idx=base.index
def rows(f):return json.load(open(f))['result']['data']
stocks=[];groups={}
for l in open('stocks.txt'):
 sector,*codes=l.split();groups[sector]=codes
 for code in codes:
  a=pd.DataFrame([r for f in glob.glob('raw/'+code+'_[1-9]*.json') for r in rows(f)])
  assert len(a)==a.TRADE_DATE.nunique()==json.load(open('raw/'+code+'_1.json'))['result']['count']
  a.index=pd.to_datetime(a.TRADE_DATE);a=a.sort_index().loc[:endmonth]
  m=a.groupby(a.index.to_period('M')).last().reindex(idx)
  v=pd.DataFrame(index=idx)
  v['行业']=sector;v['代码']=code;v['名称']=a.SECURITY_NAME_ABBR.iloc[-1]
  v['PB']=m.PB_MRQ;v['PE']=m.PE_TTM.where(m.PE_TTM>0)
  v['月回报']=100*((1+a.CHANGE_RATE/100).groupby(a.index.to_period('M')).prod()-1).reindex(idx).where(m.CLOSE_PRICE.shift().notna())
  q=pd.DataFrame(rows('raw/'+code+'_0.json')).dropna(subset=['EX_DIVIDEND_DATE']).sort_values('EX_DIVIDEND_DATE')
  q.index=pd.to_datetime(q.EX_DIVIDEND_DATE).dt.to_period('M')
  assert not q.index.duplicated().any()
  q=q.reindex(pd.period_range('2008-01',endmonth,freq='M'))
  factor=(1+q.BONUS_IT_RATIO.astype(float).fillna(0)/10).cumprod()
  pay=q.PRETAX_BONUS_RMB.fillna(0)/10*factor.shift(1)
  v['派现']=pay.rolling(18).sum().reindex(idx)>0
  v['股息率']=100*(pay.rolling(12).sum()/factor).reindex(idx)/m.CLOSE_PRICE
  v['前期股息率']=v.股息率.shift()
  b=pd.DataFrame(json.load(open('raw/pb'+code+'.txt')),columns=['date','pb'])
  b.index=pd.to_datetime(b.date).dt.to_period('M')
  v['抽样PB']=pd.to_numeric(b.pb,errors='coerce').groupby(level=0).last().reindex(idx)
  if code=='600985':v.loc[:'2018-12',['PB','PE','抽样PB','股息率','月回报']]=np.nan
  for k in ['PB','PE','抽样PB']:
   v[k+'变动']=100*np.log(v[k].where(v[k]>0)).diff()
  v['入选']=v.派现.shift(1,fill_value=False)&v.PB变动.notna()
  stocks.append(v.rename_axis('月份').reset_index())
w=pd.concat(stocks,ignore_index=True)
out={}
for n,c in groups.items():
 a=w[w.行业==n].set_index('月份')
 t=a[a.入选]
 z=t.groupby(level=0)[['PB变动','PE变动','月回报']].mean().reindex(idx)
 z['家数']=t.groupby(level=0).size()
 z['PE家数']=t.groupby(level=0).PE变动.count()
 z['不筛分红']=a.groupby(level=0).PB变动.mean()
 z['长样本']=a[a.派现.groupby(a.代码).shift(1,fill_value=False)].groupby(level=0).抽样PB变动.mean()
 z['中位数']=t.groupby(level=0).PB变动.median()
 z['高息']=t[t.前期股息率>=3].groupby(level=0).PB变动.mean()
 z[['PB','PE','股息率']]=t.groupby(level=0)[['PB','PE','股息率']].median()
 z['利差']=z.股息率-base[rate]
 out[n]=z
print(pd.DataFrame({n:s.PB变动 for n,s in out.items()}).agg(['min','max','count']))
for n,s in out.items():print(n,s.PB变动.first_valid_index(),s.长样本.first_valid_index(),s.PE变动.abs().max(),s.iloc[-1][['家数','PB','PE','股息率','利差']].round(3).tolist())
def reg(y,x,h,ctrl=False):
 a=pd.DataFrame(dict(y=y,r=x,lag=x.shift(1)))
 if ctrl=='控制大盘':a['market']=base.沪深300总回报.shift(-h)
 if ctrl=='控制月份':a=a.join(pd.get_dummies(a.index.month,dtype=float).set_axis(a.index).iloc[:,1:])
 a=a.dropna()
 Y=a.y.values;X=np.column_stack([np.ones(len(a)),a.values[:,1:]])
 if len(Y)<25:return [len(Y)]+[None]*5
 U,D,V=np.linalg.svd(X,full_matrices=False)
 inv=np.einsum('ij,kj->ik',V.T/D,U)
 beta=np.einsum('ij,j->i',inv,Y);coef=beta[1]
 assert np.allclose(beta,np.linalg.lstsq(X,Y,rcond=None)[0])
 sc=pd.Series(inv[1]*(Y-np.einsum('ij,j->i',X,beta)),index=a.index).reindex(idx,fill_value=0).values
 L=max(4,h+1)
 se=np.sqrt((sc@sc+2*sum((1-j/(L+1))*(sc[j:]@sc[:-j]) for j in range(1,L+1)))*len(a)/(len(a)-X.shape[1]))
 return [len(Y),coef,coef-1.96*se,coef+1.96*se,math.erfc(abs(coef/se)/2**.5),-a.y.corr(a.r)]
res=[]
specs={'基准':'PB变动','控制月份':'PB变动','累计':'PB变动','控制大盘':'PB变动','另一利率口径':'PB变动','纯后续':'PB变动','滚动PE':'PE变动','总回报近似':'月回报','三大运营商及三桶油齐备':'PB变动','早期':'PB变动','长样本':'长样本','中位数':'中位数','不筛分红':'不筛分红','股息率≥3%':'高息'}
for n,z in out.items():
 for mode,k in specs.items():
  start={'长样本':'2010-02','三大运营商及三桶油齐备':'2022-11'}.get(mode,'2018-07')
  end='2022-10' if mode=='早期' else endmonth
  x=-10*base[other if mode=='另一利率口径' else rate].diff()
  for h in range(13):
   y=z[k].shift(-h).loc[start:pd.Period(end)-h]
   if mode=='累计':y=z[k].rolling(h+1).sum().shift(-h).loc[start:pd.Period(end)-h]
   if mode=='纯后续':
    if h==0:continue
    y=z[k].rolling(h).sum().shift(-h).loc[start:pd.Period(end)-h]
   res.append([n,mode,h,*reg(y,x,h,mode)])
r=pd.DataFrame(res,columns=['行业','口径','滞后','样本','系数','下界','上界','p','相关'])
for _,a in r.groupby(['口径',r.滞后==0]):
 p=a.p.dropna().sort_values()
 r.loc[p.index,'校正p']=(p*len(p)/np.arange(1,len(p)+1))[::-1].cummin().clip(upper=1)
print(r[r.滞后==0].pivot(index='行业',columns='口径',values='系数').round(2).to_string())
print(r[(r.口径.isin(['基准','控制大盘']))&((r.滞后==0)|(r.p<.05))].round(3).to_string(index=False))
print(r[r.口径=='基准'].pivot(index='行业',columns='滞后',values='系数').round(2))
print(r[(r.校正p<.05)&(r.滞后>0)].round(3).head(12))
sel=r[((r.行业=='银行')&(r.滞后==11))|((r.行业=='煤炭')&(r.滞后==2))]
print(sel.round(3).to_string(index=False))
print(r[(r.口径=='累计')&(r.p<.05)].round(3).to_string(index=False))
print(r[(r.口径=='长样本')&(r.滞后==0)].round(3))
print(r[(r.口径=='控制大盘')&(r.校正p<.05)].round(3))
print(r[(r.口径=='三大运营商及三桶油齐备')&(r.滞后==0)].round(3))
panel=pd.concat(out,names=['行业','月份']).reset_index()
for k in ['月末10年','中债10年','沪深300总回报']:panel[k]=panel.月份.map(base[k])
for df in [panel,w]:df['月份']=df.月份.astype(str)
assert r.query("口径=='基准'").系数.notna().all()

print(r.query("口径=='基准' and 校正p<0.05"))
print(r.query("口径=='控制大盘' and 滞后==0").round(2))
print(r.query("口径=='股息率≥3%' and 滞后==0").round(2))
print(r.query("口径=='基准'").loc[lambda a:a.groupby('行业').系数.apply(lambda x:x.abs().idxmax())].round(3))
print(w[w.月份==endmonth].groupby('行业').入选.sum())
for k,v in [('行业月度',panel),('代表股月度',w),('回归',r)]:v.to_json(k+'.json',orient='records',force_ascii=False)
for k,v in [('行业月度',panel),('行业回归',r),('公司',w)]:v.to_sql(k+basis if k!='公司' else k,db,index=False,if_exists='replace')
db.close()
