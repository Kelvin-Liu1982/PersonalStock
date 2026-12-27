"""05 market snapshot. Run finance_fetch.py CACHE, then finance.py CACHE | node finance_book.mjs OUTPUT."""
import json
from calendar import monthrange
from datetime import date
from finance_fetch import COMPANIES

NAMES=['历史分红','年度股东回报','月度行情与估值','历史分位','估值财务基数','市场数据来源']
from finance_fetch import MARKET_URLS as SOURCES
# Replace total shares by participating shares when confirmed in the distribution notice.
EXCEPTIONS={
    ('601985','2024-12'):20560136574,('601985','2025-06'):20526546917,
    ('601985','2025-12'):20513989817,('601985','2026-06'):20513989817,
    ('600795','2020-12'):17835619082}
DOCS=[
 [
  "600900",
  "2025年末",
  "https://static.cninfo.com.cn/finalpage/2026-07-10/1225416894.PDF#page=1"
 ],
 [
  "601985",
  "2025年末",
  "https://static.cninfo.com.cn/finalpage/2026-07-09/1225415281.PDF#page=1"
 ],
 [
  "600795",
  "2025年末",
  "https://static.cninfo.com.cn/finalpage/2026-07-07/1225410752.PDF#page=1"
 ],
 [
  "600863",
  "2025年末",
  "https://static.cninfo.com.cn/finalpage/2026-07-21/1225432688.PDF#page=1"
 ],
 [
  "601985",
  "2024年末基数",
  "https://static.cninfo.com.cn/finalpage/2025-08-28/1224598498.PDF#page=22"
 ],
 [
  "601985",
  "2025中期基数",
  "https://static.cninfo.com.cn/finalpage/2026-01-06/1224919821.PDF#page=1"
 ],
 [
  "601985",
  "2025年末基数",
  "https://static.cninfo.com.cn/finalpage/2026-07-09/1225415276.PDF#page=2"
 ],
 [
  "601985",
  "2026中期基数",
  "https://static.cninfo.com.cn/finalpage/2026-10-16/1225606815.PDF#page=2"
 ],
 [
  "600795",
  "2020年末基数",
  "https://www.chinamoney.com.cn/dqs/cm-s-notice-query/fileDownLoad.do?contentId=2346287&mode=open&priority=0#page=8"
 ],
 [
  "600795",
  "2021不分红",
  "https://epaper.cs.com.cn/zgzqb/images/2022-04/26/B287/zqB28726.pdf#page=1"
 ],
 [
  "600795",
  "2017停牌",
  "https://pdf.dfcfw.com/pdf/H2_AN201708280834330606_1.pdf#page=1"
 ]
]

def percentile(x,sample):
    if x is None:
        return None
    return 100*sum(v<=x for v in sample)/len(sample)

def previous_year(dt):
    d=date.fromisoformat(dt)
    return d.replace(year=d.year-1,day=min(d.day,monthrange(d.year-1,d.month)[1])).isoformat()

def common_reports(root,code):
    def reports(kind):
        raw=json.loads((root/(code+kind+'.json')).read_text())['result']['data']
        return {r['REPORT_DATE'][:7]:r for r in raw if r['REPORT_DATE']>='2014'}
    inc,bal,cf=map(reports,['GINCOME','GBALANCE','GCASHFLOW'])
    def flow(period,key,table):
        prev=str(int(period[:4])-1)
        x=table[period][key]
        if period.endswith('12'):
            return x
        a,b=table[prev+'-12'][key],table[prev+period[4:]][key]
        return x+a-b if None not in (x,a,b) else None
    def ebitda(t):
        keys=['FA_IR_DEPR','USERIGHT_ASSET_AMORTIZE','IA_AMORTIZE','LPE_AMORTIZE']
        # D&A supplementary disclosures are normally only available at half and full year.
        def da(p):
            if cf[p]['FA_IR_DEPR'] is None:
                raise ValueError((code,p,'缺折旧附注'))
            return sum(cf[p][k] or 0 for k in keys)
        depreciation=da(t)
        if t.endswith('06'):
            yr=str(int(t[:4])-1)
            depreciation+=da(yr+'-12')-da(yr+'-06')
        interest=flow(t,'FE_INTEREST_EXPENSE',inc)
        proxy=interest is None
        if proxy:
            interest=flow(t,'FINANCE_EXPENSE',inc)
        return (flow(t,'TOTAL_PROFIT',inc)+interest+depreciation)/1e8,proxy

    def bs(t):
        b=bal[t]
        debt=sum(b[k] or 0 for k in ('SHORT_LOAN','NONCURRENT_LIAB_1YEAR','LONG_LOAN','BOND_PAYABLE','LEASE_LIAB'))
        other=b['OTHER_EQUITY_TOOL'] or 0
        return [(debt-b['MONETARYFUNDS'])/1e8,b['MINORITY_EQUITY']/1e8,other/1e8,(b['TOTAL_PARENT_EQUITY']-other)/1e8]
    def latest(dt,tables,half=False):
        return max(t for t in tables[0] if (not half or t[5:] in ('06','12'))
                   and all(t in table and table[t]['NOTICE_DATE'][:10]<=dt for table in tables))
    def select(dt):
        ip=latest(dt,[inc])
        bp=latest(dt,[bal])
        ep=latest(dt,[cf,inc],True)
        amount,proxy=ebitda(ep)
        return [ip,inc[ip]['NOTICE_DATE'][:10],flow(ip,'PARENT_NETPROFIT',inc)/1e8,
                bp,bal[bp]['NOTICE_DATE'][:10],*bs(bp),ep,max(inc[ep]['NOTICE_DATE'],cf[ep]['NOTICE_DATE'])[:10],
                amount,'财务费用代理' if proxy else '利息费用']
    return select

