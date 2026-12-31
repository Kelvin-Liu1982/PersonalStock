import pandas as pd,numpy as np,glob,json,math
from pathlib import Path
import os,csv,io,zipfile,sqlite3
end=os.environ['RATES_END']
basis=os.environ['RATES_BASIS']
rate='中债10年' if basis=='月均' else '月末10年'
other='月末10年' if basis=='月均' else '中债10年'

def read(f,key='REPORT_DATE'):
 a=pd.concat([pd.DataFrame(json.load(open(p))['result']['data']) for p in glob.glob('raw/'+f+'.json')])
 a.index=pd.to_datetime(a.pop(key))
 if f!='city*':assert a.index.is_unique
 return a.sort_index()
b=read('bond*','SOLAR_DATE')
assert (b.EMM00166466-b.EMM00588704-b.EMM01276014).abs().max()<.001
z=b[['EMM00588704','EMM00166462','EMM00166466','EMM00166469','EMG00001310']].copy()
z.columns=['中债2年','中债5年','中债10年','中债30年','美债10年']
z=z.join(read('sh[0-9]*').IR_RATE.rename('Shibor3M'),how='outer')
z=z.join(read('week[0-9]*').IR_RATE.rename('Shibor1W'),how='outer')
d=z.resample('MS').mean().loc['2008':end]
d['月末10年']=z['中债10年'].resample('MS').last()
for k in ['中债2年','中债5年','中债30年','美债10年','Shibor1W','Shibor3M']:
 d[k+'月末']=z[k].resample('MS').last()
with zipfile.ZipFile('raw/bis.zip') as archive:
 rows=csv.reader(io.TextIOWrapper(archive.open('WS_CBPOL_csv_col.csv')))
 headers=next(rows)
 record=next(row for row in rows if row[0]=='M' and row[2]=='CN')
 bis={pd.Timestamp(k):float(v) for k,v in zip(headers[13:],record[13:]) if v}
 d['BIS一年期贷款利率']=pd.Series(bis)
d['交易日数']=z['中债10年'].resample('MS').count()
d['10减2利差BP']=100*(d['中债10年']-d['中债2年'])
d['30减10利差BP']=100*(d['中债30年']-d['中债10年'])
d['中美利差BP']=100*(d['中债10年']-d['美债10年'])
for f,k,n in [('CPI','NATIONAL_SAME','CPI'),('PPI','BASE_SAME','PPI'),('PMI','MAKE_INDEX','制造业PMI'),('CURRENCY_SUPPLY','BASIC_CURRENCY_SAME','M2'),('CURRENCY_SUPPLY','CURRENCY_SAME','M1'),('TOTAL_RETAIL','RETAIL_TOTAL_SAME','社零'),('RMB_LOAN','RMB_LOAN','新增贷款亿元'),('GDP','SUM_SAME','实际GDP累计'),('GDP','DOMESTICL_PRODUCT_BASE','GDP累计亿元'),('INDUS_GROW','BASE_SAME','工业'),('ASSET_INVEST','BASE_SAME','投资'),('INCOME','ACCUMULATE_SAME','财政收入累计')]:
 d[n]=read(('RPT_ECONOMY_' if f not in ['INDUS_GROW','ASSET_INVEST','INCOME'] else '')+f)[k]
