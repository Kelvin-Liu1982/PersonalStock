"""读 data/*.xlsx → 组装 JSON → 注入 src/template.html → 输出 output/index.html。

设计原则：
  1. 单向流。只读 xlsx，只写 output/index.html；永远不会回写数据源。
  2. 列按「表头名称」取值，不依赖列顺序（在 xlsx 里左右挪列不会破坏构建）。
  3. 数值缺失写 None，前端统一显示「—」，绝不补 0。
  4. 派生指标（日均、同比、台账汇总）在 Python 侧算完，前端只负责画。

运行： python src/build_html.py
"""
import json
import re
from datetime import datetime

import paths
from xlsx_read import read_workbook

# 列名契约：{输出键: xlsx 表头}
MAP_METRICS = {"name": "指标", "unit": "单位", "value": "数值", "period": "期次", "basis": "口径", "source": "来源"}
MAP_ANNUAL = {
    "year": "年份",
    "liquid": "石油液体(百万桶)",
    "gas": "天然气(十亿立方英尺)",
    "total": "合计(百万桶油当量)",
    "yoy": "同比(%)",
    "reserve": "净证实储量(百万桶油当量)",
    "replace": "储量替代率(%)",
}
MAP_PERIOD = {
    "period": "期次",
    "liquid": "石油液体(百万桶)",
    "gas": "天然气(十亿立方英尺)",
    "total": "合计(百万桶油当量)",
    "chinaLiquid": "中国液体",
    "china": "中国合计",
    "osLiquid": "海外液体",
    "osTotal": "海外合计",
    "oilprice": "实现油价(美元/桶)",
    "yoy": "同比(%)",
}
MAP_TODO = {"no": "序号", "item": "事项", "layer": "影响层", "prio": "优先级"}
MAP_FIELDS = {
    "no": "序号",
    "name": "项目名称",
    "block": "区块",
    "play": "区带/油田群",
    "kind": "资产类型",
    "role": "角色",
    "status": "状态",
    "contract": "合同类型",
    "operator": "作业者",
    "stake": "权益比例",
    "year": "投产年",
    "cap": "公开披露产能",
    "tech": "技术标签",
    "source": "披露",
    "note": "备注",
}
MAP_FIELD_LEGEND = {"field": "字段", "value": "取值", "meaning": "含义"}
MAP_EVIDENCE = {"no": "序号", "name": "项目", "field": "字段", "old": "原值",
                "new": "补录 / 更正值", "basis": "依据", "kind": "性质"}
MAP_BRIDGE = {
    "period": "期次",
    "begin": "期初产量",
    "decline": "自然递减",
    "measure": "措施增产",
    "newproj": "新项目投产",
    "entitle": "权益/合同变更",
    "end": "期末产量",
    "delta": "实际变动",
    "status": "状态",
}
MAP_ASSUME = {"param": "参数", "value": "取值", "note": "说明"}
MAP_PROJECTS = {"no": "序号", "name": "项目", "block": "区块", "kind": "类型", "quarter": "投产季度", "note": "备注"}
MAP_PROJECTS_NEXT = {"name": "项目", "block": "区块", "kind": "类型", "status": "状态", "note": "备注"}
MAP_BRAZIL = {
    "month": "月份",
    "buz": "BÚZIOS(千桶/日)",
    "eco": "BÚZIOS_ECO(千桶/日)",
    "total": "油田合计(千桶/日)",
    "gas": "天然气(百万m³/日)",
    "entContract": "合同权益法权益(千桶/日)",
    "entUnit": "一体化权益法权益(千桶/日)",
}
# ANP 分设施月度表（04_巴西反推.xlsx）：「待补 / 未投产」为非数值，num() 会转 None，
# 前端堆叠时按 0 处理，但保留原文本供表格显示。
MAP_MERO_FAC = {
    "month": "月份", "total": "油田合计(千桶/日)",
    "m1": "Mero 1", "m2": "Mero 2", "m3": "Mero 3", "m4": "Mero 4",
    "early": "早期试采", "gas": "天然气(千m³/日)", "wells": "生产井数",
    "source": "来源", "note": "备注", "equity": "权益(千桶/日)",
}
MAP_BUZ_FAC = {
    "month": "月份", "total": "油田合计(千桶/日)",
    **{f"b{i}": f"Búzios {i}" for i in range(1, 9)},
    "gas": "天然气(千m³/日)", "wells": "生产井数",
    "source": "来源", "note": "备注", "equity": "权益(千桶/日)",
}
MAP_GUY_MONTH = {"month": "月份", "total": "总产量(千桶/日)", "liza1": "Liza 1", "liza2": "Liza 2",
                 "payara": "Payara", "ytail": "Yellowtail", "source": "来源"}
MAP_GUY_ENT = {"month": "月份", "total": "总产量(千桶/日)", "wi": "WI 25%(千桶/日)",
               "entFull": "实得@85.5%(千桶/日)", "entNow": "实得@60.2%(千桶/日)"}
MAP_GUY_PERIOD = {"period": "期间", "days": "天数", "mmbbl": "总产量(百万桶)",
                  "daily": "日均(千桶/日)", "note": "说明"}
MAP_GUY_PARAM = {"param": "参数", "value": "取值", "note": "来源与说明"}
MAP_ENT_SHADOW = {"period": "期次", "basis": "口径", "begin": "期初实得(百万桶)",
                  "vol": "毛产量增长效应", "rate": "合同变更效应", "end": "期末实得(百万桶)",
                  "yoy": "实得同比(%)", "main": "主桥该项(官方WI)", "note": "说明"}
