# -*- coding: utf-8 -*-
"""读取本地工作簿和公告底稿，生成主看板的内嵌数据。"""
import os, re, json, math, datetime
import openpyxl

# ---------- 路径 ----------
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)   # 项目根 cosco-shipping/
SRC  = os.path.join(ROOT, "source-data")  # 所有 Excel 数据源集中存放
XLSX = os.path.join(SRC, "中远海控_行业供需与运价数据.xlsx")
# Drewry 三大周报（WCI / IACI / CST）与 Red Sea Diversion Tracker 已独立成表
DR_XLSX = os.path.join(SRC, "中远海控_Drewry周报数据.xlsx")
# 卡片2 需求端：全国港口吞吐量(月) / 海关出口总额(月) 的新数据源（2026-12 起）
PORT_XLSX = os.path.join(SRC, "中远海控_港口码头业务数据.xlsx")
# 临时开关：CST 尚未发布而 WCI 已发布时，允许 WCI 领先一周；默认严格校验。
ALLOW_WCI_AHEAD = os.environ.get("ALLOW_WCI_AHEAD") == "1"
os.makedirs(os.path.join(ROOT, "output"), exist_ok=True)

# ---------- 读 Excel ----------
wb = openpyxl.load_workbook(XLSX, read_only=True, data_only=True)

# ---------- 中远海控_货运量与航线结构数据.xlsx（季度货运量等，来自另一 xlsx） ----------
OPX = os.path.join(SRC, "中远海控_货运量与航线结构数据.xlsx")
opwb = openpyxl.load_workbook(OPX, data_only=True)
def op_sheet_rows(name):
    ws = opwb[name]
    return [list(r) for r in ws.iter_rows(values_only=True)]

# 季度货运明细(2021-)：A 季度 / B 单季货运量 / C 同比 / D 累计 /
# E 外贸单箱收入(USD/TEU) / F 内贸单箱收入(元/TEU) / G 单季归母净利 / H 简评 / I 航运 EBIT / J 单箱 EBIT
qv = op_sheet_rows("季度货运明细(2021-)")
_qv_rows = [r for r in qv[1:] if r[1] is not None]
qvol_dates = [str(r[0]) for r in _qv_rows]                       # "2021 Q1" ...
qdom       = [float(r[5]) for r in _qv_rows]                       # 内贸单箱收入(元/TEU)
qnp        = [float(r[6]) for r in _qv_rows]                       # 单季归母净利润(亿元RMB)

