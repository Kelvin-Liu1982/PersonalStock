"""Public snapshots, fetched only in a disposable staging directory."""
import concurrent.futures as cf
import datetime as dt
import glob,json,subprocess,sys
from pathlib import Path
from urllib.parse import urlencode
import pandas as pd

def download(url):
    return subprocess.check_output(['curl','-fsSL','--compressed','--max-time','80','--retry','2',url])

def store(p,obj):
    p.write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':')),encoding='utf8')

def fetch_series(prefix,report,key='REPORT_DATE',filt='',earliest=None):
    rows=[]
    i=1
    while True:
        args=dict(reportName=report,columns='ALL',pageSize=500,pageNumber=i,
                  sortColumns=key,sortTypes='-1,1' if ',' in key else '-1')
        if filt:args['filter']=filt
        data=json.loads(download('https://datacenter-web.eastmoney.com/api/data/v1/get?'+urlencode(args)))['result']
        assert data and data['data'],report
        rows.extend(data['data'])
        if i>=data['pages'] or (earliest and rows[-1][key][:10]<=earliest):break
        i+=1
    assert len(rows)==len({tuple(row[c] for c in key.split(',')) for row in rows}),prefix
    if prefix=='city':
        counts=pd.Series([x['REPORT_DATE'] for x in rows]).value_counts()
        assert counts.iloc[1:].min()>=70 and counts.max()==70
    if prefix in ('bond','week','sh','city','lpr'):
        for f in Path('raw').glob(prefix+'[0-9]*.json'):f.unlink()
        prefix+='1'
    store(Path('raw',prefix+'.json'),{'result':{'data':rows,'count':len(rows)}})

def index(code,end):
    p=Path('dividend-index/raw',code+'.json')
    old=json.loads(p.read_bytes())
    start=(pd.Period(end)-4).start_time
    start=min(start,pd.Timestamp(old['data'][-1]['tradeDate'])-pd.Timedelta(days=45))
    url='https://www.csindex.com.cn/csindex-home/perf/index-perf?'+urlencode(dict(indexCode=code,startDate=start.strftime('%Y%m%d'),endDate=pd.Period(end).end_time.strftime('%Y%m%d')))
    data=json.loads(download(url))['data']
    # The first point on non-trading start dates can be carried over.
    cut=start.strftime('%Y%m%d')
    merged=[v for v in old['data'] if v['tradeDate']<=cut]+[v for v in data if v['tradeDate']>cut]
    assert len(merged)>=len(old['data'])-2 and data[-1]['indexCode']==code
    old['data']=merged
    store(p,old)