MAP_ENT_MONTH = {"month": "月份", "gross": "毛产量(千桶/日)", "wi": "WI 25%(千桶/日)",
                 "rate": "适用分成率", "act": "实得(千桶/日)", "cf": "反事实@85.5%(千桶/日)",
                 "eff": "合同变更效应(千桶/日)", "cumAct": "实得累计(百万桶)",
                 "cumCf": "反事实累计(百万桶)", "source": "来源"}
MAP_ENT_BUZ = {"month": "月份", "f25": "2025 油田合计(千桶/日)", "f26": "2026 油田合计(千桶/日)",
               "e25": "2025 权益(千桶/日)", "e26": "2026 权益(千桶/日)",
               "delta": "权益增量(千桶/日)", "note": "增减归属"}
MAP_ENT_SCEN = {"tag": "情景", "ent": "2026 9M 实得(百万桶)",
                "eff": "合同变更效应(百万桶)", "yoy": "实得同比(%)", "note": "说明"}
MAP_ENT_PARAM = {"param": "参数", "value": "取值", "note": "来源与说明"}
DAYS = {1: 31, 2: 28, 3: 31, 4: 30, 5: 31, 6: 30, 7: 31, 8: 31, 9: 30, 10: 31, 11: 30, 12: 31}

BLOCK_ORDER = ["渤海", "南海东部", "南海西部", "东海", "陆上", "海外"]
DAY_COUNT = {"H1": 181, "Q3": 92, "9M": 273, "Q4": 92}


def rows_to_dicts(rows, mapping):
    """按表头名取值。空行跳过；缺列取 None。"""
    clean = [r for r in rows if any(c not in (None, "") for c in r)]
    if not clean:
        return []
    header = [str(h).strip() if h is not None else "" for h in clean[0]]
    index = {h: i for i, h in enumerate(header) if h}
    out = []
    for r in clean[1:]:
        rec = {}
        for key, col in mapping.items():
            i = index.get(col)
            v = r[i] if (i is not None and i < len(r)) else None
            rec[key] = None if v == "" else v
        out.append(rec)
    return out


def sheet(path, name, mapping=None, log=True):
    sheets, source = read_workbook(path)
    if name not in sheets:
        raise SystemExit(f"缺少工作表：{path.name} / {name}")
    if log:
        print(f"  {path.name:<22} / {name:<12} 源={source:<9} 行数={len(sheets[name])}")
    rows = sheets[name]
    return rows_to_dicts(rows, mapping) if mapping else rows


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def pct(a, b):
    """a 相对 b 的变动百分比；任一缺失返回 None。"""
    x, y = num(a), num(b)
    if x is None or y is None or y == 0:
        return None
    return round((x / y - 1) * 100, 1)


def daily(boe, days):
    v = num(boe)
    return round(v * 1000 / days) if v is not None else None


def derive(periods, metrics):
    """派生指标：全部标注为「推算」，与官方口径分开呈现。"""
    p = {}
    for r in periods:
        if r.get("period"):
            p[str(r["period"]).strip()] = r
    m = {r["name"]: num(r["value"]) for r in metrics}

    h1 = p.get("2026H1", {})
    q3 = p.get("2026Q3", {})
    m9 = p.get("2026 9M", {})
    h1_25 = p.get("2025H1", {})
    q3_25 = p.get("2025Q3", {})
    m9_25 = p.get("2025 9M", {})

    h1d = daily(h1.get("total"), DAY_COUNT["H1"])
    q3d = daily(q3.get("total"), DAY_COUNT["Q3"])
    m9d = daily(m9.get("total"), DAY_COUNT["9M"])

    lo, hi = m.get("全年产量目标下限"), m.get("全年产量目标上限")
    q4 = {}
    if lo and hi and m9.get("total"):
        for tag, tgt in (("low", lo), ("mid", (lo + hi) / 2), ("high", hi)):
            need = round(tgt - num(m9["total"]), 1)
            q4[tag] = {"need": need, "daily": round(need * 1000 / DAY_COUNT["Q4"])}

    return {
        "h1Daily": h1d,
        "q3Daily": q3d,
        "m9Daily": m9d,
        "q3VsH1": round((q3d / h1d - 1) * 100, 1) if h1d and q3d else None,
        "q3Yoy": {
            "liquid": pct(q3.get("liquid"), q3_25.get("liquid")),
            "gas": pct(q3.get("gas"), q3_25.get("gas")),
            "total": pct(q3.get("total"), q3_25.get("total")),
            "china": pct(q3.get("china"), q3_25.get("china")),
            "osTotal": pct(q3.get("osTotal"), q3_25.get("osTotal")),
        },
        "m9Yoy": {
            "liquid": pct(m9.get("liquid"), m9_25.get("liquid")),
            "gas": pct(m9.get("gas"), m9_25.get("gas")),
            "total": pct(m9.get("total"), m9_25.get("total")),
            "china": pct(m9.get("china"), m9_25.get("china")),
            "osTotal": pct(m9.get("osTotal"), m9_25.get("osTotal")),
        },
        "h1Yoy": {
            "liquid": pct(h1.get("liquid"), h1_25.get("liquid")),
            "gas": pct(h1.get("gas"), h1_25.get("gas")),
            "total": pct(h1.get("total"), h1_25.get("total")),
        },
        "q4": q4,
        "liquidShareM9": round(num(m9["liquid"]) / num(m9["total"]) * 100, 1) if m9.get("liquid") else None,
    }