d.loc[d.index.month<=2,['工业','社零','投资']]=np.nan
d['贷款同比多增千亿']=d['新增贷款亿元'].diff(12)/1000
s=pd.DataFrame(json.load(open('raw/sf.json')))
s.index=pd.to_datetime(s.date,format='%Y%m')
d['社融亿元']=s.tiosfs
d['社融同比多增千亿']=d['社融亿元'].diff(12)/1000
c=read('city*')
assert not c.reset_index().duplicated(['REPORT_DATE','CITY']).any()
g=c.groupby(level=0).SECOND_HOUSE_SEQUENTIAL
print(g.count().value_counts())
d['二手房环比']=g.mean().where(g.count()==70)-100
l=read('lpr*','TRADE_DATE').loc['2019-08':].resample('MS').last()
d['LPR1年']=l.LPR1Y
d['LPR5年以上']=l.LPR5Y
d['事后实际利率代理']=d['中债10年']-d.CPI
d['10年月变BP']=100*d['中债10年'].diff()
d.index=d.index.to_period('M')
m=d.loc['2010':]
print(m.agg(['count','min','max']).T.round(3).assign(start=m.apply(lambda a:a.first_valid_index()),end=m.apply(lambda a:a.last_valid_index())))
print(m[['中债10年','10年月变BP','工业','投资','社零','二手房环比']].tail())
print(m['10年月变BP'].std(),m['中债10年'].idxmin(),m['中债10年'].idxmax())
d['投资原值']=d.投资
d.loc[d.投资.abs()>30,'投资']=np.nan
names=['中债30年','中债5年','中债2年','Shibor3M','LPR1年','LPR5年以上','M2','贷款同比多增千亿','社融同比多增千亿','二手房环比','制造业PMI','工业','社零','投资','CPI','PPI','财政收入累计','实际GDP累计']
out=[];checks=[]
for name in names:
 q=name=='实际GDP累计'
 a=d.copy()
 if q:
  a.index=a.index.asfreq('Q')
  a=a.groupby(level=0).mean().loc[:a[name].last_valid_index()]
 y=a[name]*(100 if name in names[:6] else 1)
 x=a[rate].diff()*-10
 W=pd.DataFrame(dict(const=1,x=x,x1=x.shift(),base=y.shift(),short=a['中债2年'].shift(),us=a['美债10年'].diff(),pmi=a.制造业PMI.shift(),cpi=a.CPI.shift(),m2=a.M2.shift(),trend=np.arange(len(x))))
 if name=='中债2年':del W['short']
 W=W.T.drop_duplicates().T
 for h in range(7 if q else 19):
  for mode in ['基准','剔除疫情','控制短端','另一利率口径','纯后续','单月','增加动量','2019年底前','2020年起']:
   if mode=='控制短端' and name=='中债2年':continue
   end=a.index+h
   ok=a.index.year>=2010
   if mode=='剔除疫情':ok &= (end.year<2020)|((a.index-1).year>2022)
   if mode=='2019年底前':ok &= end.year<2020
   if mode=='2020年起':ok &= a.index.year>=2020
   V=W.copy()
   if mode=='控制短端':V['s']=a['中债2年'].diff()
   if mode=='另一利率口径':
    V['x']=-10*a[other].diff()
    V['x1']=V.x.shift()
   resp=y.shift(-h)-y.shift()
   if mode=='单月':resp=y.diff().shift(-h)
   if mode=='纯后续':
    if not h:continue
    resp=y.shift(-h)-y
    V['base']=y
   if mode=='增加动量':
    V['dy']=y.diff().shift()
    V['ppi']=a.PPI.diff().shift()
    V=V.T.drop_duplicates().T
   ix=ok&V.notna().all(axis=1)&resp.notna()
   X=V[ix].to_numpy();Y=resp[ix].to_numpy();n,k=X.shape
   if n<max(35,k*3) or np.linalg.matrix_rank(X)<k:continue
   if mode=='基准' and not q and h in [1,3,6,9,12,16]:
    dates=a.index[ix]
    errs=[]
    for j,dt in enumerate(dates):
     tr=dates+h<=dt-2
     if dt.year<2018 or tr.sum()<72:continue
     errs.append([(Y[j]-xx[j]@np.linalg.lstsq(xx[tr],Y[tr],rcond=None)[0])**2 for xx in [X,np.delete(X,1,axis=1)]])
    if len(errs)>=30:
     full,base=np.sqrt(np.mean(errs,axis=0))
     checks.append([name,h,len(errs),full,base,100*(1-full/base)])
   inv=np.linalg.pinv(X)
   B=inv@Y
   u=np.zeros(len(y)); u[ix]=(Y-X@B)*inv[1]
   L=max(2 if q else 4,h+1)
   se=np.sqrt((u@u+2*sum((1-j/(L+1))*(u[j:]@u[:-j]) for j in range(1,L+1)))*n/(n-k))
   v=B[1]
   out.append([name,mode,h,n,v,v-1.96*se,v+1.96*se,math.erfc(abs(v/se)/2**.5),str(a.index[ix][0]),str(a.index[ix][-1])])
r=pd.DataFrame(out,columns=['指标','模型','期数','样本量','估计','下界','上界','p','首期','末期'])
f=r[r.模型=='基准'].sort_values('p')
r['BH调整p']=(f.p*len(f)/np.arange(1,len(f)+1))[::-1].cummin().clip(upper=1)
f=r[r.模型=="基准"]
d.loc['2010':].rename_axis('月份').reset_index().assign(月份=lambda x:x.月份.astype(str)).to_json('月度数据.json',orient='records',force_ascii=False,indent=1)
r.to_json('回归结果.json',orient='records',force_ascii=False,indent=1)
test=pd.DataFrame(checks,columns=['指标','期数','次数','含当期利率变化RMSE','不含RMSE','误差降幅%'])
print(test.pivot(index='指标',columns='期数',values='误差降幅%').round(1))
test.to_json('滚动检验.json',orient='records',force_ascii=False,indent=1)

with sqlite3.connect('output/rates.sqlite') as db:
 pd.read_json('月度数据.json').to_sql('宏观',db,index=False,if_exists='replace')
 r.to_sql('宏观回归'+basis,db,index=False,if_exists='replace')
 test.to_sql('滚动检验'+basis,db,index=False,if_exists='replace')
