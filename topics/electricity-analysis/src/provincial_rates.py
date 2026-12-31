"""Province-specific proxies. Published rates and modelled coal-only rates are distinct."""
import csv
from collections import defaultdict
from paths import DATA

CEC='https://pdf.dfcfw.com/pdf/H3_AP202512311811775347_1.pdf#page=67'
GZ='https://nyj.guizhou.gov.cn/ztzl/jytazl/201710/t20171009_27922664.html'
def load(name):
    with (DATA/('06_'+name+'.csv')).open(encoding='utf8') as f:
        return list(csv.reader(f))[1:]

def estimate(raw,places,months,years):
    cec={(str(i),p):float(x) for p,*row in load('cec_rates') for i,x in enumerate(row,2019) if x}
    if set(places)-{p for y,p in cec}:raise ValueError('分省煤耗缺行')
    source=load('disclosures')
    base={};fixed={};mix={};details=[];prov={};levels={};normal={}
    for t,row in months.items():
        for k in [0,1]:
            total=sum(raw[t,p][4+k] for p in places)
            for p in places:base[t,p,k]=raw[t,p][4+k]*row[1+k]/total
    def span(y,m):return [f'{y}-{i:02}' for i in range(1,int(m)+1)]
    for y,m,p,f,v,scope,policy,name,url in source:
        k=['煤电','气电'].index(f)
        ts=span(y,m)
        old=sum(base[t,p,k] for t in ts)
        if policy in ('转引校准','省级校准'):
            for t in ts:
                if (t,p,k) in fixed:raise ValueError('披露覆盖重叠')
                fixed[t,p,k]=base[t,p,k]*float(v)/old
    for t,row in months.items():
        for k in [0,1]:
            free=[p for p in places if (t,p,k) not in fixed]
            remaining=row[1+k]-sum(fixed.get((t,p,k),0) for p in places)
            if remaining<0:raise ValueError('已锁定量超过全国目标')
            factor=remaining/sum(base[t,p,k] for p in free)
            for p in places:mix[t,p,k]=fixed.get((t,p,k),base[t,p,k]*factor)
    for y,m,p,f,v,scope,policy,name,url in source:
        k=['煤电','气电'].index(f)
        old,new=[sum(d[t,p,k] for t in span(y,m)) for d in [base,mix]]
        i=len(details)+4
        details.append([y+'-'+m.zfill(2),p,f,scope,policy,float(v),old,new,f'=G{i}-F{i}',f'=H{i}-F{i}',name,url])
    def national(y):return years.get(y,years[max(years)])[10]
    # The coal share discounts the reliability of a mixed thermal proxy in gas-heavy provinces.
    for y in sorted({t[:4] for t in months}):
        ref=str(max(2019,min(2023,int(y))))
        for p in places:
            local=cec.get((ref,p));cn=cec[ref,'全国']
            fossil=raw[ref,p][2]
            share=raw[ref,p][4]/fossil if fossil else 0
            method='同年火电代理' if y==ref else '历史回推' if y<ref else '延用相对差'
            rate=national(y)*(1+share*((local or cn)/cn-1))
            if not local or not share:method='全国基准'
            if (y,p)==('2016','贵州'):
                rate=302.28;method='统调煤电参考'
            prov[y,p]=[y,p,national(y),ref,local,cn,share,method,rate]
    for t,row in months.items():
        y=t[:4]
        # Maintain the 01A monthly coal mass. Zero output implies no meaningful observed intensity.
        norm=row[1]*national(y)/sum(mix[t,p,0]*prov[y,p][-1] for p in places)
        normal[t]=norm
        for p in places:
            levels[t,p]=[mix[t,p,0],mix[t,p,1],prov[y,p][-1]*norm,base[t,p,0],base[t,p,1]]
    for y,p in prov:
        ts=[t for t in months if t[:4]==y]
        vals=[sum(levels[t,p][j] for t in ts) for j in [0,1,3,4]]
        rate=sum(levels[t,p][0]*levels[t,p][2] for t in ts)/vals[0] if vals[0] else None
        levels[y,p]=[*vals[:2],rate,*vals[2:]]
        prov[y,p].extend([rate,vals[0],len(ts)])
    return levels,details,list(prov.values()),normal

def sheets(add,details,prov):
    add('煤耗披露原表','中电联《中国电力行业统计年鉴2024》表 2-41。6000 千瓦及以上电厂发电煤耗，克标煤/千瓦时，非燃煤专属。空白为缺报。','地区 2019 2020 2021 2022 2023 来源',[[p,*[float(x) if x else None for x in r],CEC] for p,*r in load('cec_rates')],[15,14,14,14,14,14,90])
    add('分省煤电煤耗','克标煤/千瓦时。初值＝01A基准×[1＋参考年煤电占化石比重×(省火电煤耗÷全国火电煤耗－1)]。贵州2016采用统调参考。每月按全国总用煤等比校准，期间煤耗按电量加权。无煤电留空。','年份 省份 全国基准 参考年 省火电 全国火电 煤电权重 估算方法 初值 加权煤耗 煤电亿度 月数',prov,[12,13,15,12,14,14,15,22,15,15,16,12])
    add('煤气电披露核验','均为年初至所示月份，亿千瓦时。省级校准和转引校准按原月度曲线分配，余省按同燃料比例调平。转引为二手数据。下限仅检查全省是否覆盖子集，差值不可作为预测误差。','截至 省份 类型 范围 用途 披露值 原模型 新模型 原减披露 新减披露 来源 链接',details,[14,12,12,20,18,14,14,14,14,14,48,90])