def overseas_bridge(mero_rows, buz_rows, guy_rows):
    """海外三块权益产量桥：2026Q1 → 2026Q3。

    为什么只做 Q1→Q3：Stabroek 月度表只从 2026-01 起，而巴西两块从 2025-10 起，
    三块共同覆盖的窗口就是 2026 年，取两个季度做桥最干净。

    口径统一走**权益法**：Búzios 7.34%、Mero 9.65%、Stabroek WI 25%。
    ⚠️ 三者性质并不等价：前两个是「一体化/单元化权益」，Stabroek 的 25% 是工作权益，
    按 PSC 分成后实得仅约 60.2%（即 WI 226.5 对应实得 136.4）。用 WI 是为了三块可比，
    但会高估 Stabroek 的经济实质，看板上必须写明，不能当成「实得产量」读。
    """
    Q1 = ("2026-01", "2026-02", "2026-03")
    Q3 = ("2026-07", "2026-08", "2026-09")

    def avg(rows, months, key):
        vals = [num(r.get(key)) for r in rows if str(r.get("month")) in months]
        vals = [v for v in vals if v is not None]
        return round(sum(vals) / len(vals), 1) if vals else None

    blocks, wf = [], []
    for name, rows, key, rate in (
        ("Búzios", buz_rows, "total", 0.0734),
        ("Mero", mero_rows, "total", 0.0965),
        ("Stabroek", guy_rows, "total", 0.25),
    ):
        a, b = avg(rows, Q1, key), avg(rows, Q3, key)
        if a is None or b is None:
            continue
        blocks.append({
            "name": name, "rate": f"{rate*100:.2f}".rstrip("0").rstrip(".") + "%",
            "grossQ1": a, "grossQ3": b,
            "entQ1": round(a * rate, 1), "entQ3": round(b * rate, 1),
            "delta": round((b - a) * rate, 1),
            "grossDelta": round(b - a, 1),
            "pct": round((b / a - 1) * 100, 1) if a else None,
        })
    if len(blocks) < 3:
        return None

    begin = round(sum(x["entQ1"] for x in blocks), 1)
    end = round(sum(x["entQ3"] for x in blocks), 1)
    return {
        "period": "2026Q1 → 2026Q3",
        "begin": begin, "end": end, "delta": round(end - begin, 1),
        "blocks": blocks,
        "waterfall": [begin] + [x["delta"] for x in blocks] + [end],
    }


def fill_total_fallback(rows, parts, sheet_name):
    """合计列兜底：累计值缺失时用各期相加。

    背景：用户明确要求 Mero 合计列保持**静态值、不套公式**，但 WPS 每次保存都可能
    把残留公式的缓存清掉，`data_only=True` 就会读到 None，整张图因筛选而空白。
    这里在读取层补一次，保证即使 xlsx 被改坏，看板也不会静默丢数据（会打印告警）。
    """
    fixed = 0
    for r in rows:
        if num(r.get("total")) is None:
            vals = [num(r.get(k)) for k in parts]
            vals = [v for v in vals if v is not None]
            if vals:
                r["total"] = round(sum(vals), 1)
                r["totalDerived"] = True
                fixed += 1
    if fixed:
        print(f"  ⚠ {sheet_name} 合计列有 {fixed} 行无值（公式缓存丢失），已按各期相加兜底")
    return rows


def brazil_summary(rows):
    """月度油田产量 → 权益产量汇总。累计按自然日折算。"""
    if not rows:
        return None
    def rate(r, k):
        return num(r.get(k))
    def cum(prefix):
        t = 0.0
        for r in rows:
            m = str(r.get("month") or "")
            if not m.startswith(prefix):
                continue
            mi = int(m.split("-")[1])
            v = rate(r, "entUnit")
            if v is not None:
                t += v * DAYS[mi] / 1000
        return round(t, 2)

    cur = {str(r["month"])[5:]: r for r in rows if str(r.get("month", "")).startswith("2026-")}
    prv = {str(r["month"])[5:]: r for r in rows if str(r.get("month", "")).startswith("2025-")}
    overlap = sorted(set(cur) & set(prv))
    yoy = None
    if overlap:
        a = sum(num(cur[m]["total"]) for m in overlap) / len(overlap)
        b = sum(num(prv[m]["total"]) for m in overlap) / len(overlap)
        yoy = round((a / b - 1) * 100, 1)
    last = rows[-1]
    return {
        "rows": rows,
        "last": last,
        "months": len(rows),
        "cum2026": cum("2026-"),
        "cumAll": cum(""),
        "yoy": yoy,
        "overlap": overlap,
        "first": str(rows[0]["month"]),
    }


