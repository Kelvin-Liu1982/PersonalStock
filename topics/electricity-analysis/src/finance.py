"""python3 src/finance.py CACHE | node src/finance_book.mjs OUTDIR
05 is a four-company consolidated snapshot. Annual rows are Q4 year-to-date.
"""
import json
import sys
from pathlib import Path
from finance_fetch import COMPANIES, REPORTS, url
from finance_market import build_market, market_dashboard

CODES=[r[0] for r in COMPANIES]
NAMES=[r[1] for r in COMPANIES]
PDF=['1225648852','1225630598','1225623604','1225629198']
SCHEMA=[
 ('利润表','营业收入 营业成本 税金及附加 销售费用 管理费用 研发费用 财务费用 利息费用 投资收益 其他收益 资产减值收益 信用减值收益 营业利润 营业外收入 营业外支出 利润总额 所得税 净利润 归母净利润 少数股东损益 扣非归母 基本EPS',
 'OPERATE_INCOME OPERATE_COST OPERATE_TAX_ADD SALE_EXPENSE MANAGE_EXPENSE RESEARCH_EXPENSE FINANCE_EXPENSE FE_INTEREST_EXPENSE INVEST_INCOME OTHER_INCOME ASSET_IMPAIRMENT_INCOME CREDIT_IMPAIRMENT_INCOME OPERATE_PROFIT NONBUSINESS_INCOME NONBUSINESS_EXPENSE TOTAL_PROFIT INCOME_TAX NETPROFIT PARENT_NETPROFIT MINORITY_INTEREST DEDUCT_PARENT_NETPROFIT BASIC_EPS'),
 ('资产负债表','货币资金 应收账款 存货 流动资产 长期股权投资 固定资产 在建工程 无形资产 非流动资产 总资产 短期借款 应付账款 一年内到期 流动负债 长期借款 应付债券 租赁负债 非流动负债 总负债 归母权益 少数股东权益 总权益',
 'MONETARYFUNDS ACCOUNTS_RECE INVENTORY TOTAL_CURRENT_ASSETS LONG_EQUITY_INVEST FIXED_ASSET CIP INTANGIBLE_ASSET TOTAL_NONCURRENT_ASSETS TOTAL_ASSETS SHORT_LOAN ACCOUNTS_PAYABLE NONCURRENT_LIAB_1YEAR TOTAL_CURRENT_LIAB LONG_LOAN BOND_PAYABLE LEASE_LIAB TOTAL_NONCURRENT_LIAB TOTAL_LIABILITIES TOTAL_PARENT_EQUITY MINORITY_EQUITY TOTAL_EQUITY'),
 ('现金流量表','销售收现 经营流入 购买付现 支付职工 支付税费 经营流出 经营现金流 投资流入 资本开支 投资支付 投资流出 投资现金流 取得借款 筹资流入 偿债付现 分红及付息 筹资流出 筹资现金流 汇率影响 现金净增 期初现金 期末现金',
 'SALES_SERVICES TOTAL_OPERATE_INFLOW BUY_SERVICES PAY_STAFF_CASH PAY_ALL_TAX TOTAL_OPERATE_OUTFLOW NETCASH_OPERATE TOTAL_INVEST_INFLOW CONSTRUCT_LONG_ASSET INVEST_PAY_CASH TOTAL_INVEST_OUTFLOW NETCASH_INVEST RECEIVE_LOAN_CASH TOTAL_FINANCE_INFLOW PAY_DEBT_CASH ASSIGN_DIVIDEND_PORFIT TOTAL_FINANCE_OUTFLOW NETCASH_FINANCE RATE_CHANGE_EFFECT CCE_ADD BEGIN_CCE END_CCE'),
 ('补充指标','加权ROE 固定折旧 使用权折旧 无形摊销 长待摊销','ROEJQ FA_IR_DEPR USERIGHT_ASSET_AMORTIZE IA_AMORTIZE LPE_AMORTIZE')]
MODES=['年度','累计','单季','TTM']
METRICS={
 '盈利能力':'营业收入 营收同比 营业成本 毛利润 毛利率 营业利润 净利润 净利率 归母净利润 归母同比 扣非归母 扣非同比 非经常损益 EBIT EBITDA 基本EPS',
 '资本回报':'加权ROE 合并ROE ROA ROIC估算 净利率 资产周转 权益乘数 平均资产 平均权益 平均投入资本',
 '现金流与资本开支':'经营现金流 经营同比 资本开支 开支同比 自由现金流 自由现金流同比 现金含量 开支覆盖 收现比 投资现金流 筹资现金流 应收账款',
 '负债与偿债能力':'总资产 总负债 资产负债率 有息债务估算 净债务估算 短债占比 货币资金 在建工程 利息费用 利息保障 流动比率 净债务倍数'}
