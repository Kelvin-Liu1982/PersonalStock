# -*- coding: utf-8 -*-
"""ETL 编排器：把五维度抓取结果合并成 data/dataset/*.json。

流水线（六步，顺序不可随意调整）：

    [1/6] 价格基准   src.fetch.prices          Brent / WTI / 汽油价 —— 决定日度日期轴
    [2/6] 跨维派生   裂解价差、BW 价差
    [3/6] 各维度抓取 供给侧 / 地缘 / 宏观金融 / 其他突发，各自产出序列
    [4/6–6/6] 注入离线序列，计算行情与五维风险。

3. **任何单一数据源失败都不能中断流水线。** fetch 公共层失败返回空，
   本文件对空结果做降级处理（对应区块留空而不是抛错）。
   ⚠️ 唯一例外是**价格基准**（Brent/WTI）：它是日度轴与所有派生序列的地基，
      两条都为空时继续跑只会把 prices.json 洗成全 null，故直接终止且不写盘。
4. **FRED 系列取不到时沿用上次已提交值**（见 `_fallback_fred`）。
   FRED 维护/不可达时 HTTP 200 返回的是维护页 HTML，`fetch_fred_csv` 会把它当 CSV
   解析并**静默返回 {}**（2026-10-22 实测）。宏观三条与汽油价因此会落成全 None，
   除了让图变空，还会把「拉取实时」的回落底稿一并洗掉。
   沿用规则：**只在旧日期上沿用旧值，绝不向新日期前向填充** —— 填充等于凭空造观测，
   会污染 dxy_chg5 预警、z 分数与相关系数矩阵。
"""
import datetime
import json
import os

from src import config, dataio
from src.common.series import align, last_value, pearson
from src.fetch import prices
from src.fetch.geo import ovx as geo_ovx
from src.fetch.geo import cftc_cot, brent_term
from src.fetch.macro import fred_macro
from src.fetch.shocks import events as shock_events
from src.fetch.supply import eia_weekly, opec_annual, opec_spare, steo_monthly
from src.paths import DATA_PROCESSED
from src.score import engine
from src.pipeline import weekly, governance, brent_months

# 2026-10-08：Brent/WTI 改直连 EIA 日度现货。FRED 的 DCOILBRENTEU / DCOILWTICO
# 是这两条的**转载**（抽样 12/12 个交易日同值），但 FRED 平台每周才批量补更一次，
# 最长滞后 7 天；EIA 直连是 T+1。宏观金融三条与汽油零售价仍走 FRED。
META_SOURCE = ("价格：EIA 日度现货（PET.RBRTE.D / PET.RWTC.D，直连；"
               "FRED 的 DCOILBRENTEU/DCOILWTICO 为同源转载，每周补更、滞后约一周）"
               " · 宏观金融与汽油零售价：FRED（美国圣路易斯联储）公开序列")


# 相关系数矩阵的 5 条序列（顺序即矩阵行列顺序）
CORR_LABELS = ["Brent", "裂解价差", "波动率", "广义美元指数（DTWEXBGS）", "BW价差"]


def load_processed(name):
    """读取 data/processed/<name>.json；缺失返回 {}。"""
    path = os.path.join(DATA_PROCESSED, name)
    if not os.path.exists(path):
        print(f"  [offline]  {name} 缺失，该区块留空")
        return {}
    with open(path) as handle:
        return json.load(handle)


def _build_date_axis(raw_price_map):
    """日度日期轴 = 所有价格序列日期的并集（升序）。"""
    return sorted(set().union(*(set(m) for m in raw_price_map.values())))