def guyana_summary(monthly, ent, periods, params):
    """Stabroek：毛产量与两种权益口径合并成一张月表。"""
    if not monthly:
        return None
    e = {str(r["month"]): r for r in ent}
    rows = []
    for m in monthly:
        key = str(m["month"])
        g = num(m["total"])
        rows.append({
            "month": key, "total": g,
            "liza1": m.get("liza1"), "liza2": m.get("liza2"),
            "payara": m.get("payara"), "ytail": m.get("ytail"),
            "wi": num((e.get(key) or {}).get("wi")),
            "entFull": num((e.get(key) or {}).get("entFull")),
            "entNow": num((e.get(key) or {}).get("entNow")),
            "rate": 0.602 if key >= "2026-01" else 0.855,
        })
        rows[-1]["entApplied"] = round(rows[-1]["wi"] * rows[-1]["rate"], 1) if rows[-1]["wi"] else None

    per = {str(r["period"]): r for r in periods}
    def val(name, field="mmbbl"):
        return num((per.get(name) or {}).get(field))

    g26 = val("2026 前三季度")
    g25 = val("2025 前三季度")
    wi26, now26, full26 = g26 * 0.25, g26 * 0.25 * 0.602, g26 * 0.25 * 0.855
    full25 = g25 * 0.25 * 0.855
    return {
        "rows": rows,
        "periods": periods,
        "params": params,
        "last": rows[-1],
        "gross26": round(g26, 1),
        "wi26": round(wi26, 1),
        "entNow26": round(now26, 1),
        "entFull26": round(full26, 1),
        "yoyGross": round((g26 / g25 - 1) * 100, 1) if g25 else None,
        "yoyEnt": round((now26 / full25 - 1) * 100, 1) if full25 else None,
        "gross25": round(g25, 1),
        "entFull25": round(full25, 1),
    }


# ============================================================
# Stabroek FPSO 船队面板
# ------------------------------------------------------------
# 不新增数据源：8 艘船的首油月份、设计产能、状态、船名全部来自 01 台账的「海外开发」sheet，
# 合作方比例来自 05 圭亚那工作簿的「参数与来源」。这里只做展示层映射。
# ============================================================
# 只认紧跟「投产 / 首油」的年月：Hammerhead 备注里的「2025-10 作出 FID」是决策日，
# 不是首油日，早先按任意 yyyy-mm 抓会把它错写成「计划首油 2025-10」。
_FLEET_YM = re.compile(r"(20\d\d-\d\d)\s*(?:提前\s*)?(?:投产|首油)")
_FLEET_FPSO = re.compile(r"([A-Za-z][A-Za-z0-9\- ]+?)\s*FPSO")
_FLEET_STATUS = {
    "已投产": "producing",
    "海上调试": "developing",
    "安装调试": "developing",
    "在建": "developing",
    "建造": "developing",
    "FID已批准": "proposed",
}
# 2026-12-01 用户要求卡片底部不再显示描述：脚注字段整体移除，卡片到「合作方」
# 一行结束。各期进度与在建状态改由「详情」列（产能 · 首油）与卡尾 note 承载。


def _partner_pct(raw, kw):
    m = re.search(re.escape(kw) + r"\s*(\d+(?:\.\d+)?)\s*%", raw)
    return f"{m.group(1)}%" if m else "—"


def fleet_cards(overseas_dev, params):
    """从台账 Stabroek 8 行 + 参数表生成 FPSO 卡片；按首油时间排期次。"""
    raw = next((str(r.get("value") or "") for r in params
                if "工作权益" in str(r.get("param") or "")), "")
    partners = [
        {"name": "ExxonMobil", "pct": _partner_pct(raw, "ExxonMobil")},
        {"name": "Hess", "pct": _partner_pct(raw, "Hess")},
        {"name": "中海油", "pct": _partner_pct(raw, "CNOOC")},
    ]

    def order(r):
        y = str(r.get("year") or "")
        m = re.match(r"(20\d\d)", y)
        q = int(y.split("Q")[1]) if "Q" in y else 0
        return (int(m.group(1)) if m else 9999, q)

    rows = sorted((r for r in overseas_dev
                   if str(r.get("name") or "").startswith("Stabroek ·")), key=order)
    cards = []
    for i, r in enumerate(rows, start=1):
        name = str(r.get("name"))
        tech = str(r.get("tech") or "")
        note = str(r.get("note") or "")
        st = _FLEET_STATUS.get(str(r.get("status") or ""), "developing")
        m = _FLEET_FPSO.search(tech)
        fpsO = m.group(1).strip() if m else name.split("·")[-1].strip().removesuffix(" 项目")
        ym = _FLEET_YM.search(note)
        first = ym.group(1) if ym else str(r.get("year") or "—")
        cards.append({
            "phase": f"第 {i} 期 · STABROEK",
            "name": fpsO,
            "status": st,
            "statusLabel": {"producing": "在产", "developing": "开发中", "proposed": "规划中"}[st],
            "detail": f"{txt_cap(r.get('cap'))} · " +
                      ("首油 " if st == "producing" else "计划首油 ") + first,
            "partners": partners,
        })
    return cards


