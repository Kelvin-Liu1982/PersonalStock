"""python3 src/finance_forecast.py | node src/finance_forecast.mjs"""
import json
from statistics import median
from transition import read
from finance import COMPANIES

CASES = ['基准','改善','承压']
YEARS = ['2027E','2028E','2029E']
FIELDS = [['营收同比%',-50,50],['归母净利率%',-30,80],['分红率%',0,100],
          ['目标PE倍',1,100],['目标PB倍',0.1,15],['要求股息率%',0.1,20]]


def snapshot():
    w=read('05')
    bases,params=[],[]
    for code,name,_ in COMPANIES:
        def rows(sheet):
            return {r[2]:r for r in w[sheet][3:] if r[0]==code}
        p=rows('利润表')
        m=rows('月度行情与估值')
        fin=rows('估值财务基数')
        div=rows('年度股东回报')
        date=max(m)
        assert fin[date][4]==fin[date][7]=='2026-09' and date=='2026-12'
        rev=p['2026Q3'][4]+p['2025Q4'][4]-p['2025Q3'][4]
        profit=fin[date][6]
        grow=median(100*(p[f'{y}Q4'][4]/p[f'{y-1}Q4'][4]-1) for y in range(2023,2026))
        payout=median(div[str(y)][6] for y in range(2023,2026))
        hist=[m[t] for t in sorted(m)[-60:]]
        pe,pb,dy=[median(r[k] for r in hist if r[k] and r[k]>0) for k in (9,10,8)]
        bases.append([code,name,m[date][3],rev,profit,fin[date][12],m[date][5],m[date][4],grow,payout,pe,pb,dy])
        for case,d in zip(CASES,[0,1,-1]):
            inputs=[max(-5,min(5,grow))+3*d,100*profit/rev+2*d,payout+5*d,
                    pe*(1+.15*d),pb*(1+.15*d),dy-.5*d]
            for year in YEARS:
                params.append([name,case,year,*[round(x,2) for x in inputs]])
    return dict(base=bases,params=params)


def dashboard():
    w=read('05A')
    base=w['预测基期'][3:]
    pars=w['情景参数'][3:]
    assert [r[:2] for r in base]==[list(c[:2]) for c in COMPANIES]
    assert [r[:3] for r in pars]==[[n,c,t] for _,n,_ in COMPANIES for c in CASES for t in YEARS]
    for r in pars:
        for x,(field,lo,hi) in zip(r[3:],FIELDS):
            if not lo<=x<=hi:
                raise ValueError(f'{r[:3]} {field} 超出范围')
    return dict(base=base,params=[r[3:] for r in pars],fields=FIELDS,cases=CASES,years=YEARS)


if __name__=='__main__':
    print(json.dumps(snapshot(),ensure_ascii=False))