# ---------- Drewry 周度 tracker：卡片4 的 WCI / 分航线 / 停航率 / 分航线结构 ----------
# 数据源：中远海控_Drewry周报数据.xlsx（WCI / IACI / CST / RST 四表独立），此处按日期合并 WCI+CST
def _drewry_weekly():
    wb = openpyxl.load_workbook(DR_XLSX, data_only=True)

    def _rows(sheet, names):
        w = wb[sheet]
        hdr = {}
        for c in range(1, w.max_column + 1):
            v = w.cell(1, c).value
            if v:
                hdr[str(v).strip().lstrip("\u3000")] = c
        for k in names:
            if k not in hdr:
                raise KeyError("%s 表缺少列: %s" % (sheet, k))
        out = {}
        for r in range(2, w.max_row + 1):
            d = w.cell(r, 1).value
            if hasattr(d, "date"):
                d = d.date().isoformat()
            d = str(d)[:10]
            if not re.match(r"^20\d\d-\d\d-\d\d$", d):
                continue          # 跳过表下口径说明区
            out[d] = {k: w.cell(r, hdr[k]).value for k in names}
        return out

    wci = _rows("WCI", ["WCI综合(美元/FEU)", "上海-鹿特丹(美元/FEU)",
                        "上海-洛杉矶(美元/FEU)", "上海-热那亚(美元/FEU)",
                        "上海-纽约(美元/FEU)"])
    cst = _rows("CST", ["停航率(%)", "跨太平洋东行取消量(%)",
                        "亚洲-北欧/地中海占取消量(%)", "跨大西洋占取消量(%)"])

    keys = ["WCI综合(美元/FEU)", "上海-鹿特丹(美元/FEU)", "上海-洛杉矶(美元/FEU)",
            "上海-热那亚(美元/FEU)", "上海-纽约(美元/FEU)",
            "停航率(%)", "跨太平洋东行取消量(%)", "亚洲-北欧/地中海占取消量(%)",
            "跨大西洋占取消量(%)"]
    # CST 在新表中按百分数存储（6.0），下游图表的 vfmt 按小数比例 ×100，故在此归一
    ratio_keys = set(keys[5:])
    # 两表各用自己的发布日：WCI 周四、CST 周五，同一期差 1 天 → 按 ISO 周对齐
    def _wk(d):
        y, w, _ = datetime.date.fromisoformat(d).isocalendar()
        return (y, w)
    cst_wk = {}
    for d, rec in cst.items():
        cst_wk[_wk(d)] = rec
    only_w = sorted(set(_wk(d) for d in wci) - set(cst_wk))
    only_c = sorted(set(cst_wk) - set(_wk(d) for d in wci))
    if only_w or only_c:
        tolerant = (ALLOW_WCI_AHEAD and not only_c
                    and all(k > max(cst_wk) for k in only_w))
        if not tolerant:
            raise RuntimeError(
                "WCI 与 CST 的 ISO 周序列不一致（WCI %d 周 / CST %d 周）："
                % (len(wci), len(cst))
                + "仅 WCI 有 %s；仅 CST 有 %s" % (only_w[:5], only_c[:5]))
        print("⚠ WCI 领先 CST %d 周（%s）：CST 相关序列该周留空，待补齐后重渲染"
              % (len(only_w), only_w))
    dates, out = [], {k: [] for k in keys}
    for d in sorted(wci):
        a, b = wci[d], cst_wk.get(_wk(d), {})
        if (all(a.get(k) is None for k in keys[:5])
                and all(b.get(k) is None for k in keys[5:])):
            continue              # 占位行不进图表序列
        dates.append(d)
        for k in keys:
            v = a.get(k) if k in a else b.get(k)
            if isinstance(v, (int, float)):
                out[k].append(v / 100.0 if k in ratio_keys else float(v))
            else:
                out[k].append(None)
    return dates, out, max((d for d, row in cst.items() if row["停航率(%)"] is not None), default="—")

dr_dates, _dr, cst_date = _drewry_weekly()
dr_wci   = _dr["WCI综合(美元/FEU)"]
dr_blank = _dr["停航率(%)"]
def _dw_last(seq):
    return next((v for v in reversed(seq) if v is not None), None)

# ---------- Drewry RST：红海通航周度（卡6 两行由年度估算改为周度实测） ----------
# 口径：经苏伊士 / 经好望角 为「艘/周」，亚欧运力经苏伊士为 Drewry 直接披露的百分比。
# 原年度表（宏观核心数据(年度)）的「绕航比例 / 运力吸收率」只到 2025，2026 全空，已降级为背景说明。
def _rst_weekly():
    wb = openpyxl.load_workbook(DR_XLSX, data_only=True)
    if "RST" not in wb.sheetnames:
        raise KeyError("Drewry 周报表缺少 RST sheet：%s" % DR_XLSX)
    w = wb["RST"]
    hdr = {str(w.cell(1, c).value).strip(): c
           for c in range(1, w.max_column + 1) if w.cell(1, c).value}
    need = ["经苏伊士(艘/周)", "经好望角(艘/周)", "亚欧运力经苏伊士(%)"]
    for k in need:
        if k not in hdr:
            raise KeyError("RST 表缺少列: %s" % k)
    rows = []
    for r in range(2, w.max_row + 1):
        v = w.cell(r, 1).value
        if hasattr(v, "date"):
            v = v.date().isoformat()
        v = str(v)[:10]
        if not re.match(r"^20\d\d-\d\d-\d\d$", v):
            continue                      # 跳过表下口径说明区
        vals = []
        for k in need:
            x = w.cell(r, hdr[k]).value
            vals.append(float(x) if isinstance(x, (int, float)) else None)
        if vals[0] is None and vals[1] is None:
            continue
        rows.append((v, vals[0], vals[1], vals[2]))
    rows.sort(key=lambda x: x[0])
    return ([x[0] for x in rows], [x[1] for x in rows],
            [x[2] for x in rows], [x[3] for x in rows])