def refresh(end):
    errors=[]
    def optional(label,fn):
        try:fn()
        except Exception as e:errors.append(label+' 拉取失败，沿用已保存历史或留空 '+str(e)[:80])
    with cf.ThreadPoolExecutor(5) as pool:
        jobs=[]
        def submit(*args):jobs.append(pool.submit(*args))
        for name in ['ASSET_INVEST','INDUS_GROW','INCOME','CPI','PPI','PMI','CURRENCY_SUPPLY','TOTAL_RETAIL','RMB_LOAN','GDP']:
            report='RPT_ECONOMY_'+name
            submit(fetch_series,name if name in ['ASSET_INVEST','INDUS_GROW','INCOME'] else report,report)
        submit(fetch_series,'bond','RPTA_WEB_TREASURYYIELD','SOLAR_DATE','','2008-01-01')
        for prefix,code in [('sh','203'),('week','101')]:
            submit(fetch_series,prefix,'RPT_IMP_INTRESTRATEN','REPORT_DATE',f'(MARKET_CODE="001")(CURRENCY_CODE="CNY")(INDICATOR_ID="{code}")','2009-01-01')
        submit(fetch_series,'lpr','RPTA_WEB_RATE','TRADE_DATE','','2019-07-01')
        submit(fetch_series,'city','RPT_ECONOMY_HOUSE_PRICE','REPORT_DATE,CITY')
        for code in ['000300','000922','H00300','H00922']:submit(index,code,end)
        def sf():
            r=json.loads(subprocess.check_output(['curl','-fsSL','--retry','1','--max-time','30','-X','POST','https://data.mofcom.gov.cn/datamofcom/front/gnmy/shrzgmQuery']))
            p=Path('raw/sf.json')
            assert len(r)>=len(json.loads(p.read_bytes())) and 'tiosfs' in r[0]
            store(p,r)
        submit(optional,'社融',sf)
        def bis():
            b=download('https://data.bis.org/static/bulk/WS_CBPOL_csv_col.zip')
            assert b.startswith(b'PK')
            Path('raw/bis.zip').write_bytes(b)
        submit(optional,'BIS',bis)
        for j in jobs:j.result()
    sector=Path('sector-dividends')
    for f in (sector/'raw').glob('??????_*.json'):f.unlink()
    subprocess.run([sys.executable,'fetch.py'],cwd=sector,check=True)
    for code in codes():
        assert (sector/'raw'/f'{code}_0.json').is_file(),code
        a=json.loads((sector/'raw'/f'{code}_1.json').read_bytes())['result']
        assert len(list((sector/'raw').glob(code+'_[1-9]*.json')))==a['pages'],code
    # Long-history chart is an optional robustness source, independent of the core panel.
    cache={p:p.read_bytes() for p in (sector/'raw').glob('pb*.txt')}
    for p in cache:p.unlink()
    optional('长期PB',lambda:subprocess.run([sys.executable,'extend.py'],cwd=sector,check=True))
    for p,v in cache.items():
        if not p.exists():p.write_bytes(v)
    return errors

def codes():
    return [c for l in Path('sector-dividends/stocks.txt').read_text().splitlines() for c in l.split()[1:]]

def coverage(limit=None):
    def latest(pattern,key):
        return max(x[key][:10] for f in glob.glob(pattern) for x in json.loads(Path(f).read_bytes())['result']['data'])
    closed=pd.Period(dt.date.today(),freq='M')-1
    cap=min(closed,pd.Period(limit)) if limit else closed
    dates={n:latest('raw/'+n+'[0-9]*.json',k) for n,k in [('bond','SOLAR_DATE'),('week','REPORT_DATE'),('sh','REPORT_DATE')]}
    for c in ['000300','000922','H00300','H00922']:
        dates[c]=pd.Timestamp(json.loads(Path('dividend-index/raw/'+c+'.json').read_bytes())['data'][-1]['tradeDate']).strftime('%Y-%m-%d')
    for c in codes():dates[c]=latest('sector-dividends/raw/'+c+'_1.json','TRADE_DATE')
    for f in ['CPI','PPI','PMI','CURRENCY_SUPPLY','RMB_LOAN']:
        cap=min(cap,pd.Period(latest('raw/RPT_ECONOMY_'+f+'.json','REPORT_DATE')[:7]))
    for v in dates.values():
        m=pd.Period(v[:7])
        cap=min(cap,m if int(v[-2:])>=24 else m-1)
    # All stocks must have a close on the final broad-market trading date.
    for code in ['000300','000922','H00300','H00922']:
        d=[r['tradeDate'] for r in json.loads(Path('dividend-index/raw/'+code+'.json').read_bytes())['data'] if r['tradeDate'].startswith(cap.strftime('%Y%m'))]
        assert len(d)>=12 and int(max(d)[-2:])>=24,(code,cap)
        if code=='000300':last=pd.Timestamp(max(d)).strftime('%Y-%m-%d')
        assert pd.Timestamp(max(d)).strftime('%Y-%m-%d')==last
    for c in codes():
        assert any(r['TRADE_DATE'][:10]==last for r in json.loads(Path('sector-dividends/raw/'+c+'_1.json').read_bytes())['result']['data']),c
    return str(cap)