PERCENT='营收同比 毛利率 净利率 归母同比 扣非同比 加权ROE 合并ROE ROA ROIC估算 经营同比 开支同比 自由现金流同比 现金含量 开支覆盖 收现比 资产负债率 短债占比'.split()
RATIOS='资产周转 权益乘数 利息保障 流动比率 净债务倍数'.split()
KEY=['代码','公司','报告期','公告日']
def ratio(x,y,scale=100):
    return x/y*scale if x is not None and y is not None and y>0 else None

def growth(x,y):
    if x is None or y is None or not y:
        return None
    return (x-y)/abs(y)*100

def periods():
    return [f'{y}Q{q}' for y in range(2015,2027) for q in range(1,5) if (y,q)<=(2026,3)]

def pull(root):
    tables={}
    statements={c:{} for c in CODES}
    for j,(code,name,_) in enumerate(COMPANIES):
        for report in REPORTS:
            data=json.loads((root/(code+report+'.json')).read_text())['result']['data']
            for r in data:
                date=r['REPORT_DATE']
                period=date[:4]+'Q'+str(int(date[5:7])//3)
                if period not in periods():
                    continue
                if r['SECURITY_CODE']!=code or r['SECURITY_NAME_ABBR']!=name:
                    raise ValueError(name+date)
                statements[code].setdefault(period,{})[report]=r
    for report,(sheet,labels,fields) in zip(REPORTS,SCHEMA):
        head=KEY+labels.split()
        rows=[]
        for code,name,_ in COMPANIES:
            for period in periods():
                s=statements[code][period]
                values=s[report] if report!='MAINFINADATA' else {**s['GCASHFLOW'],**s[report]}
                row=[code,name,period,s[report]['NOTICE_DATE'][:10]]
                for f in fields.split():
                    x=values[f]
                    # 2017Q3 comparative statement, p.22, has no FX item for 2016Q3.
                    if code=='600795' and period=='2016Q3' and f=='RATE_CHANGE_EFFECT':
                        x=None
                    row.append(x if x is None or f in ('ROEJQ','BASIC_EPS') else x/1e8)
                rows.append(row)
        tables[sheet]=[head,rows]
    return tables

def database(tables):
    db={}
    for sheet,labels,_ in SCHEMA:
        head,rows=tables[sheet]
        if head!=KEY+labels.split() or len(rows)!=4*len(periods()):
            raise ValueError('05 表头或行数异常 '+sheet)
        for i,row in enumerate(rows):
            c,n,_=COMPANIES[i//len(periods())]
            if row[:3]!=[c,n,periods()[i%len(periods())]]:
                raise ValueError('05 公司和期间错位 '+sheet)
            record=db.setdefault((c,row[2]),{})
            record.update(zip(head,row))
            record[sheet+'公告日']=row[3]
    for r in db.values():
        if abs(sum(r[f] or 0 for f in ('经营现金流','投资现金流','筹资现金流','汇率影响'))-r['现金净增'])>1e-6:
            raise ValueError('现金净增额未对平 '+r['公司']+r['报告期'])
        if abs(r['期初现金']+r['现金净增']-r['期末现金'])>1e-6:
            raise ValueError('现金余额未对平 '+r['公司']+r['报告期'])
        if abs(r['总资产']-r['总负债']-r['总权益'])>.0001 or abs(r['净利润']-r['归母净利润']-(r['少数股东损益'] or 0))>.0001:
            raise ValueError('合并报表不平 '+r['公司']+r['报告期'])
    return db

FLOWS=(SCHEMA[0][1].split()[:-1]+SCHEMA[2][1].split()[:-2]+SCHEMA[3][1].split()[1:])
def point(db,code,t,mode):
    y,q=int(t[:4]),int(t[-1])
    now=db[code,t]
    start=f'{y-1}Q4'
    r=now.copy()
    if mode=='单季' and q>1:
        start=f'{y}Q{q-1}'
        prev=db[code,start]
        for f in FLOWS:
            r[f]=now[f]-prev[f] if None not in (prev[f],now[f]) else None
        r['期初现金']=prev['期末现金']
    if mode=='TTM':
        start=f'{y-1}Q{q}'
        if q!=4:
            last,prev=db[code,f'{y-1}Q4'],db[code,start]
            for f in FLOWS:
                r[f]=now[f]+last[f]-prev[f] if None not in (now[f],last[f],prev[f]) else None
            r['期初现金']=prev['期末现金']
    if (mode=='TTM' and q!=4) or (mode=='单季' and q!=1):
        r['加权ROE']=r['基本EPS']=None
    begin=db.get((code,start))
    def average(f):
        return (r[f]+begin[f])/2 if begin is not None else None
    def debt(a):
        return sum(a[f] or 0 for f in '短期借款 一年内到期 长期借款 应付债券 租赁负债'.split())
    def capital(a):
        return a['总权益']+debt(a)-a['货币资金']
    revenue,net,interest=r['营业收入'],r['净利润'],r['利息费用']
    ebit=r['利润总额']+interest if interest is not None else None
    da=sum(r[f] or 0 for f in FLOWS[-4:]) if r['固定折旧'] is not None else None
    assets,equity=average('总资产'),average('总权益')
    invested=(capital(r)+capital(begin))/2 if begin else None
    fcf=r['经营现金流']-r['资本开支']
    gross=revenue-r['营业成本']
    r.update(毛利润=gross,毛利率=ratio(gross,revenue),净利率=ratio(net,revenue),
             非经常损益=r['归母净利润']-r['扣非归母'],EBIT=ebit,
             EBITDA=ebit+da if None not in (ebit,da) else None,
             平均资产=assets,平均权益=equity,平均投入资本=invested,合并ROE=ratio(net,equity),
             ROA=ratio(net,assets),ROIC估算=ratio(ebit*.75 if ebit is not None else None,invested),
             资产周转=ratio(revenue,assets,1),权益乘数=ratio(assets,equity,1),
             自由现金流=fcf,现金含量=ratio(r['经营现金流'],net),开支覆盖=ratio(r['经营现金流'],r['资本开支']),
             收现比=ratio(r['销售收现'],revenue),资产负债率=ratio(r['总负债'],r['总资产']),
             有息债务估算=debt(r),净债务估算=debt(r)-r['货币资金'],
             短债占比=ratio((r['短期借款'] or 0)+(r['一年内到期'] or 0),debt(r)),
             利息保障=ratio(ebit,interest,1),流动比率=ratio(r['流动资产'],r['流动负债'],1))
    r['净债务倍数']=ratio(r['净债务估算'],r['EBITDA'],1) if q==4 and mode!='单季' else None
    return r

def analysis(db):
    for mode in MODES:
        for c in CODES:
            for t in periods():
                year=int(t[:4])
                if year<(2016 if mode=='年度' else 2021) or (mode=='年度' and t[-1]!='4'):
                    continue
                r=point(db,c,t,mode)
                old=point(db,c,str(year-1)+t[4:],mode)
                r['频率']=mode
                for f,label in zip('营业收入 归母净利润 扣非归母 经营现金流 资本开支 自由现金流'.split(),
                                   '营收同比 归母同比 扣非同比 经营同比 开支同比 自由现金流同比'.split()):
                    r[label]=growth(r[f],old[f])
                yield r,old

def ticker_value(db):
    sums=[sum(db[c,t]['归母净利润'] for c in CODES) for t in ('2026Q3','2025Q3')]
    change=growth(*sums)
    return ['四家发电企业归母净利',round(sums[0],2),'亿元',f'{change:+.2f}%（同比）','down' if change<0 else 'up','05 利润表','2026 前三季度']

def source(root):
    tables=pull(root)
    db=database(tables)
    results=list(analysis(db))
    for sheet,labels,_ in SCHEMA[:3]:
        head,raw=tables[sheet]
        tables[sheet+'同比']=[head, [row[:4]+[growth(v,w) for v,w in zip(row[4:],raw[i-4][4:])] for i,row in enumerate(raw) if row[2][:4]>'2015']]
        if sheet!='资产负债表':
            keys=labels.split()
            if sheet=='利润表':
                keys=keys[:-1]
            single=[(r,old) for r,old in results if r['频率']=='单季']
            src=KEY[:3]+[sheet+'公告日']
            tables['单季'+sheet]=[KEY+keys,[[r[k] for k in src+keys] for r,_ in single]]
            tables['单季'+sheet+'同比']=[KEY+keys,[[r[k] for k in src]+[growth(r[k],old[k]) for k in keys] for r,old in single]]
    for sheet,labels in METRICS.items():
        keys=KEY[:3]+['频率']+labels.split()
        tables[sheet]=[keys,[[r[k] for k in keys] for r,_ in results]]
    links=[[c,n,kind,'https://static.cninfo.com.cn/finalpage/2026-10-'+day+'/'+pdf+'.PDF'] for (c,n,kind),day,pdf in zip(COMPANIES,['31','28','27','28'],PDF)]
    for c,n,_ in COMPANIES:
        links.extend([[c,n,label,url(c,t)] for t,label in zip(REPORTS,['合并利润表','合并资产负债表','合并现金流量表','主要指标'])])
    links.append(['600795','国电电力','2016Q3 汇率核对','https://file.finance.sina.com.cn/211.154.219.97%3A9494/MRGG/CNSESH_STOCK/2017/2017-10/2017-10-31/3844836.PDF#page=22'])
    return dict(tables=tables,links=links,ticker=ticker_value(db),market=build_market(root,db))

def dashboard(w,ticker=None):
    db=database({s:[w[s][2],w[s][3:]] for s,_,_ in SCHEMA})
    metrics=list(dict.fromkeys(' '.join(METRICS.values()).split()))
    rows=[]
    for r,_ in analysis(db):
        rows.append([r['频率'],CODES.index(r['代码']),r['报告期'],*[round(r[k],6) if r[k] is not None else None for k in metrics]])
    return dict(market=market_dashboard(w),companies=COMPANIES,metrics=metrics,percent=PERCENT,ratios=RATIOS,rows=rows,modes=MODES)

if __name__=='__main__':
    print(json.dumps(source(Path(sys.argv[1])),ensure_ascii=False,allow_nan=False))