rst_d, rst_suez, rst_cape, rst_ae = _rst_weekly()

def sheet_rows(name):
    ws = wb[name]
    return [list(r) for r in ws.iter_rows(values_only=True)]

SSE_XLSX = os.path.join(SRC, "中远海控_SSE周报数据.xlsx")


# 周度摘要与季度运价均取综合指数表，避免分航线数据缺期影响截止日。
def latest_indices():
    book = openpyxl.load_workbook(SSE_XLSX, data_only=True, read_only=True)
    try:
        return max((str(d)[:10], float(scfi), float(ccfi))
                   for d, scfi, _, ccfi, *_ in book['SCFI&CCFI'].iter_rows(min_row=2, values_only=True)
                   if d and scfi and ccfi)
    finally:
        book.close()

index_date, scfi, ccfi = latest_indices()

# 2026-12 起：需求端整段（港口吞吐量 / 出口 / 各同比）改从
# 「中远海控_港口码头业务数据.xlsx」的「港口吞吐量&出口」sheet 读取；
# 原「中远海控_行业供需与运价数据.xlsx」的「需求端-港口吞吐量&出口」已移除。
def _demand_rows(wb):
    ws = wb["港口吞吐量&出口"]
    hdr = {str(ws.cell(1, c).value).strip(): c
           for c in range(1, ws.max_column + 1) if ws.cell(1, c).value}
    cols = ["年月", "全国港口集装箱吞吐量(万TEU)", "港口集装箱吞吐量同比(%)",
            "中国海关出口总额(亿美元)", "出口同比(%)", "对东盟出口同比(%)",
            "对欧盟出口同比(%)", "对美国出口同比(%)"]
    out = [["年月", "吞吐量", "吞吐量同比", "出口额", "出口同比", "对东盟同比",
            "对欧盟同比", "对美国同比"]]
    for r in range(2, ws.max_row + 1):
        d = ws.cell(r, hdr["年月"]).value
        if not d:
            continue
        out.append([str(d).strip()[:7]] +
                   [ws.cell(r, hdr[k]).value for k in cols[1:]])
    return out

port_book = openpyxl.load_workbook(PORT_XLSX, data_only=True)
de = _demand_rows(port_book)
su = sheet_rows("供给端-运力&闲置率")
def _qkey(s):
    m=re.search(r"(\d{4})\s*Q(\d)", str(s)); return (int(m.group(1)),int(m.group(2))) if m else (0,0)
su = [su[0]] + [r for r in su[1:] if _qkey(r[0]) <= _qkey(qvol_dates[-1])]
# --- 需求 ---
de_dates=[str(r[0]) for r in de[1:]]
def _or_none(v):
    if v is None or (isinstance(v, str) and v.strip()==""):
        return None
    return float(v)
thru=[_or_none(r[1]) for r in de[1:]]
thru_y=[_or_none(r[2]) for r in de[1:]]
# 官方月报优先于累计差分。避免基期调整造成虚假的单月跳变。
from port_industry import port_industry, mot_months
_mot = mot_months(port_book)
for _i, _month in enumerate(de_dates):
    if _month in _mot:
        thru[_i], thru_y[_i], _ = _mot[_month]
# 补齐缺失的吞吐量同比：用「上年同月绝对值」反算（仅填 None 格；用户已填的 2025 段不动）
_thru_map = {}
for _d, _t in zip(de_dates, thru):
    try:
        _k = (int(str(_d)[:4]), int(str(_d)[5:7]))
    except (ValueError, IndexError):
        continue
    if _t is not None:
        _thru_map[_k] = _t
