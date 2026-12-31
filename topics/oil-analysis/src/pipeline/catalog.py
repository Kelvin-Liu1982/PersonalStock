"""Shared data dictionary. Each row contains cadence, series, frequency, coverage, unit, source, consumer, path, notes."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

def catalog(page):
    annual = json.loads((ROOT/"annual-outlook/data/weo2026.json").read_text(encoding="utf8"))
    rows = []
    def span(days):
        xs = sorted(str(d) for d in days if d is not None)
        return f"{xs[0]} → {xs[-1]} · {len(xs)} 期" if xs else "无可核验期次"
    def seq(axis, key):
        return span(d for d,v in zip(page[axis],page[key],strict=True) if v is not None)
    def add(freq,name,period,unit,feed,module,keys,note):
        # 目录中的更新计划与观测粒度分开，月度报告的目标期见口径栏。
        cadence = {'日':'周度','周':'周度','月':'月度','年':'年度','报告':'报告发布'}[freq]
        native = {'日':'日度','周':'周度','月':'月度','年':'年度','报告':'按期'}[freq]
        rows.append((cadence,name,native,period,unit,feed,module,keys,note))

    for k,name,code in [('brent','Brent 现货','RBRTE'),('wti','WTI 现货','RWTC')]:
        add('日',name,span(page['geoObservations'][k]),'美元/桶',f'EIA PET.{code}.D，FRED 备用 · fetch/prices.py','总览、地缘、突发、关联性',k,'只用真实报价日，价差取共同日期')
    for k,name,code in [('dxy','美联储广义美元','DTWEXBGS'),('dff','有效联邦基金利率','DFF'),('dgs10','美国十年期国债收益率','DGS10')]:
        add('日',name,span(page['macroNative'][k]['values']),'指数点' if k=='dxy' else '%','FRED '+code+' · fetch/macro/fred_macro.py','宏观、关联性、总览','macroNative.'+k,'各自原生日期，缓存沿用不算新发布')
    add('日','OVX 隐含波动率',span(page['geoObservations']['ovx']),'指数点','Yahoo ^OVX · fetch/geo/ovx.py','地缘、关联性','ovx','风险定价，不能直接认定供给中断')
    add('日','Brent 近月、远月及合约信息',span(page['brentTermMeta']['records']),'美元/桶','Yahoo BZ=F 与约 12 个月远月 · fetch/geo/brent_term.py','地缘、总览','brentTermMeta.records / brentTerm','合约切换、替代或缺失需标记，区间按可配对记录')
    add('周','美国普通汽油零售价格',span(page['nativeDaily']['gas']) if page.get('nativeDaily',{}).get('gas') else '旧快照缺原始周轴','美元/加仑','FRED GASREGW · fetch/prices.py','需求、关联性','gas','日轴沿用，×42 后减 WTI 为零售代理价差')
    add('周','NYMEX Brent 管理基金多空与净头寸',span(page['brentCotMeta']['records']),'手','CFTC 06765T · fetch/geo/cftc_cot.py','地缘','brentCotMeta.records / brentCot','仅期货，统计日与发布日期分开')
    for k,name,sid in [('total','美国商业原油库存','WCESTUS1'),('cushing','库欣库存','W_EPC0_SAX_YCUOK_MBBL'),('spr','战略储备','WCSSTUS1'),('prod','美国原油产量','WCRFPUS2'),('gasinv','汽油库存','WGTSTUS1'),('gasSupplied','汽油表观需求','WGFUPUS2'),('util','炼厂开工率','WPULEUS3')]:
        a = [d for d,v in zip(page['eiaDates'],page['eiaWeekly'][k],strict=True) if v is not None]
        add('周',name,span(a),'%' if k=='util' else '百万桶/日' if k in ['prod','gasSupplied'] else '百万桶','EIA PET.'+sid+'.W，仅 API，缺项按批次补查 · fetch/supply/eia_weekly.py',('需求' if k in ['gasinv','gasSupplied','util'] else '供给')+'、总览','eiaWeekly.'+k,'周五截止日归月，周值等权平均。月内标明截至日，缺周留空，不单独采集月度数据' if k=='util' else '月末库存取当月最后一个周五的周报值，月内单列，缺末周留空，不单独采集' if k=='spr' else '逐序列核验，原始千桶按需换算；同周齐备后组合')
    for k,name in [('steoWorldMonthly','世界'),('steoOpecMonthly','OPEC'),('steoNonOpecMonthly','非 OPEC'),('steoDoCTotal','非 OPEC 合作国'),('opecSpare','OPEC 有效剩余产能')]:
        spare = k=='opecSpare'
        add('月',name+('' if spare else '原油产量'),seq('opecSpareMonths' if spare else 'steoMonths',k),'百万桶/日','EIA STEO 月报 · fetch/supply/steo_monthly.py','供给、总览',k,('COPS_OPEC 官方总量（中东＋其他地区），旧版仅计中东，' if spare else '')+page['steoForecastStart']+' 起按预测处理')
    for k,name in [('steoOpecMembers','OPEC'),('steoDocMembers','非 OPEC 合作国')]:
        group=page[k]
        dates=[d for d,vs in zip(page['steoMonths'],zip(*group.values(),strict=True),strict=True) if all(v is not None for v in vs)]
        add('月',name+'分国产量 · '+str(len(group))+' 国',span(dates),'百万桶/日','EIA STEO · fetch/supply/steo_monthly.py','供给',k,'齐备期次。'+'、'.join(group))
    add('月','Brent 月均价',span(page['brentMonthly']),'美元/桶','EIA · fetch/prices.py','供给','brentMonthly','已结束月优先 EIA 月表，当前月只用有效报价日')
    for k,name in [('oecdCrude','原油'),('oecdProducts','成品油'),('oecdTotal','合计'),('oecdDays','覆盖天数')]:
        add('月','OECD 商业库存 · '+name,seq('oecdMonths',k),'天' if k=='oecdDays' else '百万桶','OPEC MOMR 表 9-1 · fetch/supply/oecd_stocks.py','供给、总览',k,'覆盖天数只展示最新及环比' if k=='oecdDays' else '同月基准，保留报告修订')
    add('月','OECD 报告环比',span(page['oecdReportedChanges']),'百万桶、天','表 9-1 Change 栏 · stocks.json 补录','供给','oecdReportedChanges','保留原表小数，不能用整数差覆盖')
    rig=page['rigDetail']
    for k,name in [('rigWorld','全球钻井合计'),('rigDetail','钻井分国、用途及作业位置')]:
        add('月',name,seq('rigMonths',k) if k=='rigWorld' else span(rig['months']),'台','Baker Hughes Excel · fetch/supply/rig_count.py、rig_detail.py','供给、总览',k,'注意 2024 年口径切换' if k=='rigWorld' else f"{len(rig['countries'])} 条地区/国家记录，油、气、其他，陆地、海上、内水，评分只用石油钻井")
    for k,n,source_name in [('cnProc','中国原油加工','国家统计局'),('cnImport','中国原油进口','海关')]:
        add('月',n,seq(k+'Months',k),'万吨/月',source_name+' · 中国加工和进口工作簿 · fetch/demand/refinery.py','需求、总览',k,'日均同比，合并月或估算值单列')
    for k,n in [('pmiUS','美国 ISM'),('pmiChina','中国官方'),('pmiEuro','欧元区 HCOB')]:
        add('月',n+' 制造业 PMI',seq('pmiMonths',k),'指数点','pmi_manufacturing.xlsx · fetch/demand/pmi_gdp.py','需求、总览',k,'同月齐备后判断广度及环比，内置备用值需标明')
    for k,n in [('ieaOmr','IEA OMR'),('opecMomr','OPEC MOMR'),('eiaSteo','EIA STEO')]:
        for key in sorted(page):
            if key.startswith(k) and key.endswith('Demand') and key[len(k):-6].isdigit():
                add('月',n+' · '+key[len(k):-6]+' 全球石油需求增量',seq(k+'Months',key),'百万桶/日',k[:3].lower().replace('ope','opec')+'_forecast.json · 按期维护','预测、总览',key,'按期次列出非空值，仅同目标年可比，保留近似值标记')
    for key in sorted(page):
        if key.startswith('eiaSteoBrent') and key[-4:].isdigit() and 'Actual' not in key:
            add('月','Brent '+key[-4:]+' 年均价预测',seq('eiaSteoPriceMonths',key),'美元/桶','EIA STEO 表 2 年度栏 · extract/eia_steo_price.py','预测、总览',key,'按月发布，目标为全年，历史实绩独立存放')
    prices=json.loads((ROOT/'data/processed/eia_steo_price.json').read_text())
    for k in ('brent','wti'):
        add('月',k.upper()+' 表 2 季度及年度矩阵',span(prices[k]),'美元/桶','STEO 报告 · processed/eia_steo_price.json','预测底稿',k,'季、年是目标跨度。WTI 和季度列仅留在中间层')
    add('报告','全球 GDP 历史与年度预测',span(page['gdpYears']),'%','IMF WEO · pmi_gdp.py 内置矩阵','需求','gdpValues / gdpActual','此列为目标年，实绩与预期分开')
    for k in sorted(page):
        if k.startswith('imfWoe') and k.endswith('Growth'):
            add('报告','IMF 全球增长 · '+k[6:10],seq('imfWoeMonths',k),'%','IMF WEO · pmi_gdp.py 内置矩阵','需求、总览',k,'同目标年逐期修订，1、4、7、10 月为现有期次')
    for edition,r in page['imfOilByEdition'].items():
        add('报告','IMF 油价假设 · '+edition+' 辑',span(r['months']),'美元/桶','IMF WEO · pmi_gdp.py 内置矩阵','预测','imfOilByEdition.'+edition,'三油均价，目标年 '+'、'.join(r['price'])+'，不与 Brent 直接求差')
    add('年','OPEC 七国产量合计',seq('opecYears','opec'),'百万桶/日','FRED 七国 · fetch/supply/opec_annual.py','历史留存','opec','部分合计，与月度 11 国不可拼接')
    for k in sorted(page):
        if k.startswith('ieaOutlook') and k[-4:].isdigit():
            add('年','IEA Oil '+k[-4:],seq('ieaOutlookYears',k),'百万桶/日','Oil 报告 PDF · extract/iea_oil.py','预测',k,'全球需求水平，列为目标年，回写需 --write')
        if k.startswith('opecWoo') and (k[-4:].isdigit() or k=='opecWooDemand'):
            add('年','OPEC WOO '+('2026' if k=='opecWooDemand' else k[-4:]),span(x[0] for x in page[k]),'百万桶/日','WOO 年报 · opec_forecast.json 按版维护','预测',k,'全球需求水平，列为目标年，仅比较共有锚点')
        if k.startswith('eiaAeoCons'):
            add('年','EIA AEO · '+page[k.replace('Cons','Case')],seq('eiaAeoYears',k),'百万桶/日','AEO 工作簿 · extract/eia_aeo.py','预测',k,'美国液体燃料消费，列为目标年，回写需 --write')
    add('年','IEA 世界能源展望专题',annual['meta']['updated'],'多种','annual-outlook/data/weo2026.json','独立专题',' / '.join(annual),'需求、危机、区域供应、价格、结构、投资和观点。日期为文件标注更新日，独立于 IMF WEO')

    return rows