def _fallback_fred(raw, series_map, label):
    """FRED 取不到时，用**上次已提交数据集**里的同名序列填回空键（沿用旧值）。

    触发场景：FRED 维护/不可达（2026-10-22 实测）时 ``fetch_fred_csv`` 会把维护页
    当 CSV 解析并**静默返回 {}**。照原样 align 会把这些键写成全 None，后果有两层：
      ① 宏观金融两图（DFF + 10Y 美债、广义美元指数）与裂解价差图变「本图暂无数据」；
      ② 更严重 —— 会把实时态的回落底稿洗掉（loadLive 在 FRED 失败时回落 SNAPSHOT）。

    与 STEO 的既有先例同思路（无数据回落上次快照，见下方 [6/6]）。
    ⚠️ 本函数只填回**旧日期上的真实历史值**，不为新日期编造观测；新日期上的取值
       由下游 ``align`` 的前向填充负责，与周度序列（GASREGW）既有的日轴处理同口径
       —— 末端是一段持平段，dxy_chg5 因此变动为 0、不会触发假预警。
    """
    missing = [k for k in series_map if not raw.get(k)]
    if not missing:
        return raw
    prev = dataio.load_data()
    prev_dates = prev.get("dates") or []
    for k in missing:
        arr = prev.get(k) or []
        rebuilt = {}
        for i, d in enumerate(prev_dates):
            if i < len(arr) and arr[i] is not None:
                rebuilt[d] = arr[i]
        if rebuilt:
            raw[k] = rebuilt
            last_d = sorted(rebuilt)[-1]
            print(f"  [{label}]  ⚠ FRED 无 {k}（{series_map[k]}），沿用上次已提交值 "
                  f"{len(rebuilt)} pts（末值 {last_d}={rebuilt[last_d]}）")
        else:
            print(f"  [{label}]  ⚠ FRED 无 {k}（{series_map[k]}），且无历史值可沿用（本次为空）")
    return raw


def _build_correlation(series_list):
    """对给定的多条序列两两求皮尔逊相关系数，返回对称方阵。

    相关系数满足 corr(a,b) == corr(b,a)，旧实现 ``n×n`` 全量调用 pearson，
    5 条序列时 25 次里有 15 次是重复计算。这里只算上三角（含对角线）再镜像，
    pearson 调用降到 n(n+1)/2 = 15 次；结果逐格等价（pearson 本身对称）。
    """
    n = len(series_list)
    matrix = [[None] * n for _ in range(n)]
    for i in range(n):
        for j in range(i, n):
            value = pearson(series_list[i], series_list[j])
            matrix[i][j] = value
            matrix[j][i] = value
    return matrix


def derive_market(data):
    """Compute on observation dates, then align back to the shared calendar."""
    weekly.clip_axis(data)
    brent_months.reconcile(data)
    dates = data["dates"]
    meta = data["meta"]
    observed = dict(meta.get("observations", {}))
    geo = data.get("geoObservations",{})
    for key in ("brent","wti"):
        if key in geo:
            observed[key] = geo[key]
    usd_native = data.get("macroNative",{}).get("dxy",{}).get("values",{})
    if usd_native:
        observed["dxy"] = [d for d in dates if d in usd_native]
    meta["observations"] = observed
    if "brent" in geo and "wti" in geo:
        geo["spot"] = sorted(set(geo["brent"]) & set(geo["wti"]))
    if data.get("gas"):
        data["crack"] = [g*config.GAL_PER_BBL-w if g is not None and w is not None else None
                         for g,w in zip(data["gas"],data["wti"],strict=True)]
    data["spread_bw"] = [b-w if b is not None and w is not None else None
                         for b,w in zip(data["brent"],data["wti"],strict=True)]
    end = data["kpis"]["latest_date"]
    indices = {}
    for key in ("brent", "wti", "dxy"):
        valid = set(observed[key]) if key in observed else None
        indices[key] = [i for i, day in enumerate(dates)
                        if day <= end and data[key][i] is not None and
                        (day in valid if valid is not None else datetime.date.fromisoformat(day).weekday() < 5)]
    meta["calendarApprox"] = any(k not in observed for k in indices)
    data["sessions"] = indices

    def take(key, axis="brent"):
        return [data[key][i] for i in indices[axis]]

    def expand(values, axis="brent", carry=True):
        lookup = dict(zip(indices[axis], values))
        if not carry:
            return [lookup.get(i) for i in range(len(dates))]
        return align({dates[i]: v for i, v in lookup.items() if v is not None}, dates)

    days = take("dates")
    prices_b = take("brent")
    ret = shock_events.returns(prices_b)
    vol = shock_events.realized_vol(ret)
    shocks = shock_events.derive(days, prices_b, ret)
    dollar = take("dxy", "dxy")
    # Count genuine observations only.
    native = data.get("macroNative", {}).get("dxy", {}).get("values")
    usd_days = ([d for d in dates if d <= end and d in native] if native
                else take("dates", "dxy"))
    macro = fred_macro.derive(usd_days, [native[d] for d in usd_days] if native else dollar)
    data.update(ret=expand(ret, carry=False), vol20=expand(vol),
                dxy_chg5=align(dict(zip(usd_days, macro["dxy_chg5"])), dates), events=shocks["events"])
    data["corr"] = {"labels": CORR_LABELS, "matrix": _build_correlation(
        [prices_b, take("crack"), vol, take("dxy"), take("spread_bw")])}
    for key in ("brent", "wti", "dxy", "spread_bw", "crack", "vol20"):
        data["kpis"][key] = last_value(take(key, key if key in indices else "brent"))
    governance.prepare(data)
    engine.apply(data)
    governance.verify(data)
    if data.get("weeklyBatch"):
        governance.freeze_scores(data)