def _fill_thru_yoy(d, t, y):
    if y is not None or t is None:
        return y
    try:
        k = (int(str(d)[:4]), int(str(d)[5:7]))
        base = _thru_map.get((k[0] - 1, k[1]))
    except (ValueError, IndexError):
        return y
    return round(t / base - 1, 6) if base else y
thru_y = [_fill_thru_yoy(d, t, y) for d, t, y in zip(de_dates, thru, thru_y)]
exp=[_or_none(r[3]) for r in de[1:]]
exp_y=[_or_none(r[4]) for r in de[1:]]
asean_y=[_or_none(r[5]) for r in de[1:]]
eu_y=[_or_none(r[6]) for r in de[1:]]
us_y=[_or_none(r[7]) for r in de[1:]]

# --- Alphaliner 周报：全球在运营运力（卡片4 第1行，周度快照） ---
# 数据源：source-data/中远海控_Alphaliner周报数据.xlsx 的 `全球` 表「全球运力(TEU)」列
# = PublicTop100 Global figures 的 active 口径（不是 fully cellular）。
# 快照间隔 4–28 天，属不定期 TOP100 快照；本页每周六取一次当日快照作为该周数据。
AL_XLSX = os.path.join(SRC, "中远海控_Alphaliner周报数据.xlsx")
_al_ws = openpyxl.load_workbook(AL_XLSX, read_only=True, data_only=True)["全球"]
_al = list(_al_ws.iter_rows(values_only=True))
_al_h = {str(v).strip(): i for i, v in enumerate(_al[0]) if v}
for _k in ("发布时间", "全球运力(TEU)"):
    if _k not in _al_h:
        raise KeyError("Alphaliner「全球」表缺列: " + _k)
al_dates, al_fleet_w = [], []
for _r in _al[1:]:
    _d = str(_r[_al_h["发布时间"]])[:10]
    if not re.match(r"^20\d\d-\d\d-\d\d$", _d):
        continue
    try:
        _v = float(str(_r[_al_h["全球运力(TEU)"]]).replace(",", ""))
    except (TypeError, ValueError):
        continue
    al_dates.append(_d)
    al_fleet_w.append(_v / 10000)

# --- 供给 ---
su_dates=[str(r[0]) for r in su[1:]]
fleet_y=[float(r[2]) for r in su[1:]]
order=[float(r[3]) for r in su[1:]]
idle_r=[float(r[5]) for r in su[1:]]
# --- 财务核心（独立交付文件：财报核心数据.xlsx）---
FIN_XLSX = os.path.join(SRC, "中远海控_财报核心数据.xlsx")
fws = openpyxl.load_workbook(FIN_XLSX, read_only=True, data_only=True)

# --- 宏观与政策环境（独立交付文件：中远海控_宏观与政策环境数据.xlsx）---
MACRO_XLSX = os.path.join(SRC, "中远海控_宏观与政策环境数据.xlsx")
mws = openpyxl.load_workbook(MACRO_XLSX, read_only=True, data_only=True)
def macro_sheet_dicts(name):
    ws = mws[name]; rows=list(ws.iter_rows(values_only=True))
    hdr=[str(c) for c in rows[0]]; out=[]
    for r in rows[1:]:
        if r[0] is None: continue
        out.append({hdr[i]: (r[i] if i < len(r) else None) for i in range(len(hdr))})
    return out
_mrows = macro_sheet_dicts("宏观核心数据(年度)")
def mcol(rows, key): return [float(d[key]) for d in rows]
MYEARS          = [str(int(d["年份"])) for d in _mrows]
m_charter       = mcol(_mrows, "Harpex租船费率指数")
m_ets           = mcol(_mrows, "EU_ETS碳价(€/t)")

def sheet_to_dicts(name):
    ws = fws[name]; rows=list(ws.iter_rows(values_only=True))
    hdr=[str(c) for c in rows[0]]; out=[]
    for r in rows[1:]:
        if r[0] is None: continue
        out.append({hdr[i]: (r[i] if i < len(r) else None) for i in range(len(hdr))})
    return out