def buzios_fleet_cards(overseas_dev):
    """从台账「海外开发」的 Búzios 1–11 生成 FPSO 卡片，按投产生效时间排期次。

    与 Stabroek  card 共用同一套样式契约（phase/name/status/detail/partners），
    但合作方口径按合同分两段——这是 Búzios 特有的：1–4 属 C_Onerosa_2010
    （巴西国油 100%，中海油只有单元化分配），5–11 才是 Petrobras/CNOOC/CNODC 的
    一体化联合体。把 11 期统一标成同一个联合体等于把前四期记成中海油项目。
    """
    LEGACY = {"巴西Búzios1", "巴西Búzios2", "巴西Búzios3", "巴西Búzios4"}
    # 标签只放「主体 + 比例」，合同归属（C_Onerosa_2010 / 单元分配 / 作业者）下沉到脚注，
    # 否则三枚 chip 在 4 列网格里换行、把卡片高度撑乱。
    partners_legacy = [
        {"name": "Petrobras", "pct": "100%"},
        {"name": "中海油", "pct": "7.34%"},
    ]
    partners_unit = [
        {"name": "Petrobras", "pct": "88.99%"},
        {"name": "中海油", "pct": "7.34%"},
        {"name": "CNODC", "pct": "3.67%"},
    ]
    # 2026-12-01 用户要求卡片底部不再显示描述：脚注字段移除，卡片到「合作方」一行结束。
    # ⚠️ 删脚注后，1–4 期「非该合同参与方」的限定只存在于卡尾 note 里，改 note 时勿删该句。

    def order(r):
        m = re.search(r"Búzios\s*(\d+)", str(r.get("name") or ""))
        return int(m.group(1)) if m else 99

    # 台账里 Búzios 船名是「FPSO P-74」前置写法，与 Stabroek 的「Liza Destiny FPSO」
    # 后置写法相反；首油也写成完整日期（2023-05-31）。故此处单独解析，不改共用正则。
    ship_re = re.compile(r"FPSO\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9\- ]*)")
    date_re = re.compile(r"(20\d\d-\d\d(?:-\d\d)?)\s*(?:提前\s*)?(?:投产|首油)")

    rows = sorted((r for r in overseas_dev
                   if "Búzios" in str(r.get("name") or "")), key=order)
    cards = []
    for r in rows:
        name = str(r.get("name"))
        m = re.search(r"Búzios\s*(\d+)", name)
        phase_no = int(m.group(1)) if m else 0
        tech = str(r.get("tech") or "")
        note = str(r.get("note") or "")
        st = _FLEET_STATUS.get(str(r.get("status") or ""), "developing")
        fm = ship_re.search(tech)
        ship = fm.group(1).strip() if fm else "FPSO 待定"
        ym = date_re.search(note)
        # 卡片统一显示到月，与 Stabroek 一致；完整日期留在台账备注里。
        first = ym.group(1)[:7] if ym else str(r.get("year") or "—")
        cards.append({
            "phase": f"Búzios {phase_no} 期 · Santos Basin",
            "name": ship,
            "status": st,
            "statusLabel": {"producing": "在产", "developing": "开发中", "proposed": "规划中"}[st],
            "detail": f"{txt_cap(r.get('cap'))} · " +
                      ("首油 " if st == "producing" else "计划首油 ") + first,
            "partners": partners_legacy if name in LEGACY else partners_unit,
        })
    return cards