def build(force=False):
    stamp=governance.now()
    data=dataio.load_data()
    log={}
    try:
        governance.load_releases(data)
        log=weekly.collect(data,stamp,force)
        data["meta"]["source"]=META_SOURCE
        for prefix,method in (("opecSpare",opec_spare.fetch),("opec",opec_annual.fetch)):
            axis,values=weekly.fetch(log,prefix,method,([],[]))
            key=prefix+("Years" if prefix=="opec" else "Months")
            if axis and len(axis)==len(values) and (not data.get(key) or axis[-1]>=data[key][-1]):
                data[key],data[prefix]=axis,values
                log[prefix]="received"
            else:
                log.setdefault(prefix,"cache")
        if log.get("brent")=="same_batch" and data.get("brentMonthly"):
            monthly={}
            log["brentMonthly"]="same_batch"
        else:
            monthly=weekly.fetch(log,"brentMonthly",prices.fetch_brent_monthly,{})
        brent_months.reconcile(data,monthly)
        log.setdefault("brentMonthly","received" if monthly else "cache")
        for source in (_offline_supply(log),_offline_demand()):
            governance.merge_offline(data,source,log)
        derive_market(data)
        governance.publish(data,"dataset",log,stamp)
        print("EIA 周批次",data["weeklyBatch"],"行情截至",data["kpis"]["latest_date"])
        return data
    except Exception as exc:
        governance.failure("dataset",log,exc)
        raise