fin_a = sheet_to_dicts("年度核心数据")
fin_q = sheet_to_dicts("季度核心数据")
def fnum(v):
    try: return float(v)
    except: return None
fin_years=[str(d["报告期"]).replace("年","") for d in fin_a]
fin_rev_a=[fnum(d["营业收入(亿元)"]) for d in fin_a]
fin_np_a=[fnum(d["归母净利润(亿元)"]) for d in fin_a]
fin_gm_a=[fnum(d["毛利率(%)"]) for d in fin_a]
fin_roe_a=[fnum(d["ROE摊薄(%)"]) for d in fin_a]
# 年度趋势只比较完整财年。中期方案单独保留。
_div_rows = sheet_to_dicts("分红数据")
fin_div = [d for d in _div_rows if str(d["报告期"]).endswith("年")]
div_interim = [{k:d[k] for k in list(d)[:8]} for d in _div_rows
               if str(d["报告期"]).endswith("H1")]
fin_q_lbl=[str(d["报告期"]) for d in fin_q]
fin_rev_q=[fnum(d["营业收入(亿元)"]) for d in fin_q]
fin_np_q=[fnum(d["归母净利润(亿元)"]) for d in fin_q]

# 核对年报分季度数据与货运表，避免调整前后的累计数混算。
_op_profit = {k.replace(" ", ""): v for k, v in zip(qvol_dates, qnp)}
for period, profit in zip(fin_q_lbl, fin_np_q):
    if period in _op_profit and not math.isclose(profit, _op_profit[period], abs_tol=1e-6):
        raise ValueError(f"{period} 两份工作簿的单季归母净利润不一致")
for year, annual in zip(fin_years, fin_a):
    quarters = [r for r in fin_q if str(r["报告期"]).startswith(year)]
    for metric in ["营业收入(亿元)", "归母净利润(亿元)", "扣非净利润(亿元)"]:
        if len(quarters) != 4 or not math.isclose(sum(r[metric] for r in quarters), annual[metric], abs_tol=1e-6):
            raise ValueError(f"{year} 年报与四季合计不符，检查{metric}")

annual_ops = {str(r[0]): r for r in op_sheet_rows("年度货运明细(2021-)")[1:] if r[1] is not None}

# 分红（2021-2025，A+H 全体股东）
div_years=[str(d["报告期"]).replace("年","") for d in fin_div]
div_ps=[fnum(d["期内每股分红(元)"]) for d in fin_div]
div_payout=[fnum(d["分红比例(%)"]) for d in fin_div]
div_amt=[fnum(d["期内现金分红总额(亿元,A+H)"]) for d in fin_div]
# 成本结构（集装箱航运业务，2021-2025，来源：财报核心数据.xlsx 成本结构表）
fin_cost = sheet_to_dicts("成本结构(集装箱航运业务)")
cost_years=[str(d["报告期"]).replace("年","") for d in fin_cost]
cost_total=[fnum(d["集装箱航运业务成本(亿元)"]) for d in fin_cost]
cost_equip=[fnum(d["设备及货物运输成本(亿元)"]) for d in fin_cost]
cost_voyage=[fnum(d["航程成本(含燃油,亿元)"]) for d in fin_cost]
cost_vessel=[fnum(d["船舶成本(含租船,亿元)"]) for d in fin_cost]
cost_other=[fnum(d["其他业务成本(亿元)"]) for d in fin_cost]
cost_perbox=[fnum(d["航运单箱成本估算（美元/TEU）"]) for d in fin_cost]
cost_vol = [fnum(d["货运量(万TEU)"]) for d in fin_cost]
for year, volume in zip(cost_years, cost_vol):
    if year in annual_ops and not math.isclose(volume, annual_ops[year][1], abs_tol=1e-6):
        raise ValueError(f"{year} 财报与货运表的航运货量不一致")