def build_market(root,db):
    events,annual,monthly,ranks,bases,links=[],[],[],[],[],list(DOCS)
    for code,name,_ in COMPANIES:
        select=common_reports(root,code)
        def read(key):
            path=root/(code+key)
            raw=json.loads(path.read_text())
            if key=='qq':
                return raw['data']['sh'+code]['month']
            result=raw['result']
            if result['pages']!=1 or any(r['SECURITY_CODE']!=code for r in result['data']):
                raise ValueError(path)
            return result['data']
        for key,label in [('div','实施分红'),('val','行情估值'),('qq','月线核验'),('capital','早期股本')]:
            links.append([code,label,SOURCES[key].format(code=code)])
        payouts=[]
        for r in sorted(read('div'),key=lambda r:r['REPORT_DATE']):
            ex=(r['EX_DIVIDEND_DATE'] or '')[:10]
            if ex<'2015' or r['ASSIGN_PROGRESS']!='实施分配' or not r['PRETAX_BONUS_RMB']:
                continue
            period=r['REPORT_DATE'][:7]
            dps=r['PRETAX_BONUS_RMB']/10
            shares=EXCEPTIONS.get((code,period),r['TOTAL_SHARES'])
            kind='扣除回购' if (code,period) in EXCEPTIONS else '总股本估算'
            payouts.append([code,name,period,r['NOTICE_DATE'][:10],r['EQUITY_RECORD_DATE'][:10],ex,
                            dps,shares/1e8,shares*dps/1e8,kind])
        events.extend(payouts)
        for year in range(2016,2026):
            year=str(year)
            records=[r for r in payouts if r[2][:4]==year]
            if not records and (code,year)!=('600795','2021'):
                raise ValueError((code,year,'缺分配记录'))
            dps=sum(r[6] for r in records)
            paid=sum(r[8] for r in records)
            r=db[code,year+'Q4']
            profit=r['归母净利润']
            cash=r['经营现金流']-r['资本开支']
            annual.append([code,name,year,dps,paid,profit,paid/profit*100 if profit>0 else None,
                           cash,cash/paid if paid else None,len(records)])
        raw=read('val')
        daily={r['TRADE_DATE'][:10]:r for r in raw}
        older=sorted(read('capital'),key=lambda r:r['END_DATE'])
        quotes={row[0][:7]:row for row in read('qq')}
        history=[]
        for y in range(2016,2027):
            for m in range(1,13):
                month=f'{y}-{m:02}'
                if month>max(daily)[:7]:
                    break
                if month not in quotes:
                    if code!='600795' or month not in ('2017-07','2017-08'):
                        raise ValueError((code,month))
                    history.append([code,name,month,None]+[None]*9+['停牌'])
                    continue
                q=quotes[month]
                dt,close=q[0],float(q[2])
                if dt>max(daily):
                    dt=max(daily)
                    close=daily[dt]['CLOSE_PRICE']
                base=select(dt)
                bases.append([code,name,month,dt,*base])
                if y>=2018:
                    v=daily[dt]
                    if v['CLOSE_PRICE']!=close or close!=daily[max(d for d in daily if d[:7]==month)]['CLOSE_PRICE']:
                        raise ValueError((code,month,'月线不一致'))
                    shares=v['TOTAL_SHARES']/1e8
                    cap=v['TOTAL_MARKET_CAP']/1e8
                    pe,pb=v['PE_TTM'],v['PB_MRQ']
                    method='东方财富'
                else:
                    shares=[r['TOTAL_SHARES'] for r in older if r['END_DATE'][:10]<=dt][-1]/1e8
                    cap=shares*close
                    pe=cap/base[2] if base[2]>0 else None
                    pb=cap/base[8] if base[8]>0 else None
                    method='历史重算'
                dps=sum(r[6] for r in payouts if previous_year(dt)<r[5]<=dt)
                ev=cap+sum(base[5:8])
                multiple=ev/base[11] if base[11]>0 else None
                history.append([code,name,month,dt,close,shares,cap,dps,100*dps/close,
                                pe if pe and pe>0 else None,pb if pb and pb>0 else None,ev,multiple,method])
        monthly.extend(history)
        for i,row in enumerate(history):
            values=[]
            for n in (36,60,120):
                window=history[max(0,i+1-n):i+1]
                samples=[[r[col] for r in window if r[col]!=None] for col in (8,9,10,12)]
                values.extend([percentile(row[col],s) if len(window)==n and len(s)>=n*.75 else None
                               for col,s in zip((8,9,10,12),samples)])
                values.extend(map(len,samples))
            ranks.append(row[:2]+row[2:3]+values)
    fields=['股息率','PE','PB','EV倍数']
    return [
        [NAMES[0],'仅列除息已实施记录，含 2015 年滚动基数。每股为税前元，股数为亿股，金额亿元。分红总额按参与股份或总股本估算。',
         '代码 公司 归属期 实施公告 股权登记 除息日 每股分红 股数 现金分红 基数口径'.split(),events],
        [NAMES[1],'中期及年末分配按利润归属年相加。支付率用归母净利润，覆盖倍数用简化自由现金流。零分红时不计算覆盖倍数。金额亿元。',
         '代码 公司 归属年度 每股元 分红额估算 归母净利 支付率% 自由现金流 覆盖倍数 实施次数'.split(),annual],
        [NAMES[2],'月末最后成交日不复权收盘。最新月为截至日快照。金额亿元，股数亿股。2018 年起使用东方财富 PE、PB，早期按已公告历史数据估算。亏损 PE 留空。',
         '代码 公司 月份 交易日 收盘元 总股本 总市值 TTM每股元 股息率% PE_TTM PB_MRQ EV EV/EBITDA 量价来源'.split(),monthly],
        [NAMES[3],'按最近 36、60、120 个自然月计算小于等于当期的有效观测占比，单位 %。窗口未满或有效观测不足 75% 留空。N 为有效月数。样本数见分位样本。',
         ['代码','公司','月份']+[str(n)+'年'+k for n in (3,5,10) for k in fields],
         [r[:3]+r[3:7]+r[11:15]+r[19:23] for r in ranks]],
        ['分位样本','各滚动窗口的有效月数，样本不满时仍显示实际数量。',['代码','公司','月份']+[str(n)+'年'+k+'N' for n in (3,5,10) for k in fields],
         [r[:3]+r[7:11]+r[15:19]+r[23:27] for r in ranks]],
        [NAMES[4],'按成交日选取已公布报表，含后续追溯修订。EV 加净债务、少数股东权益与其他权益工具。EBITDA 滚动四季，采用最新可得中报或年报。单位亿元。',
         '代码 公司 月份 交易日 利润表期 公告日 归母TTM 资产负债期 公开日 净债务估算 少数权益 其他权益 普通股权益 EBITDA期 披露日 EBITDA 利息口径'.split(),bases],
        [NAMES[5],'行情以东方财富和腾讯证券月线交叉核验，股息率按除息日前滚动十二个月税前每股分红合计除以收盘价。财务源见财报来源。',['证券代码','数据项','链接'],links]]

def market_dashboard(w):
    def records(sheet):
        return [[r[0],r[1],*r[2:]] for r in w[sheet][3:]]
    result=[]
    events=records(NAMES[0])
    annual=records(NAMES[1])
    market=records(NAMES[2])
    ranks=records(NAMES[3])
    bases={(r[0],r[2]):r for r in records(NAMES[4])}
    for code,name,_ in COMPANIES:
        series=[]
        for r,p in zip(market,ranks,strict=True):
            if r[:3]!=p[:3]:
                raise ValueError('分位与月线错位')
            if r[0]!=code:
                continue
            if r[3]:
                b=bases[code,r[2]]
                if max(b[5],b[8],b[14])>r[3] or abs(r[4]*r[5]-r[6])>.0001 or abs(r[12]*b[15]-r[11])>.0001:
                    raise ValueError('估值校验失败 '+name+r[2])
            series.append([r[2],r[3],*r[4:13],*p[3:]])
        result.append(dict(months=series,annual=[r[2:] for r in annual if r[0]==code],
                           events=[r[2:] for r in events if r[0]==code and r[2]>='2016']))
    return result