def _offline_supply(log=None, online=True):
    """供给侧离线产物：OPEC 月度产量 / 美国 SPR / OECD 库存 / 全球钻井数。"""
    out = {}

    # ⚠️ 2026-10-11「OPEC 原油产量」图换源（MOMR 表 5-7 12 国 → STEO 表 3d 11 国）+
    #    「Non-OPEC DoC 原油产量」图同步换源（MOMR 10 国 → STEO 表 3d 10 国）后，
    #    旧键 opecMonths / opecMonthly / opecMonthlyCountries / opecMonthlyMeta /
    #    nonOpecDoCMonths / nonOpecDoCTotal / nonOpecDoCCountries / nonOpecDoCMeta
    #    全部随之下线；原 `opec_momr.py` 脚本与其存档 opec_monthly.json 已于
    #    2026-10-23 移出仓库（口径要点留档在 README「已下线口径留档」）。
    #    两张图现都走下方 STEO 表 3d 分项键（见 swm 块）。

    spr = load_processed("us_spr.json")
    out["usSprMonths"] = spr.get("months", [])
    out["usSpr"] = spr.get("spr", [])
    out["usSprMeta"] = spr.get("source", "")

    oecd = load_processed("oecd_stocks.json")
    out["oecdMonths"] = oecd.get("months", [])
    out["oecdCrude"] = oecd.get("crude", [])
    # products = 成品油/石化产品等非原油商业库存（IEA 口径）；与 oecdTotal（=crude+products）不同口径
    out["oecdProducts"] = oecd.get("products", [])
    out["oecdTotal"] = oecd.get("total", [])
    out["oecdDays"] = oecd.get("days", [])
    out["oecdMeta"] = oecd.get("source", "")

    rig = load_processed("rig_world.json")
    out["rigMonths"] = rig.get("months", [])
    out["rigWorld"] = rig.get("world", [])
    out["rigDetail"] = rig.get("detail")
    out["rigMonthlyMeta"] = " | ".join(
        part for part in (rig.get("source", ""), rig.get("scope", "")) if part)

    # 全球视角：EIA STEO 官方 API 的**月度**原油产量（世界 / OPEC / 非 OPEC）。
    # ⚠️ 2026-10-10 起由**季度**改**月度**：用户提供 STEO base tables Excel
    #    （data/raw/eia_steo/oct26_base.xlsx / 3atab），里面有 2022-01~2027-12 共 72 个月的
    #    月度列，分辨率远高于季度。旧季度口径脚本 `steo_world.py` 已废弃不用，
    #    其键 steoQuarters / steoWorld / steoOpec / steoNonOpec / nonOpecDoCQuarter /
    #    othersQuarter 随之移除（DoC/Others 那两条拆分线本就依赖 MOMR，与月度口径不同源）。
    #    值是 mb/d 日均速率（月值即该月日均），**不得做任何月度加总/平均换算**。
    # 2026-10-16 换源：STEO 月度产量由「手工下载 base tables xlsx + 解析」改为
    # **EIA STEO 官方 API**（src/fetch/supply/steo_monthly.py），并随本步骤实时抓取，
    # 使 `python run.py build` 每月自动拿到最新一期（此前挂在 extract 步骤，build 不刷新）。
    # ⚠️ API 失败/返回空时回落 processed json（上次成功快照），保证流水线不中断。
    if not online:
        return out
    swm = None
    try:
        swm = steo_monthly.fetch()
    except Exception as exc:                      # 任何异常都不阻断流水线
        print(f"  [offline]  STEO 月度 API 抓取异常：{exc}")
    if log is not None:
        log["steo"]="received" if swm else "cache"
    if not swm:
        print("  [offline]  STEO 月度 API 无数据，回落上次快照 steo_world_monthly.json")
        swm = load_processed("steo_world_monthly.json")
    out["steoMonths"] = swm.get("months", [])
    out["steoForecastStart"] = swm.get("forecastStart")
    out["steoForecastIndex"] = swm.get("forecastIndex")
    out["steoLastHistorical"] = swm.get("lastHistorical")
    out["steoWorldMonthly"] = (swm.get("world") or {}).get("crude", [])
    out["steoOpecMonthly"] = (swm.get("opec") or {}).get("crude", [])
    out["steoNonOpecMonthly"] = (swm.get("nonOpec") or {}).get("crude", [])
    out["steoWorldMeta"] = " | ".join(
        part for part in (swm.get("meta", ""), swm.get("source", "")) if part)
    # OPEC 11 国分项（EIA STEO API COPR_*，脚注 c 口径、不含阿联酋）。
    # ⚠️ 2026-10-11「OPEC 原油产量」图换源：MOMR 表 5-7 12 国 → 本键 11 国。
    #    72 月轴与 steoMonths 对齐；分国行仅历史段有值（预测月为 null），合计的
    #    预测段仍由 steoOpecMonthly 承载（徽章经 steoHistCut 标到末个历史月）。
    out["steoOpecMembers"] = swm.get("opecMembers", {})
    out["steoOpecMembersMeta"] = swm.get("opecMembersMeta", "")
    # OPEC+ 非 OPEC 参与国（DoC）10 国分项 + 合计（EIA STEO API COPR_*，脚注 b 的
    # other participants 段）。⚠️ 2026-10-11「Non-OPEC DoC 原油产量」图换源：
    # MOMR 表 5-7（31 月，2024-02 起）→ 本键（57 月历史段 2022-01 起，与全球图同轴）。
    # 分国行仅历史段有值（预测月为 null）；合计行含预测段，徽章经 steoHistCut 标到末个历史月。
    out["steoDocMembers"] = swm.get("docMembers", {})
    out["steoDoCTotal"] = swm.get("docTotal", [])
    out["steoDoCMeta"] = swm.get("docMembersMeta", "")

    return out