# 码头年度经营数据统一取年报复核表。行业月度数据仍来自港口码头业务工作簿。
fin_port = sheet_to_dicts("港口码头业务")
port_years=[str(d["报告期"]).replace("年","") for d in fin_port]
port_rev=[fnum(d["码头业务收入(亿元)"]) for d in fin_port]
port_cost=[fnum(d["码头业务成本(亿元)"]) for d in fin_port]
port_gm=[fnum(d["码头业务毛利率(%)"]) for d in fin_port]
port_gp=[fnum(d["码头业务毛利(亿元)"]) for d in fin_port]
port_thru=[fnum(d["码头总吞吐量(万TEU)"]) for d in fin_port]
# 码头营收占合并营收为派生指标：码头业务收入 ÷ 合并营业收入 × 100。
# 原财报核心数据 G 列是静态快照；改为随 port_rev / fin_rev_a 联动计算。
port_share=[(r / fy * 100) if r is not None and fy else None
            for r, fy in zip(port_rev, fin_rev_a)]

# 航线结构占比（集装箱航运业务，分航线箱量与收入，2021–2025 全年，来源：中远海控_货运量与航线结构数据.xlsx）
_rows = op_sheet_rows("年度分航线箱量与收入明细 (2021-)")
_qroute_rows = op_sheet_rows("季度分航线箱量与收入明细(2021-)")
ROUTE_FY = sorted(annual_ops)
ROUTE_SHORT = {"跨太平洋 (美线)": "美线", "亚欧 (欧地线)": "欧地线",
               "亚洲区域内 (近洋线)": "近洋线", "中国大陆 (内贸线)": "内贸线",
               "其它国际 (南北线等)": "其它国际"}
ROUTE_NAMES = ["美线", "欧地线", "近洋线", "内贸线", "其它国际"]
def validate_routes(totals, rows, domestic_col):
    for r in totals:
        period = r[0]
        lines = [line for line in rows[1:] if line[1] == period]
        if len(lines) != 5 or {line[0] for line in lines} != set(ROUTE_SHORT):
            raise ValueError(f"{period} 应包含五条不同的集团航线")
        domestic = next(line for line in lines if ROUTE_SHORT[line[0]] == "内贸线")
        # 万 TEU、亿元与亿美元统一换算到每 TEU。
        checks = [
            ("集团货量", r[1], sum(line[2] for line in lines)),
            ("内贸单箱收入", r[domestic_col], domestic[4] * 1e4 / domestic[2]),
            ("航运单箱 EBIT", r[9], r[8] * 1e4 / r[1]),
        ]
        for label, value, expected in checks:
            if not math.isclose(value, expected, abs_tol=1e-6):
                raise ValueError(f"{period} {label}不一致，汇总为 {value}，复算为 {expected}")

validate_routes(annual_ops.values(), _rows, 7)
validate_routes(_qv_rows, _qroute_rows, 5)
_yby = {}  # year -> list of (short_name, vol, rev_rmb)
for rec in _rows[1:]:
    name, period, vol, vol_yoy, rev, rev_usd, pb_u, pb_r = rec
    yr = str(period).strip().replace("FY", "")
    if yr not in ROUTE_FY or name not in ROUTE_SHORT:
        continue
    _yby.setdefault(yr, []).append(
        (ROUTE_SHORT[name], float(vol or 0), float(rev or 0)))
route_vol = {nm: [] for nm in ROUTE_NAMES}
route_rev = {nm: [] for nm in ROUTE_NAMES}
for _yr in ROUTE_FY:
    _recs = _yby.get(_yr, [])
    _tv = sum(r[1] for r in _recs); _tr = sum(r[2] for r in _recs)
    for nm in ROUTE_NAMES:
        _v = next((r[1] for r in _recs if r[0] == nm), 0)
        _r = next((r[2] for r in _recs if r[0] == nm), 0)
        route_vol[nm].append(_v); route_rev[nm].append(_r)
route_vshare = {nm: [round(route_vol[nm][i] / sum(route_vol[n][i] for n in ROUTE_NAMES) * 100, 1)
                     for i in range(len(ROUTE_FY))] for nm in ROUTE_NAMES}
