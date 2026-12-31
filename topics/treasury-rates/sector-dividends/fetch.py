import json,subprocess,concurrent.futures,pathlib,time
def fetch(item):
 code,i=item
 f=pathlib.Path(f'raw/{code}_{i}.json')
 if f.exists():return
 name,fields,sort=('RPT_VALUEANALYSIS_DET','SECURITY_CODE,TRADE_DATE,SECURITY_NAME_ABBR,CLOSE_PRICE,CHANGE_RATE,PE_TTM,PB_MRQ','&sortColumns=TRADE_DATE&sortTypes=-1') if i else ('RPT_SHAREBONUS_DET','ALL','')
 url=f'https://datacenter-web.eastmoney.com/api/data/v1/get?reportName={name}&columns={fields}&filter=(SECURITY_CODE%3D%22{code}%22)&pageSize=500&pageNumber={max(i,1)}'+sort
 try:
  b=subprocess.check_output(['curl','--compressed','-fsSL','--max-time','32','--retry','1',url])
  a=json.loads(b)['result']
  if a:f.write_bytes(b)
  elif i<5:print(item,b[:140],flush=True)
 except Exception as e:print(code,i,str(e)[:35],flush=True)
def stock(code):
 fetch((code,0))
 fetch((code,1))
 count=json.loads(pathlib.Path(f'raw/{code}_1.json').read_bytes())['result']['pages']
 for i in range(2,count+1):fetch((code,i))
with concurrent.futures.ThreadPoolExecutor(5) as pool:
 list(pool.map(stock,[code for l in open('stocks.txt') for code in l.split()[1:]]))