def _offline_demand():
    """需求侧离线产物：制造业 PMI / GDP 增速预期 / 中美炼厂高频指标。"""
    out = {}

    pmi = load_processed("pmi_data.json")
    out["pmiMonths"] = pmi.get("months", [])
    out["pmiUS"] = pmi.get("us", [])
    out["pmiChina"] = pmi.get("china", [])
    out["pmiEuro"] = pmi.get("euro", [])
    out["pmiMeta"] = pmi.get("meta", "")

    gdp = load_processed("gdp_expectation.json")
    out["gdpYears"] = gdp.get("years", [])
    out["gdpValues"] = gdp.get("values", [])
    out["gdpActual"] = gdp.get("actual", [])
    out["gdpMeta"] = gdp.get("meta", "")

    # IMF《WEO》期次面板（「逐期修正」图）。与上面的 GDP 快照同源 —— 都由
    # pmi_gdp.py 的 WOE_VINTAGES 期次矩阵派生，不在这里做任何二次计算。
    # growth 是按目标年分组的 {年份: [各期次值]}，前端按年取数组，故展开成扁平键。
    woe = load_processed("imf_woe.json")
    out["imfWoeMonths"] = woe.get("months", [])
    growth = woe.get("growth") or {}
    for year, seq in growth.items():
        out["imfWoe%sGrowth" % year] = seq
    out["imfWoeMeta"] = {
        "woeSrc": (woe.get("meta") or {}).get("woeSrc", ""),
        "latestKey": woe.get("latestKey", ""),
        # 页尾「IMF《世界经济展望》X 更新」中的 X 由这里派生，不再在 dashboard.js 里另写一遍
        "latestLabel": woe.get("latestLabel", ""),
        "vintages": woe.get("vintages", []),
    }

    # IMF 油价基准假设期次面板（「IMF 油价基准预测」图，挂在「未来展望」模块）。
    # 与上面 GDP 面板同源 —— 都由 pmi_gdp.py 的 WOE_OIL_VINTAGES 矩阵派生（同一套期次轴），
    # 这里只做扁平化展开，不做任何二次计算。
    # ⚠️ 按 WEO 辑（edition）分组：imfOilEditions = 按钮顺序（["2025","2026"]），
    # imfOilByEdition[辑年] = {months, price:{目标年:[各期次值]}, actual, meta}。
    # 前端卡片右上角用年份按钮在「2025 辑 / 2026 辑」间切换，各辑独立成图，
    # 不再把 2025 辑的「次年」与 2026 辑的「当年」拼到一张图（消除跨辑撞键 / 双线问题）。
    oil = load_processed("imf_woe_oil.json")
    out["imfOilEditions"] = oil.get("editions", [])
    out["imfOilByEdition"] = oil.get("byEdition", {})

    # EIA STEO 表 2 油价基准预测期次面板（「EIA 油价基准预测」图，outlook8）。
    # 与上面的 IMF 油价面板并列成「原油价格预测」组：全球只有这两家发布油价预测，
    # IEA / OPEC 只做需求预测。EIA 逐月发布（本地 10 期 PDF），频率比 IMF 的季度更细。
    # 由 src/extract/eia_steo_price.py 从各期 STEO PDF 表 2 提取，这里只扁平化展开，
    # 不做任何二次计算。⚠️ EIA 是 Brent 现货单一品种，IMF 是三品种简单平均，
    # 两者绝对值差 1~14 美元，横向对照只比修订路径（meta.口径 已写明）。
    steo = load_processed("eia_steo_price.json")
    steo_brent = steo.get("brent") or {}
    steo_vintages = steo.get("vintages", [])
    out["eiaSteoPriceMonths"] = steo_vintages
    latest_v = (steo.get("meta") or {}).get("latest", "") or (steo_vintages[-1] if steo_vintages else "")
    targets = sorted({k[1:] for v in steo_vintages for k in steo_brent.get(v, {})
                      if len(k) == 5 and k.startswith("Y") and k[1:].isdigit() and k[1:] >= v[:4]})
    for y in targets:
        out["eiaSteoBrent" + y] = [steo_brent.get(v, {}).get("Y" + y) if v[:4] <= y else None
                                   for v in steo_vintages]
    for key, value in steo_brent.get(latest_v, {}).items():
        if len(key) == 5 and key.startswith("Y") and key[1:].isdigit() and key[1:] < latest_v[:4] and value is not None:
            out["eiaSteoBrentActual" + key[1:]] = {key[1:]: value}
    out["eiaSteoPriceMeta"] = {
        "steoSrc": steo.get("source", ""),
        "latest": latest_v,
        "frequency": (steo.get("meta") or {}).get("frequency", ""),
        "vintages": steo_vintages,
        "口径": (steo.get("meta") or {}).get("口径", ""),
    }

    ref = load_processed("refinery.json")
    for key in ("usUtilMonths", "usUtil", "usUtilMeta",
                "cnProcMonths", "cnProc", "cnProcMeta",
                "cnImportMonths", "cnImport", "cnImportMeta"):
        out[key] = ref.get(key, [])

    return out


if __name__ == "__main__":
    import sys
    build("--retry-week" in sys.argv)