route_rshare = {nm: [round(route_rev[nm][i] / sum(route_rev[n][i] for n in ROUTE_NAMES) * 100, 1)
                     for i in range(len(ROUTE_FY))] for nm in ROUTE_NAMES}
ROUTE = {"years": ROUTE_FY, "routes": ROUTE_NAMES,
         "vol_share": route_vshare, "rev_share": route_rshare}
DEMAND = dict(de_dates=de_dates, thru=thru, thru_y=thru_y, exp=exp, exp_y=exp_y,
              asean_y=asean_y, eu_y=eu_y, us_y=us_y)
SERIES = dict(su_dates=su_dates, fleet_y=fleet_y, idle_r=idle_r, order=order,
              rst_suez=rst_suez, rst_cape=rst_cape, rst_dates=rst_d,
              macro_redsea_ae=rst_ae, qdom=qdom)

FIN = {
  "annual": [{"period":fin_years[i], "rev":fin_rev_a[i], "rev_yoy":fnum(fin_a[i]["营收同比(%)"]),
              "np":fin_np_a[i], "np_yoy":fnum(fin_a[i]["归母同比(%)"]),
              "deduct":fnum(fin_a[i]["扣非净利润(亿元)"]), "gm":fin_gm_a[i],
              "nm":fnum(fin_a[i]["净利率(%)"]), "ocf":fnum(fin_a[i]["经营现金流(亿元)"]),
              "dar":fnum(fin_a[i]["资产负债率(%)"]), "roe":fin_roe_a[i],
              "eps":fnum(fin_a[i]["基本EPS(元)"])} for i in range(len(fin_a))],
  "q": [{"period":fin_q_lbl[i], "rev":fin_rev_q[i], "rev_yoy":fnum(fin_q[i]["营收同比(%)"]),
         "np":fin_np_q[i], "np_yoy":fnum(fin_q[i]["归母同比(%)"]),
         "deduct":fnum(fin_q[i]["扣非净利润(亿元)"]), "gm":fnum(fin_q[i]["毛利率(%)"]),
         "nm":fnum(fin_q[i]["净利率(%)"])} for i in range(len(fin_q))],
}
# 分红（2021-2025，A+H 全体股东现金分红）
DIV = {
  "interim": div_interim,
  "annual": [{"period":div_years[i], "annual_ps":div_ps[i]- (fnum(fin_div[i]["中报每股分红(元)"]) or 0),
              "interim_ps":fnum(fin_div[i]["中报每股分红(元)"]), "ps":div_ps[i], "amt":div_amt[i],
              "np":fnum(fin_div[i]["归母净利润(亿元)"]), "payout":div_payout[i]} for i in range(len(fin_div))],
}
# 回购（来源：中远海控_回购明细.xlsx）
from cash_returns import disclosures, financial_detail, profit_and_returns
BUYBACK = financial_detail(fws, os.path.join(SRC, "中远海控_回购明细.xlsx"), FIN, DIV)
reports, interim = disclosures(fws)
profit_and_returns(reports, fin_div, FIN, DIV)

# 成本结构（集装箱航运业务，2021-2025，来源：财报核心数据.xlsx 成本结构表）
# 航线成本分项单位：亿元人民币(RMB)；单箱成本：美元/TEU；货运量：万TEU。
# 燃油费隐含于航程成本、租船费隐含于船舶成本，年报未单列。
COST = {
  "annual": [{"period":cost_years[i], "total":cost_total[i], "equip":cost_equip[i],
              "voyage":cost_voyage[i], "vessel":cost_vessel[i], "other":cost_other[i],
              "perbox":cost_perbox[i], "vol":cost_vol[i]} for i in range(len(fin_cost))],
}

# 港口码头业务（2021-2025，来源：财报核心数据.xlsx 港口码头业务表）
# 用户确认：泊位利用率 / 海外布局暂不细化（码头业务占合并营收仅约 2%–6%，占比小）。
PORT = {
  "years": port_years,
  "rev": port_rev, "cost": port_cost, "gm": port_gm, "gp": port_gp,
  "thru": port_thru, "share": port_share,
}