def mero_fleet_cards(overseas_dev):
    """从台账「海外开发」的 Mero 1–4 生成 FPSO 卡片。

    与 Stabroek / Búzios 共用 phase/name/status/detail/partners 契约。
    权益口径要单独说明：台账「权益比例」列记 10%（Libra PSC 招标权益），
    但 Mero 是单元化油田，实际油气权益 9.65%——chip 用 9.65%，差异留给卡尾 cap。
    """
    # 六方联合体，4 列网格一行放不下 6 枚 chip，故卡片带 wrap 标记走两行。
    partners_unit = [
        {"name": "Petrobras", "pct": "38.6%"},
        {"name": "Shell", "pct": "19.3%"},
        {"name": "TotalEnergies", "pct": "19.3%"},
        {"name": "CNPC", "pct": "9.65%"},
        {"name": "中海油", "pct": "9.65%"},
        {"name": "PPSA", "pct": "3.5%"},
    ]

    def order(r):
        m = re.search(r"Mero\s*([一二三四五六\d]+)", str(r.get("name") or ""))
        if not m:
            return 99
        tok = m.group(1)
        return {"一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6}.get(tok, int(tok) if tok.isdigit() else 99)

    ship_re = re.compile(r"FPSO\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9\- ]*)")
    date_re = re.compile(r"(20\d\d-\d\d(?:-\d\d)?)\s*(?:首油|投产)")

    rows = sorted((r for r in overseas_dev
                   if "Mero" in str(r.get("name") or "")), key=order)
    cards = []
    for r in rows:
        name = str(r.get("name"))
        no = order(r)
        tech = str(r.get("tech") or "")
        note = str(r.get("note") or "")
        st = _FLEET_STATUS.get(str(r.get("status") or ""), "developing")
        fm = ship_re.search(tech)
        ship = fm.group(1).strip() if fm else "FPSO 待定"
        ym = date_re.search(note)
        first = ym.group(1)[:7] if ym else str(r.get("year") or "—")
        cards.append({
            "phase": f"Mero {no} 期 · Santos Basin",
            "name": ship,
            "status": st,
            "statusLabel": {"producing": "在产", "developing": "开发中", "proposed": "规划中"}[st],
            "detail": f"{txt_cap(r.get('cap'))} · " +
                      ("首油 " if st == "producing" else "计划首油 ") + first,
            "partners": partners_unit,
            "wrap": True,   # 六方 chip 一行放不下 → 合作方区允许换行
        })
    return cards


def txt_cap(v):
    """产能字段：None / 待补 → —，其余原样。"""
    return "—" if v in (None, "", "待补") else str(v)


def entitle_summary(shadow, monthly, buzios, scenarios, params):
    """影子桥 → 瀑布图所需的四个台阶值 + 统计条。

    口径：只取 9M 行做主展示；月度台阶用「实得 / 反事实」两条线。
    """
    if not shadow:
        return None
    r9 = next((r for r in shadow if "9M" in str(r.get("period"))), None)
    if not r9:
        return None
    beg, vol, rate, end = (num(r9.get(k)) for k in ("begin", "vol", "rate", "end"))
    return {
        "shadow": shadow,
        "monthly": monthly,
        "buzios": buzios,
        "scenarios": scenarios,
        "params": params,
        "waterfall": [beg, vol, rate, end],
        "stats": {"mainItem": num(r9.get("main")), "volEffect": vol, "rateEffect": rate,
                  "yoyEnt": num(r9.get("yoy")), "beg": beg, "end": end},
    }


def ledger_stats(fields):
    """台账汇总：按区块 × 状态分桶。状态归并为三档，便于画图。"""
    def bucket(s):
        s = str(s or "")
        # 全量清单保留官方状态原文；「已投产」是历年投产并在产，不能算进「2026 投产」桶。
        if s in ("在产", "已投产"):
            return "producing"
        if s in ("2026 投产", "在建", "安装", "安装调试", "调试", "建造",
                 "海上调试", "FID已批准"):
            return "onstream"
        return "reserve"

    by_block = {}
    # 2026-11-17 起看板把「国内开发 + 海外开发」合并到同一张卡片：一张统计条、一张按区块的
    # 柱状图（渤海 / 南海东部 / 南海西部 / 陆上 / 海外），表内仍是国内、海外两张独立的表。
    # 故本函数按「两个开发层清单相加」的口径统计，调用处传 fields + overseas_dev。
    stats = {"total": len(fields), "producing": 0, "onstream": 0, "reserve": 0,
             "selfOp": 0, "increment": 0, "tap": 0, "capKnown": 0,
             "discovered": 0}
    for r in fields:
        cap = r.get("cap")
        if cap not in (None, "", "—", "待补"):
            stats["capKnown"] += 1
        b = str(r.get("block") or "未分类").strip()
        rec = by_block.setdefault(b, {"block": b, "producing": 0, "onstream": 0, "reserve": 0, "total": 0})
        k = bucket(r.get("status"))
        rec[k] += 1
        rec["total"] += 1
        stats[k] += 1
        if r.get("contract") == "自营":
            stats["selfOp"] += 1
        if r.get("role") == "增量":
            stats["increment"] += 1
        if r.get("role") == "存量挖潜":
            stats["tap"] += 1
        if str(r.get("status") or "") in ("新发现", "评价中", "勘探"):
            stats["discovered"] += 1

    order = {b: i for i, b in enumerate(BLOCK_ORDER)}
    rows = sorted(by_block.values(), key=lambda x: (order.get(x["block"], 99), -x["total"]))
    return rows, stats


# ============================================================
# 「重点关注」标签
# ------------------------------------------------------------
# 不写进 xlsx、不新增第 16 列：标签完全由现有 15 列派生，这样用户手改台账时
# 标签跟着数据自动变，不需要维护两套事实。一个项目只拿一个标签（互斥），
# 按 WATCH_ORDER 的优先级取第一条命中——优先级＝「不知道先看哪行时该先看它」。
#
#   ops  外方作业   作业权在合作方手里，产量节奏不由公司决定 → 权益与实得要单独盯
#   base 产量底盘   2020 年前投产的国内存量主力，决定「分母」，不增长但决定同比
#   gas  天然气     与油价不同步、2026Q3 单独下滑 9%，不能并进原油口径看
#   gy / bz / me    海外三主线（Stabroek / Búzios / Mero）—— 占海外权益产能九成以上
#   ramp 爬坡增量   2023 年起投产且权益产能 ≥ 1 万桶/日，是同比增量的直接来源
#
# 海外三主线拆成三类而不是合成一类：26 项里 23 项属主线，合成一类等于 88% 的行同色、
# 徽标重复 23 次，等于没标。拆开后 8 / 11 / 4 有区分度，而且「国家 · 区带」那一列
# 对巴西的 Búzios 与 Mero 都只写「巴西 Santos Basin」，本来就分不出来。
# ============================================================
WATCH_ORDER = ["ops", "base", "gas", "gy", "bz", "me", "ramp"]

WATCH_LABEL = {
    "ops": "外方作业",
    "base": "产量底盘",
    "gas": "天然气",
    "gy": "Stabroek 主线",
    "bz": "Búzios 主线",
    "me": "Mero 主线",
    "ramp": "爬坡增量",
}

# 海外主线判据：主线名只出现在项目名里（Búzios / Mero 的区带都写「巴西 Santos Basin」），
# 故把项目名与区带拼起来匹配。顺序即优先级，三条互不重叠。
_MAINLINES = (("Stabroek", "gy"), ("Búzios", "bz"), ("Mero", "me"))

# 爬坡增量的门槛：权益产能 ≥ 1 万桶/日。低于这个量级对国内口径影响不到 1%。
_RAMP_MIN = 1.0

_CAP_NUM = re.compile(r"^\s*([\d.]+)\s*万桶/日")


def _cap_wan(r):
    m = _CAP_NUM.match(str(r.get("cap") or ""))
    return float(m.group(1)) if m else None


def watch_tag(r, overseas=False):
    """返回 ops / base / gas / main / ramp / ""（不标注）。"""
    op = str(r.get("operator") or "").strip()
    tech = str(r.get("tech") or "")
    play = str(r.get("play") or "")
    try:
        year = int(r.get("year"))
    except (TypeError, ValueError):
        year = None
    stake = r.get("stake")
    stake = float(stake) if isinstance(stake, (int, float)) else 1.0

    if not overseas:
        # 国内：作业者不是中国海油（含「中国海油蓬勃作业公司」这种仍由中海油作业的不算）
        if op and op not in ("中国海油", "—", "待补") and "中国海油" not in op:
            return "ops"
        if year and year <= 2020:
            return "base"
        if "气" in tech or "凝析" in tech:
            return "gas"
    else:
        # 海外：先归主线。海外作业者全部是 Petrobras / ExxonMobil 等，按 ops 判会全表标橙，
        # 没有区分度；主线才是有信息量的切法。
        blob = str(r.get("name") or "") + " " + play
        for kw, key in _MAINLINES:
            if kw in blob:
                return key
        if op and "中国海油" not in op and op not in ("—", "待补", ""):
            return "ops"

    cap = _cap_wan(r)
    if year and year >= 2023 and cap is not None and cap * stake >= _RAMP_MIN:
        return "ramp"
    return ""


def attach_watch(fields, overseas_dev):
    """给两张开发表逐行挂 watch 标签，并返回图例（含计数，0 计数前端自动置灰）。"""
    for r in fields:
        r["watch"] = watch_tag(r, overseas=False)
    for r in overseas_dev:
        r["watch"] = watch_tag(r, overseas=True)
    counts = {k: 0 for k in WATCH_ORDER}
    for r in list(fields) + list(overseas_dev):
        if r.get("watch") in counts:
            counts[r["watch"]] += 1
    return [{"key": k, "label": WATCH_LABEL[k], "count": counts[k]} for k in WATCH_ORDER]


def main():
    print("读取数据源：")
    metrics = sheet(paths.XLSX_OVERVIEW, "_指标现值", MAP_METRICS)
    annual = sheet(paths.XLSX_OVERVIEW, "年度产量", MAP_ANNUAL)
    periods = sheet(paths.XLSX_OVERVIEW, "分期产量", MAP_PERIOD)
    todo = sheet(paths.XLSX_OVERVIEW, "待补事项", MAP_TODO)
    fields = sheet(paths.XLSX_FIELDS, "项目台账", MAP_FIELDS)
    gas_fields = sheet(paths.XLSX_FIELDS, "国内气田", MAP_FIELDS)
    exploration = sheet(paths.XLSX_FIELDS, "勘探储备", MAP_FIELDS)
    overseas_dev = sheet(paths.XLSX_FIELDS, "海外开发", MAP_FIELDS)
    overseas_exp = sheet(paths.XLSX_FIELDS, "海外勘探", MAP_FIELDS)
    legend = sheet(paths.XLSX_FIELDS, "字段说明", MAP_FIELD_LEGEND)
    evidence = sheet(paths.XLSX_FIELDS, "补录依据", MAP_EVIDENCE)
    bridge = sheet(paths.XLSX_BRIDGE, "分期货量桥", MAP_BRIDGE)
    assume = sheet(paths.XLSX_BRIDGE, "测算假设", MAP_ASSUME)
    projects = sheet(paths.XLSX_PROJECTS, "2026年投产", MAP_PROJECTS)
    projects_next = sheet(paths.XLSX_PROJECTS, "2027年及以后", MAP_PROJECTS_NEXT)
    brazil_rows = sheet(paths.XLSX_BRAZIL, "月度产量", MAP_BRAZIL) if paths.XLSX_BRAZIL.exists() else []
    if paths.XLSX_BRAZIL.exists():
        mero_fac = sheet(paths.XLSX_BRAZIL, "Mero分设施", MAP_MERO_FAC)
        buz_fac = sheet(paths.XLSX_BRAZIL, "Búzios分设施", MAP_BUZ_FAC)
        mero_fac = fill_total_fallback(mero_fac, ["m1", "m2", "m3", "m4", "early"], "Mero分设施")
        buz_fac = fill_total_fallback(buz_fac, [f"b{i}" for i in range(1, 9)], "Búzios分设施")
    else:
        mero_fac = buz_fac = []
    if paths.XLSX_GUYANA.exists():
        guy_month = sheet(paths.XLSX_GUYANA, "月度产量", MAP_GUY_MONTH)
        guy_ent = sheet(paths.XLSX_GUYANA, "权益反推", MAP_GUY_ENT)
        guy_period = sheet(paths.XLSX_GUYANA, "期间汇总", MAP_GUY_PERIOD)
        guy_param = sheet(paths.XLSX_GUYANA, "参数与来源", MAP_GUY_PARAM)
    else:
        guy_month = guy_ent = guy_period = guy_param = []
    if paths.XLSX_ENTITLE.exists():
        ent_shadow = sheet(paths.XLSX_ENTITLE, "影子桥", MAP_ENT_SHADOW)
        ent_month = sheet(paths.XLSX_ENTITLE, "月度效应", MAP_ENT_MONTH)
        ent_buz = sheet(paths.XLSX_ENTITLE, "Búzios同月对照", MAP_ENT_BUZ)
        ent_scen = sheet(paths.XLSX_ENTITLE, "情景区间", MAP_ENT_SCEN)
        ent_param = sheet(paths.XLSX_ENTITLE, "参数与来源", MAP_ENT_PARAM)
    else:
        ent_shadow = ent_month = ent_buz = ent_scen = ent_param = []

    domestic_all = fields + gas_fields   # 国内开发全口径＝油田 51 + 气田 13 = 64
    by_block, stats = ledger_stats(domestic_all + overseas_dev)
    # 打标签只往行里加一个 watch 键，不读不写任何原始列，故与 ledger_stats 先后无关；
    # 放在这里是为了让 stats 先定型、标签只做展示层的补充。
    watch_legend = attach_watch(fields, overseas_dev)
    entitle = entitle_summary(ent_shadow, ent_month, ent_buz, ent_scen, ent_param)

    payload = {
        "meta": {
            "title": "中国海油 · 原油产量与油田资产追踪",
            "asOf": "2026Q3（前三季度累计）",
            "built": datetime.now().strftime("%Y-%m-%d %H:%M"),
            "derived": derive(periods, metrics),
        },
        "metrics": metrics,
        "annual": annual,
        "periods": periods,
        "todo": todo,
        "fields": fields,
        "gasFields": gas_fields,
        "exploration": exploration,
        "overseasDev": overseas_dev,
        "overseasExp": overseas_exp,
        "fieldLegend": legend,
        "evidence": evidence,
        "ledger": {"byBlock": by_block, "stats": stats},
        "watchLegend": watch_legend,
        "bridge": bridge,
        "assume": assume,
        "projects": projects,
        "projectsNext": projects_next,
        "brazilSource": {"file": paths.XLSX_BRAZIL.name, "sheet": "月度产量", "rows": len(brazil_rows)},
        "meroMonthly": mero_fac,
        "overseasBridge": overseas_bridge(mero_fac, buz_fac, guy_month),
        "buziosFacility": buz_fac,
        "guyana": guyana_summary(guy_month, guy_ent, guy_period, guy_param),
        "guyanaFleet": fleet_cards(overseas_dev, guy_param),
        "buziosFleet": buzios_fleet_cards(overseas_dev),
        "meroFleet": mero_fleet_cards(overseas_dev),
        "entitle": entitle,
    }

    blob = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")

    html = paths.TEMPLATE.read_text(encoding="utf-8")
    if paths.MARK_START not in html or paths.MARK_END not in html:
        raise SystemExit(f"模板缺少标记块：{paths.TEMPLATE}")
    head, rest = html.split(paths.MARK_START, 1)
    _, tail = rest.split(paths.MARK_END, 1)
    out = f"{head}{paths.MARK_START}\nwindow.CNOOC = {blob};\n{paths.MARK_END}{tail}"

    paths.OUTPUT.mkdir(parents=True, exist_ok=True)
    paths.HTML.write_text(out, encoding="utf-8")

    d = payload["meta"]["derived"]
    print("\n生成完成：")
    print(f"  {paths.HTML.relative_to(paths.ROOT)}  {paths.HTML.stat().st_size:,} bytes")
    print(f"  数据块 {len(blob):,} 字符 · 台账 {len(fields)} 条 · 桥 {len(bridge)} 期 · 待补 {len(todo)} 项")
    print(f"  开发层：{len(fields)} 项（已投产 {stats['producing']} / 在建调试 {stats['onstream']} / 储备 {stats['reserve']}）")
    print(f"  国内勘探储备：{len(exploration)} 项（未投产，不进产量桥）")
    print(f"  海外开发：{len(overseas_dev)} 项（已投产 "
          f"{sum(1 for r in overseas_dev if str(r.get('status')) in ('在产', '已投产'))}）")
    print(f"  海外勘探：{len(overseas_exp)} 项（未投产，不进产量桥；"
          f"合计海外 {len(overseas_dev) + len(overseas_exp)} 项）")
    gy = payload["guyana"]
    if gy:
        print(f"  Stabroek：{len(gy['rows'])} 个月 · 最新毛产量 {gy['last']['total']} 千桶/日 · "
              f"WI {gy['last']['wi']} · 实得 {gy['last']['entNow']} · "
              f"2026 1–9 月实得 {gy['entNow26']} 百万桶（毛产量同比 {gy['yoyGross']}%，实得同比 {gy['yoyEnt']}%）")
    bf = payload["buziosFacility"]
    if bf:
        print(f"  巴西 Búzios 分设施：{len(bf)} 个月（{bf[0]['month']} 起）· "
              f"最新权益 {bf[-1].get('equity')} 千桶/日")
    if entitle:
        s = entitle["stats"]
        print(f"  权益/合同变更：主桥 {s['mainItem']:.1f}（官方 WI 口径）· "
              f"影子桥 9M 量效应 {s['volEffect']:+.1f} / 合同效应 {s['rateEffect']:+.1f} 百万桶 · "
              f"实得同比 {s['yoyEnt']:+.1f}%")
    print(f"  推算：H1 日均 {d['h1Daily']} · Q3 日均 {d['q3Daily']}（环比 {d['q3VsH1']}%）· 9M 日均 {d['m9Daily']}")
    print(f"  Q3 同比：液体 {d['q3Yoy']['liquid']}% · 天然气 {d['q3Yoy']['gas']}% · 合计 {d['q3Yoy']['total']}%")
    if d["q4"].get("mid"):
        print(f"  Q4 需求（指引中值）：{d['q4']['mid']['need']} 百万桶油当量 → 日均 {d['q4']['mid']['daily']}")


if __name__ == "__main__":
    main()