MACRO = dict(years=MYEARS, charter=m_charter, ets=m_ets)

def _pv(seq, fmt):
    v = _dw_last(seq)
    return fmt(v) if v is not None else "—"

def last_date(dates, values):
    return next((d for d,v in reversed(list(zip(dates,values))) if v is not None), '—')


PULSE = [
    {"tag": "DREWRY", "name": "运价与停航", "href": "drewry-weekly.html",
     "asof": f"WCI {dr_dates[-1]} · 停航 {cst_date}" if dr_dates else "—",
     "items": [("WCI", _pv(dr_wci, lambda v: f"{v:,.0f}")),
               ("停航率", _pv(dr_blank, lambda v: f"{v * 100:.0f}%"))]},
    {"tag": "ALPHALINER", "name": "运力与公司", "href": "alphaliner-weekly.html",
     "asof": al_dates[-1] if al_dates else "—",
     "items": [("全球运力", _pv(al_fleet_w, lambda v: f"{v:,.0f} 万TEU")),
               ("较上期", ("%+.0f 万TEU" % (al_fleet_w[-1] - al_fleet_w[-2]))
                if len(al_fleet_w) >= 2 else "—")]},
    {"tag": "SSE", "name": "运价指数", "href": "sse-weekly.html",
     "asof": index_date,
     "items": [("SCFI", f"{scfi:,.0f}"), ("CCFI", f"{ccfi:,.0f}")]},
    {"tag": "RST", "name": "红海绕航", "href": "drewry-weekly.html#rst",
     "asof": f"艘数 {rst_d[-1]} · 运力 {last_date(rst_d,rst_ae)}",
     "items": [("苏伊士/好望角",
                "%s / %s 艘" % (_pv(rst_suez, lambda v: f"{v:.0f}"),
                                _pv(rst_cape, lambda v: f"{v:.0f}"))),
               ("亚欧经苏伊士", _pv(rst_ae, lambda v: f"{v:.0f}%"))]},
]

from quarterly_analysis import freight_data, operating_data

op_quarters, op_base = operating_data(opwb, ROUTE_SHORT, ROUTE_NAMES, qvol_dates)
from dashboard_overview import overview_data, sse_calendar
rate_history, rate_snapshot = freight_data(SSE_XLSX, dr_dates, dr_wci)
quarterly = {
    "overview": overview_data(FIN,op_quarters,fws),
    "calendar": sse_calendar(),
    "rates": rate_history,
    "ops": op_quarters, "base": op_base,
    "asof": datetime.date.today().isoformat(),
}
PORT = port_industry(fws, port_book, mws, DR_XLSX, PORT, DEMAND, _mot, interim)
from fleet_cost import fleet_cost
COST.update(fleet_cost(mws, AL_XLSX, op_quarters, COST["annual"], interim))
from earnings_model import build_forecasts
quarterly['model'] = build_forecasts(mws, SSE_XLSX, quarterly, COST['fx'], reports)
quarterly['outlooks'] = {r['base']: rate_snapshot(int(r['d'][:4])*4 + int(r['d'][-1])-1, r['cutoff'])
                         for r in quarterly['model']['forecasts']}
payload = dict(QUARTERLY=quarterly, SERIES=SERIES, FIN=FIN, DIV=DIV, BUYBACK=BUYBACK,
               COST=COST, ROUTE=ROUTE, PORT=PORT, PULSE=PULSE, MACRO=MACRO)
DATA_JS = "\n".join(f"__{k}__=" + json.dumps(v, ensure_ascii=False, allow_nan=False) + ";"
                    for k, v in payload.items())

# 把 DATA_JS 暂存，供下一步合成 HTML
with open(os.path.join(ROOT, "output", "_data_js.txt"),"w",encoding="utf-8") as f:
    f.write(DATA_JS)
print("DATA_JS bytes:", len(DATA_JS))
