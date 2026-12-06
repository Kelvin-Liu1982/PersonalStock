# -*- coding: utf-8 -*-
"""
中远海控 · 主营与业绩追踪看板（方向C + 趋势增强）构建脚本
=====================================================================
数据主源: 中远海控_行业供需与运价数据.xlsx
约定    : 该 Excel 为唯一主数据源；更新文件后重跑本脚本即可刷新整个看板。
输出    : cosco-shipping/output/_data_js.txt（中间产物）与 output/cosco-dashboard.html
机制    : 时序数据抽成 JS 数组 + 长期趋势图 base64 内嵌，快照与趋势同源驱动。
"""
import os, re, json, base64, io, math, datetime
import openpyxl
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager as fm

# ---------- 路径 ----------
import sys
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)   # 项目根 cosco-shipping/
WS   = os.path.dirname(ROOT)   # 工作区根 业绩追踪看板/（含 common/）
sys.path.insert(0, WS)
# Phase 2 重构：折线/堆叠柱 SVG 生成器统一收口到跨看板公共库 common/svg_charts
from common.svg_charts import make_line_svg_wide, make_stacked_bar_svg, make_pct_stacked_bar_svg
SRC  = os.path.join(ROOT, "数据源")  # 所有 Excel 数据源集中存放
XLSX = os.path.join(SRC, "中远海控_行业供需与运价数据.xlsx")
# Drewry 三大周报（WCI / IACI / CST）与 Red Sea Diversion Tracker 已独立成表
DR_XLSX = os.path.join(SRC, "中远海控_Drewry周报数据.xlsx")
# 卡片2 需求端：全国港口吞吐量(月) / 海关出口总额(月) 的新数据源（2026-12 起）
PORT_XLSX = os.path.join(SRC, "中远海控_港口码头业务数据.xlsx")
# 临时开关：CST 尚未发布而 WCI 已发布时，允许 WCI 领先一周；默认严格校验。
ALLOW_WCI_AHEAD = os.environ.get("ALLOW_WCI_AHEAD") == "1"
OUT  = os.path.join(ROOT, "output", "cosco-dashboard.html")
os.makedirs(os.path.join(ROOT, "output"), exist_ok=True)

# ---------- 中文字体（候选优先级：PingFang SC/HK → Songti SC → Heiti TC → STHeiti → SimHei） ----------
try:
    fm._load_fonts(rebuild_cache=True)  # 让 Matplotlib 重新扫系统字体
except Exception:
    try:
        fm.fontManager.__init__()
    except Exception:
        pass
_available = {f.name for f in fm.fontManager.ttflist}
_CANDIDATES = ["PingFang SC", "PingFang HK", "Songti SC", "Heiti TC",
              "STHeiti", "Hei", "Hiragino Sans GB", "Arial Unicode MS",
              "SimHei", "Microsoft YaHei", "Noto Sans CJK SC"]
CN = next((c for c in _CANDIDATES if c in _available), None)
if CN is None:
    CN = next((n for n in sorted(_available)
              if any(k in n for k in ("SC", "TC", "Han", "Hei", "Song", "Kai", "CJK"))),
              "DejaVu Sans")
plt.rcParams["font.family"] = "sans-serif"
plt.rcParams["font.sans-serif"] = [CN, "DejaVu Sans", "Arial"]
plt.rcParams["axes.unicode_minus"] = False
plt.rcParams["font.size"] = 11

# ---------- 配色 ----------
C_SCFI="#c8102e"; C_CCFI="#15616d"; C_EU="#2e6f9e"; C_MED="#d98a14"
C_USW="#2e9e6b"; C_USE="#1f7a8c"; C_GULF="#7a8694"
C_THRU="#15616d"; C_EXP="#c8102e"
C_ASEAN="#2e9e6b"; C_EUY="#1f7a8c"; C_USY="#d98a14"; C_TY="#c8102e"
C_FLEET="#15616d"; C_ORDER="#7a8694"; C_IDLE="#d98a14"
C_BLUS="c8102e"; C_BLEU="15616d"

# ---------- 读 Excel ----------
wb = openpyxl.load_workbook(XLSX, read_only=True, data_only=True)

# ---------- 中远海控_货运量与航线结构数据.xlsx（季度货运量等，来自另一 xlsx） ----------
OPX = os.path.join(SRC, "中远海控_货运量与航线结构数据.xlsx")
opwb = openpyxl.load_workbook(OPX, read_only=True, data_only=True)
def op_sheet_rows(name):
    ws = opwb[name]
    return [list(r) for r in ws.iter_rows(values_only=True)]

# 季度货运明细(2021-)：A 季度 / B 单季货运量 / C 同比 / D 累计 /
# E 外贸单箱收入(USD/TEU) / F 内贸单箱收入(元/TEU) / G 单季归母净利 / H 简评
qv = op_sheet_rows("季度货运明细(2021-)")
_qv_rows = [r for r in qv[1:] if r[1] is not None]
qvol_dates = [str(r[0]) for r in _qv_rows]                       # "2021 Q1" ...
qvol       = [float(r[1]) for r in _qv_rows]                       # 单季货运量(万TEU)
qvol_yoy   = [float(r[2]) for r in _qv_rows]                       # 货运量同比(%)
qvol_cum   = [float(r[3]) for r in _qv_rows]                       # 累计货运量(万TEU)
qrev       = [float(r[4]) for r in _qv_rows]                       # 外贸单箱收入(USD/TEU)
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
        tolerant = (ALLOW_WCI_AHEAD and not only_c and len(only_w) == 1
                    and only_w[0] == max(_wk(d) for d in wci))
        if not tolerant:
            raise RuntimeError(
                "WCI 与 CST 的 ISO 周序列不一致（WCI %d 周 / CST %d 周）："
                % (len(wci), len(cst))
                + "仅 WCI 有 %s；仅 CST 有 %s" % (only_w[:5], only_c[:5]))
        print("⚠ WCI 领先 CST 一周（%s）：CST 相关序列该周留空，待发布后重渲染"
              % (only_w[0],))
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
    return dates, out

dr_dates, _dr = _drewry_weekly()
dr_wci   = _dr["WCI综合(美元/FEU)"]
dr_rtm   = _dr["上海-鹿特丹(美元/FEU)"]
dr_lax   = _dr["上海-洛杉矶(美元/FEU)"]
dr_goa   = _dr["上海-热那亚(美元/FEU)"]
dr_nyc   = _dr["上海-纽约(美元/FEU)"]
dr_blank = _dr["停航率(%)"]
dr_tp    = _dr["跨太平洋东行取消量(%)"]
dr_ae    = _dr["亚洲-北欧/地中海占取消量(%)"]
dr_ta    = _dr["跨大西洋占取消量(%)"]
def _dw_last(seq):
    return next((v for v in reversed(seq) if v is not None), None)
def _dw_k(v):
    return ("%.1fk" % (v / 1000)) if isinstance(v, (int, float)) else "—"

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
# 苏伊士通行占比 = 经苏伊士 ÷（经苏伊士＋经好望角）；两线互补，合计 100%
rst_share = [round(s / (s + c) * 100.0, 2)
             if (s is not None and c) else None
             for s, c in zip(rst_suez, rst_cape)]

def sheet_rows(name):
    ws = wb[name]
    return [list(r) for r in ws.iter_rows(values_only=True)]

SSE_XLSX = os.path.join(SRC, "中远海控_SSE周报数据.xlsx")


def _sse_wide():
    """合并 SSE 两张表 → 原「周运价指数(SCFI&CCFI)」的宽表结构。

    2026-11 起 SCFI 综合指数与 SCFI 分航线拆成两张 sheet（迁入
    中远海控_SSE周报数据.xlsx），主看板仍按宽表消费，故此处按日期内连接：
    综合表 290 期（2021 起）、分线表仅当年 43 期，取交集即当年 43 期。
    周环比沿用源表的小数比例存储，与下游 pct() 的 ×100 口径一致。
    """
    w = openpyxl.load_workbook(SSE_XLSX, data_only=True)

    def _rows(name):
        return [list(r) for r in w[name].iter_rows(values_only=True)]

    def _ds(v):
        if hasattr(v, "date"):
            return v.date().isoformat()
        s = str(v)[:10] if v is not None else ""
        return s if re.match(r"^20\d\d-\d\d-\d\d$", s) else None

    idx, fl = _rows("SCFI&CCFI"), _rows("SCFI 分线")
    fmap = {}
    for r in fl[1:]:
        d = _ds(r[0])
        if d:
            fmap[d] = r
    out = [list(idx[0]) + list(fl[0][1:])]
    for r in idx[1:]:
        d = _ds(r[0])
        if d and d in fmap:
            out.append(list(r) + list(fmap[d][1:]))
    return out


fr = _sse_wide()

# 2026-12 起：需求端整段（港口吞吐量 / 出口 / 各同比）改从
# 「中远海控_港口码头业务数据.xlsx」的「港口吞吐量&出口」sheet 读取；
# 原「中远海控_行业供需与运价数据.xlsx」的「需求端-港口吞吐量&出口」已移除。
def _demand_rows():
    wb = openpyxl.load_workbook(PORT_XLSX, data_only=True)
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

de = _demand_rows()
su = sheet_rows("供给端-运力&闲置率")
def _qkey(s):
    m=re.search(r"(\d{4})\s*Q(\d)", str(s)); return (int(m.group(1)),int(m.group(2))) if m else (0,0)
su = [su[0]] + [r for r in su[1:] if _qkey(r[0]) <= (2026,3)]   # 季频数据至 2026Q3
co = sheet_rows("供需调控-停航率&联盟")
co = [co[0]] + [r for r in co[1:] if _qkey(r[0]) <= (2026,3)]   # 季频数据至 2026Q3

# --- 运价 ---
# 列位置一律按表头关键字定位（表内插列/挪列不会导致整体错位）
_HDR = {str(h).strip(): i for i, h in enumerate(fr[0]) if h is not None}
def _col(*keys, required=True):
    for k, i in _HDR.items():
        if all(x in k for x in keys):
            return i
    if required:
        raise KeyError("周运价表未找到表头: %s（现有: %s）" % (keys, list(_HDR)))
    return None
I_DATE  = _col("日期")
I_SCFI  = _col("SCFI综合指数")
I_SCFIW = _col("SCFI周环比")
I_CCFI  = _col("CCFI综合指数")
I_CCFIW = _col("CCFI周环比")
I_THETA = _col("SCFI", "CCFI", "溢价", required=False)   # SCFI / CCFI 即期溢价倍数（可缺省）
I_EU    = _col("欧洲航线")
I_MED   = _col("地中海")
I_USW   = _col("美西")
I_USE   = _col("美东")
I_GULF  = _col("波斯湾")
I_UTIL  = _col("舱位利用率")
I_NOTE  = _col("简评")

fr_dates=[str(r[I_DATE]) for r in fr[1:]]
scfi=[float(r[I_SCFI]) for r in fr[1:]]
scfi_w=[float(r[I_SCFIW]) for r in fr[1:]]   # 周环比
ccfi=[float(r[I_CCFI]) for r in fr[1:]]
ccfi_w=[float(r[I_CCFIW]) for r in fr[1:]]
eu=[float(r[I_EU]) for r in fr[1:]]
med=[float(r[I_MED]) for r in fr[1:]]
usw=[float(r[I_USW]) for r in fr[1:]]
use=[float(r[I_USE]) for r in fr[1:]]
gulf=[float(r[I_GULF]) for r in fr[1:]]
util_raw=[r[I_UTIL] for r in fr[1:]]
notes_fr=[str(r[I_NOTE]) for r in fr[1:]]

# θ = SCFI / CCFI：优先取表中公式的缓存值（编辑器已存盘才有），缺失则用两列现算
theta=[]
for _r, _s, _c in zip(fr[1:], scfi, ccfi):
    _v = _r[I_THETA] if I_THETA is not None else None
    if not isinstance(_v, (int, float)):
        _v = (_s / _c) if _c else None
    theta.append(round(float(_v), 4) if isinstance(_v, (int, float)) else None)

# --- θ 长历史：2022-2025 取自 数据源/运价指数_周度_2021-2025.csv，2026 沿用上表 ---
CSV_TH = os.path.join(SRC, "运价指数_周度_2021-2025.csv")
_hist_d, _hist_v = [], []
if os.path.exists(CSV_TH):
    import csv as _csv
    with open(CSV_TH, encoding="utf-8-sig") as _fh:
        for _row in _csv.DictReader(_fh):
            _v = (_row.get("SCFI/CCFI 即期溢价倍数") or "").strip()
            _d = (_row.get("日期") or "").strip()
            if not _v or not _d:
                continue
            try:
                _hist_v.append(round(float(_v), 4))
                _hist_d.append(_d)
            except ValueError:
                continue
_pairs = [(d, v) for d, v in zip(_hist_d, _hist_v)]
_seen = {d for d, _ in _pairs}
_pairs += [(d, v) for d, v in zip(fr_dates, theta) if v is not None and d not in _seen]
_pairs.sort()
theta_long_dates = [d for d, _ in _pairs]
theta_long = [v for _, v in _pairs]

def _quantile(vals, p):
    xs = sorted(v for v in vals if v is not None)
    if not xs: return None
    k = (len(xs) - 1) * p
    lo, hi = int(math.floor(k)), int(math.ceil(k))
    return xs[lo] if lo == hi else xs[lo] + (xs[hi] - xs[lo]) * (k - lo)

TH_P5  = _quantile(theta_long, 0.05)
TH_P95 = _quantile(theta_long, 0.95)
TH_MED = _quantile(theta_long, 0.50)
TH_N   = len(theta_long)

# 舱位利用率：**无公开周度数值源**（详见 README），仅按周报正文定性分三档。
# 3=紧张(>=95%) / 2=平衡(85%~95%) / 1=宽松(<85%) / None=当周未披露
UTIL_TXT = {3: "紧张", 2: "平衡", 1: "宽松"}

def parse_util(v):
    """把单元格解析为三档等级。兼容历史遗留写法（0.95 / 90%-95% / >95% 等），
    避免切换到定性口径前的旧数据被误判为空。"""
    if v is None or (isinstance(v, str) and not v.strip()):
        return None
    if isinstance(v, str):
        t = v.strip()
        if t in UTIL_TXT.values():
            return {t2: k for k, t2 in UTIL_TXT.items()}[t]
        nums = [float(n) for n in re.findall(r"\d+(?:\.\d+)?", t)]
        if not nums:
            return None
        pct = sum(nums) / len(nums)
        if pct <= 1.5:
            pct *= 100
    else:
        pct = float(v)
        if pct <= 1.5:
            pct *= 100
    if pct >= 95:
        return 3
    if pct >= 85:
        return 2
    return 1

util=[parse_util(v) for v in util_raw]
# 不再用「上一有效值顺延」：该指标本身缺失时宁可留空，也不显示一个无来源的数字
_last_util = next((v for v in reversed(util) if v is not None), None)

# --- 需求 ---
de_dates=[str(r[0]) for r in de[1:]]
def _or_none(v):
    if v is None or (isinstance(v, str) and v.strip()==""):
        return None
    return float(v)
thru=[_or_none(r[1]) for r in de[1:]]
thru_y=[_or_none(r[2]) for r in de[1:]]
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
_thru_last = [(t, y) for t, y in zip(thru, thru_y) if t is not None]   # 最新「有吞吐量数据」的月份（9 月未发布时取 8 月）
exp=[float(r[3]) for r in de[1:]]
exp_y=[float(r[4]) for r in de[1:]]
asean_y=[float(r[5]) for r in de[1:]]
eu_y=[float(r[6]) for r in de[1:]]
us_y=[float(r[7]) for r in de[1:]]

# --- Alphaliner 周报：全球在运营运力（卡片4 第1行，周度快照） ---
# 数据源：数据源/中远海控_Alphaliner周报数据.xlsx 的 `全球` 表「全球运力(TEU)」列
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
fleet=[float(r[1]) for r in su[1:]]
fleet_y=[float(r[2]) for r in su[1:]]
order=[float(r[3]) for r in su[1:]]
idle_s=[float(r[4]) for r in su[1:]]
idle_r=[float(r[5]) for r in su[1:]]
notes_su=[str(r[6]) for r in su[1:]]

# --- 调控 ---
co_dates=[str(r[0]) for r in co[1:]]
blank_us=[float(r[1]) for r in co[1:]]
blank_eu=[float(r[2]) for r in co[1:]]
notes_co=[str(r[3]) for r in co[1:]]

# --- 财务核心（独立交付文件：财报核心数据.xlsx）---
FIN_XLSX = os.path.join(SRC, "中远海控_财报核心数据.xlsx")
fws = openpyxl.load_workbook(FIN_XLSX, read_only=True, data_only=True)

# --- 宏观与政策环境（独立交付文件：中远海控_宏观与政策环境数据.xlsx）---
# 原硬编码于本脚本的 6 项宏观指标 + PMI 明细已抽为数据源文档，编辑该文件后重跑本脚本即生效。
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
_mpmi  = macro_sheet_dicts("PMI明细(年度)")
def mcol(rows, key): return [float(d[key]) for d in rows]
# 6 项核心指标（2021–2025 年度；公开数据近似，非公司披露）
MYEARS          = [str(int(d["年份"])) for d in _mrows]
m_fuel          = mcol(_mrows, "VLSFO燃油价($/mt)")
m_charter       = mcol(_mrows, "Harpex租船费率指数")
m_ets           = mcol(_mrows, "EU_ETS碳价(€/t)")
m_redsea_ratio  = mcol(_mrows, "亚欧绕航好望角比例(%)")
m_redsea_absorb = mcol(_mrows, "运力吸收率(%)")
m_pmi           = mcol(_mrows, "欧美综合PMI")
# PMI 明细（美 ISM / 欧 HCOB，制造业 + 服务业）
_m_us_manuf = mcol(_mpmi, "美制造业PMI")
_m_us_serv  = mcol(_mpmi, "美服务业PMI")
_m_eu_manuf = mcol(_mpmi, "欧制造业PMI")
_m_eu_serv  = mcol(_mpmi, "欧服务业PMI")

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
fin_ocf_a=[fnum(d["经营现金流(亿元)"]) for d in fin_a]
fin_dar_a=[fnum(d["资产负债率(%)"]) for d in fin_a]
fin_eps_a=[fnum(d["基本EPS(元)"]) for d in fin_a]
fin_div = sheet_to_dicts("分红数据")
fin_q_lbl=[str(d["报告期"]) for d in fin_q]
fin_rev_q=[fnum(d["营业收入(亿元)"]) for d in fin_q]
fin_np_q=[fnum(d["归母净利润(亿元)"]) for d in fin_q]
fin_gm_q=[fnum(d["毛利率(%)"]) for d in fin_q]

# ---------- 单箱 EBIT（季度）：单季营业利润 ÷ 单季货运量 ÷ 7.1 ----------
# 营业利润来自 财报核心数据.xlsx「季度核心数据」新增两列（东财 RPT_DMSK_FN_INCOME 的 OPERATE_PROFIT，
# 单季由累计差分还原）；货运量用 货运量与航线结构数据.xlsx 的单季值（万TEU）。
# 口径提示：分子为合并营业利润，含码头分部利润（年约 30 亿 ≈ 16 美元/TEU），绝对水平略高于航运分部 EBIT。
FX_USDCNY = 7.1
_OPQ = {}
for _d in fin_q:
    _k = str(_d["报告期"]).replace(" ", "")
    _v = fnum(_d.get("营业利润(亿元)"))
    if _v is not None:
        _OPQ[_k] = _v
q_ebit = []
for _d, _v in zip(qvol_dates, qvol):
    _op = _OPQ.get(str(_d).replace(" ", ""))
    q_ebit.append(round(_op * 1e8 / (_v * 1e4) / FX_USDCNY, 1)
                  if (_op is not None and _v) else None)
_qe = next((x for x in reversed(q_ebit) if x is not None), None)
_qr = next((x for x in reversed(qrev) if x is not None), None)
_qd = next((x for x in reversed(qdom) if x is not None), None)
# 分红（2021-2025，A+H 全体股东）
div_years=[str(d["报告期"]).replace("年","") for d in fin_div]
div_ps=[fnum(d["全年每股分红(元)"]) for d in fin_div]
div_payout=[fnum(d["分红比例(%)"]) for d in fin_div]
div_amt=[fnum(d["全年现金分红总额(亿元,A+H)"]) for d in fin_div]
# 成本结构（集装箱航运业务，2021-2025，来源：财报核心数据.xlsx 成本结构表）
fin_cost = sheet_to_dicts("成本结构(集装箱航运业务)")
cost_years=[str(d["报告期"]).replace("年","") for d in fin_cost]
cost_total=[fnum(d["集装箱航运业务成本(亿元)"]) for d in fin_cost]
cost_equip=[fnum(d["设备及货物运输成本(亿元)"]) for d in fin_cost]
cost_voyage=[fnum(d["航程成本(含燃油,亿元)"]) for d in fin_cost]
cost_vessel=[fnum(d["船舶成本(含租船,亿元)"]) for d in fin_cost]
cost_other=[fnum(d["其他业务成本(亿元)"]) for d in fin_cost]
cost_perbox=[fnum(d["航线单箱成本(美元/TEU)"]) for d in fin_cost]
cost_vol=[fnum(d["货运量(万TEU)"]) for d in fin_cost]
# 燃油费/租船费估算：财报核心数据.xlsx · 成本结构(集装箱航运业务) 已单列 2021–2025 列，直接读取（列名无 (2025) 后缀）
cost_fuel=[fnum(d["燃油费估算(亿元)"]) for d in fin_cost]
cost_charter=[fnum(d["租船费估算(亿元)"]) for d in fin_cost]
# 港口码头业务（2021-2025）：收入/总吞吐量 2026-12 起改读
# 「中远海控_港口码头业务数据.xlsx · 年度港口吞吐量 (2021-)」B/F 列；
# 成本/毛利率/毛利/营收占比仍来自财报核心数据.xlsx 港口码头业务表。
fin_port = sheet_to_dicts("港口码头业务")
port_years=[str(d["报告期"]).replace("年","") for d in fin_port]
_annual_port_rows = list(openpyxl.load_workbook(PORT_XLSX, data_only=True)
                         ["年度港口吞吐量 (2021-)"].iter_rows(values_only=True))
_annual_port = {str(r[0]).strip()[:4]: (r[1], r[5]) for r in _annual_port_rows[1:] if r[0]}
port_rev=[fnum(_annual_port.get(y, (None, None))[1]) for y in port_years]
port_cost=[fnum(d["码头业务成本(亿元)"]) for d in fin_port]
port_gm=[fnum(d["码头业务毛利率(%)"]) for d in fin_port]
port_gp=[fnum(d["码头业务毛利(亿元)"]) for d in fin_port]
port_thru=[fnum(_annual_port.get(y, (None, None))[0]) for y in port_years]
# 码头营收占合并营收为派生指标：码头业务收入 ÷ 合并营业收入 × 100。
# 原财报核心数据 G 列是静态快照；改为随 port_rev / fin_rev_a 联动计算。
port_share=[(r / fy * 100) if r is not None and fy else None
            for r, fy in zip(port_rev, fin_rev_a)]

# ---------- 计算最新快照值（供卡片文本） ----------
def pct(x, d=1): return f"{x*100:.{d}f}%"

# 航线结构占比（集装箱航运业务，分航线箱量与收入，2021–2025 全年，来源：中远海控_货运量与航线结构数据.xlsx）
ROUTE_XLSX = os.path.join(SRC, "中远海控_货运量与航线结构数据.xlsx")
_route_wb = openpyxl.load_workbook(ROUTE_XLSX, read_only=True, data_only=True)
_rows = [list(r) for r in _route_wb["年度分航线箱量与收入明细 (2021-)"].iter_rows(values_only=True)]
_qroute_rows = [list(r) for r in _route_wb["季度分航线箱量与收入明细(2021-)"].iter_rows(values_only=True)]
ROUTE_FY = ["2021", "2022", "2023", "2024", "2025"]
ROUTE_SHORT = {"跨太平洋 (美线)": "美线", "亚欧 (欧地线)": "欧地线",
               "亚洲区域内 (近洋线)": "近洋线", "中国大陆 (内贸线)": "内贸线",
               "其它国际 (南北线等)": "其它国际"}
ROUTE_NAMES = ["美线", "欧地线", "近洋线", "内贸线", "其它国际"]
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
        route_vol[nm].append(round(_v, 1)); route_rev[nm].append(round(_r, 1))
route_vshare = {nm: [round(route_vol[nm][i] / sum(route_vol[n][i] for n in ROUTE_NAMES) * 100, 1)
                     for i in range(len(ROUTE_FY))] for nm in ROUTE_NAMES}
route_rshare = {nm: [round(route_rev[nm][i] / sum(route_rev[n][i] for n in ROUTE_NAMES) * 100, 1)
                     for i in range(len(ROUTE_FY))] for nm in ROUTE_NAMES}
ROUTE = {"years": ROUTE_FY, "routes": ROUTE_NAMES,
         "vol": route_vol, "rev": route_rev,
         "vol_share": route_vshare, "rev_share": route_rshare}
# 2025 货运量份额降序摘要（卡片展示用）
_route_mix25 = sorted(((nm, route_vshare[nm][-1]) for nm in ROUTE_NAMES), key=lambda x: -x[1])
route_mix25 = "/".join(f"{nm}{s:.0f}%" for nm, s in _route_mix25)

# 分航线货运量：取表内**最新非 FY 期次**（季报/半年报口径），供卡1「货运量分航线」行
# 说明：季报不拆分航线，故该行期次通常落后于卡内其它行的最新季；表内无该期时置空，不猜数
_route_q = {}          # period -> {short_name: vol}
for rec in _qroute_rows[1:]:
    name, period, vol = rec[0], rec[1], rec[2]
    _p = str(period).strip()
    if not _p or name not in ROUTE_SHORT:
        continue
    try:
        _route_q.setdefault(_p, {})[ROUTE_SHORT[name]] = float(vol)
    except (TypeError, ValueError):
        continue

def _period_key(p):
    """"2026 Q1" → (2026, 1)；无法解析的排到最后。"""
    mm = re.match(r"^(\d{4})\s*Q([1-4])$", p)
    return (int(mm.group(1)), int(mm.group(2))) if mm else (0, 0)

ROUTE_QP = max(_route_q, key=_period_key) if _route_q else None
ROUTE_QV = _route_q.get(ROUTE_QP, {}) if ROUTE_QP else {}
# 最新季度货运量份额（卡片「航线结构占比（季）」用；无趋势图）
# 顺序与年度指标保持一致：沿用 2025 年报份额的降序航线顺序，不按季度自身份额重排。
_q_tot = sum(ROUTE_QV.values())
_route_order = [nm for nm, _ in _route_mix25]
route_mix_q = ("/".join(f"{nm}{ROUTE_QV.get(nm, 0) / _q_tot * 100:.0f}%"
                        for nm in _route_order if nm in ROUTE_QV)
               if _q_tot else "待更新")
route_q_period = ROUTE_QP or "—"
qroute_txt = "/".join("%s %.0f" % (nm.replace("线", "").replace("其它国际", "其它"),
                                   ROUTE_QV[nm])
                      for nm in ROUTE_NAMES if nm in ROUTE_QV) if ROUTE_QV else "待更新"
qroute_period = (ROUTE_QP or "—") + " · 万TEU"

VALUES = {
    "scfi": f"{scfi[-1]:,.2f}", "scfi_chg": pct(scfi_w[-1]), "scfi_dir": "up" if scfi_w[-1]>=0 else "down",
    "ccfi": f"{ccfi[-1]:,.2f}", "ccfi_chg": pct(ccfi_w[-1]), "ccfi_dir": "up" if ccfi_w[-1]>=0 else "down",
    "eu": f"{eu[-1]:.0f}", "med": f"{med[-1]:.0f}", "usw": f"{usw[-1]:.0f}",
    "use": f"{use[-1]:.0f}", "gulf": f"{gulf[-1]:.0f}",
    "util": (UTIL_TXT.get(_last_util, "待更新") if _last_util else "待更新"),
    "thru": (f"{_thru_last[-1][0]:.0f} 万TEU" if _thru_last else "待更新"),
    "thru_yoy": (pct(_thru_last[-1][1]) if _thru_last else "待更新"),
    "thru_dir": (("up" if _thru_last[-1][1] >= 0 else "down") if _thru_last else "flat"),
    "exp": f"{exp[-1]:.0f} 亿美元", "exp_yoy": pct(exp_y[-1]), "exp_dir":"up",
    "asean": pct(asean_y[-1]), "eu_yoy": pct(eu_y[-1]), "us_yoy": pct(us_y[-1]),
    "export_yoy_detail": f"总出口{pct(exp_y[-1])}/东盟{pct(asean_y[-1])}/欧盟{pct(eu_y[-1])}/美国{pct(us_y[-1])}",
    "fleet": f"{_dw_last(al_fleet_w):.0f} 万TEU", "fleet_yoy": pct(fleet_y[-1]), "fleet_dir":"up",
    # 卡4 供给端三锚点（键名与指标一致，替换历史遗留的 idle / order 命名）
    "wci_val": ("%s" % f"{_dw_last(dr_wci):,.0f}"),
    "order": "/".join(_dw_k(_dw_last(x)) for x in (dr_rtm, dr_lax, dr_goa, dr_nyc)),
    "blank_us": pct(_dw_last(dr_blank), 1),
    "blank_eu": "/".join(pct(_dw_last(x), 0) for x in (dr_tp, dr_ae, dr_ta)),
    # 财务核心指标（来源：财报核心数据.xlsx）
    "fin_rev25": f"{fin_rev_a[-1]:.1f}亿",
    "fin_np25": f"{fin_np_a[-1]:.1f}亿",
    "fin_np25_chg": ("%.2f%%" % ((fin_np_a[-1]/fin_np_a[-2]-1)*100)),
    "fin_np_q1": f"{fnum(fin_q[-1]['归母净利润(亿元)']):.1f}亿",
    "fin_np_q1_chg": ("%.2f%%" % fnum(fin_q[-1]["归母同比(%)"])),
    "fin_gm25": f"{fin_gm_a[-1]:.1f}%",
    "fin_ocf25": f"{fnum(fin_a[-1]['经营现金流(亿元)']):.1f}亿",
    "fin_dar25": f"{fnum(fin_a[-1]['资产负债率(%)']):.1f}%",
    "fin_roe25": f"{fin_roe_a[-1]:.1f}%",
    "fin_eps25": f"{fnum(fin_a[-1]['基本EPS(元)']):.2f}元",
    # 股东回报（分红来源：财报核心数据.xlsx；回购来源：中远海控_回购明细.xlsx）
    "div_payout25": f"{div_payout[-1]:.1f}%",
    "div_ps25": f"{div_ps[-1]:.2f}元",
    "div_amt25": f"{div_amt[-1]:.1f}亿",
    "bb_a5_shares": "2911.65万股",
    "bb_a5_amt": "4.22亿",
    "bb_a5_cap": "15.4亿",
    "bb_h_ytd": "4489.35万股",
    "bb_h_ytd_amt": "6.66亿港元",
    # 成本结构（来源：财报核心数据.xlsx 成本结构表）
    "cost_perbox25": f"{cost_perbox[-1]:.0f} 美元/TEU",
    "cost_perbox_yoy": ("%.1f%%" % ((cost_perbox[-1]/cost_perbox[-2]-1)*100)),
    "cost_total25": f"{cost_total[-1]:.0f} 亿",
    "cost_fuel25": (f"{cost_fuel[-1]:.1f} 亿" if cost_fuel[-1] else "待更新"),
    "cost_charter25": (f"{cost_charter[-1]:.1f} 亿" if cost_charter[-1] else "待更新"),
    # 「货运量分航线」2026-11-14 已从卡1 撤回；qroute_txt / qroute_period 保留供后续按需启用
    # 航线结构占比（来源：中远海控_货运量与航线结构数据.xlsx 分航线箱量与收入明细）
    "route_year": "2025",
    "route_mix25": route_mix25,
    "route_mix_q": route_mix_q,
    "route_q_period": route_q_period,
    # 季度航运货运量（来源：中远海控_货运量与航线结构数据.xlsx 季度货运量明细(2021-)）
    "qvol25": f"{qvol[-1]:.2f}",
    "qvol_chg": ("+%.2f%%" if qvol_yoy[-1]>=0 else "%.2f%%") % (qvol_yoy[-1]*100),
    "qvol_dir": "up" if qvol_yoy[-1]>=0 else "down",
    "qvol_cum25": f"{qvol_cum[-1]:.2f} 万TEU",
    "qvol_q": qvol_dates[-1],
    # 单箱链路（季）：外贸/内贸单箱收入 / 单箱EBIT（合并营业利润口径）
    "qrev25": (f"{_qr:,.0f} 美元/TEU" if _qr is not None else "待更新"),
    "qdom25": (f"{_qd:,.0f} 元/TEU" if _qd is not None else "待更新"),
    "q_ebit25": (f"{_qe:,.0f} 美元/TEU" if _qe is not None else "待更新"),
    # 港口码头业务（来源：财报核心数据.xlsx 港口码头业务表）
    "port_rev25": f"{port_rev[-1]:.1f}亿",
    "port_rev_yoy": ("%.1f%%" % ((port_rev[-1]/port_rev[-2]-1)*100)),
    "port_gm25": f"{port_gm[-1]:.1f}%",
    "port_thru25": f"{port_thru[-1]:.0f}万TEU",
    "port_thru_yoy": ("%.1f%%" % ((port_thru[-1]/port_thru[-2]-1)*100)),
    "port_share25": f"{port_share[-1]:.1f}%",
    # 宏观与政策环境（维度7）：6 项核心数据，数据源 中远海控_宏观与政策环境数据.xlsx（公开数据近似）
    "macro_fuel25": f"{m_fuel[-1]:g} $/mt",
    "macro_charter25": f"{m_charter[-1]:.0f}",
    "macro_ets25": f"{m_ets[-1]:.0f} €/t",
    # 红海通航：亚欧经苏伊士比例保留（进脉搏条）；苏伊士/好望角艘数与苏伊士通行占比
    # 已移至 Drewry 周报页「红海绕航」块（2026-11-14 从卡5 撤回），不再作为卡片指标
    "macro_redsea_ae25": ("%.0f%%" % _dw_last(rst_ae)) if _dw_last(rst_ae) is not None else "待更新",
    "macro_pmi25": f"美制{_m_us_manuf[-1]:.1f}/美服{_m_us_serv[-1]:.1f}/欧制{_m_eu_manuf[-1]:.1f}/欧服{_m_eu_serv[-1]:.1f}",
}

# 卡1 已不含 SCFI/CCFI/θ 联动条（运价环境由 sse-weekly 承接），此处不再注入 theta_val
# 红涨绿跌（A股惯例）：数值上行=红，下行=绿
for k in ("thru_dir","exp_dir","fleet_dir"):
    pass

# ---------- 趋势图生成（matplotlib → base64） ----------
def fig_to_b64(fig):
    buf=io.BytesIO(); fig.savefig(buf, format="png", dpi=110, bbox_inches="tight",
                                  facecolor="#ffffff"); plt.close(fig)
    return "data:image/png;base64,"+base64.b64encode(buf.getvalue()).decode()

def style_ax(ax):
    ax.grid(True, ls="--", lw=0.5, color="#e3e8ee")
    ax.spines["top"].set_visible(False); ax.spines["right"].set_visible(False)
    ax.tick_params(colors="#1f2733")

CHARTS={}
step=max(1,len(fr_dates)//8)

# C1/C2 七张 SVG 直接复用主源 周运价指数(SCFI&CCFI) 已提取的 fr_dates/scfi/ccfi/eu/med/usw/use/gulf
# （周报文件为此 sheet 的复本，已删除；统一单源避免双写漂移）

def _nice_ceil(v):
    if v <= 0: return 1
    p = 10 ** math.floor(math.log10(v))
    for s in (1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10):
        if v <= s*p: return s*p
    return 10*p

def _fmt_axis(v):
    if v == 0: return "0"
    a = abs(v)
    if a >= 1000: return f"{v:,.0f}"
    if a >= 100: return f"{v:.0f}"
    return f"{v:.1f}"

def make_weekly_svg(title, unit, labels, values, color, W=780, H=300):
    """周度折线图 SVG（浅色主题，x 轴稀疏标周、最新值与峰值标注）。"""
    padL, padR, padT, padB = 54, 18, 40, 42
    plotW = W - padL - padR
    plotH = H - padT - padB
    xs, xf = padL, W - padR
    ys, yf = padT, H - padB
    vs = [v for v in values if isinstance(v, (int, float))]
    if not vs: return ""
    vmax, vmin = max(vs), min(vs)
    ylo = 0.0 if vmin >= 0 else vmin * 1.02
    yhi = float(_nice_ceil(vmax))
    if yhi == ylo: yhi = ylo + 1
    n = len(values)
    def X(i): return xs + (plotW * (i / (n - 1)) if n > 1 else plotW / 2)
    def Y(v): return ys + plotH * (1 - (v - ylo) / (yhi - ylo))
    o = ['<svg viewBox="0 0 %d %d" xmlns="http://www.w3.org/2000/svg" font-family="-apple-system,Segoe UI,Microsoft YaHei,sans-serif">' % (W, H)]
    o.append('<rect x="0" y="0" width="%d" height="%d" fill="#ffffff"/>' % (W, H))
    o.append('<text x="%d" y="19" fill="#1f2733" font-size="14" font-weight="700">%s</text>' % (padL, title))
    o.append('<text x="%d" y="34" fill="#9aa6b2" font-size="10">单位：%s · 样本 %d 周 · %s ~ %s · 数据源：中远海控_SSE周报数据.xlsx · SCFI&CCFI</text>' % (padL, unit, n, labels[0], labels[-1]))
    for g in range(5):
        val = ylo + (yhi - ylo) * g / 4
        gy = Y(val)
        o.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="#eef2f6" stroke-width="1"/>' % (xs, gy, xf, gy))
        o.append('<text x="%d" y="%.1f" fill="#7a8694" font-size="10" text-anchor="end">%s</text>' % (xs - 6, gy + 3.5, _fmt_axis(val)))
    o.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="#c3ccd6" stroke-width="1"/>' % (xs, yf, xf, yf))
    xstep = max(1, math.ceil(n / 8))
    for i, lb in enumerate(labels):
        if i % xstep == 0 or i == n - 1:
            o.append('<line x1="%.1f" y1="%d" x2="%.1f" y2="%.1f" stroke="#eef2f6" stroke-width="1"/>' % (X(i), ys, X(i), yf))
            o.append('<text x="%.1f" y="%d" fill="#7a8694" font-size="9.5" text-anchor="middle">%s</text>' % (X(i), H - 16, lb[5:]))
    d = ""
    for i, v in enumerate(values):
        if v is None: continue
        d += ("L" if d else "M") + "%.1f %.1f " % (X(i), Y(v))
    if d:
        o.append('<path d="%s" fill="none" stroke="%s" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>' % (d, color))
    for i, v in enumerate(values):
        if v is None: continue
        o.append('<circle cx="%.1f" cy="%.1f" r="2.6" fill="%s"/>' % (X(i), Y(v), color))
    last_i = n - 1
    lv = values[last_i]
    if lv is not None:
        o.append('<text x="%.1f" y="%.1f" fill="%s" font-size="11" font-weight="700" text-anchor="end">%.2f</text>' % (X(last_i) - 4, Y(lv) - 8, color, lv))
    imax = max(range(n), key=lambda i: values[i] if values[i] is not None else -1e18)
    if imax != last_i:
        o.append('<text x="%.1f" y="%.1f" fill="#1f2733" font-size="10" text-anchor="middle">%.2f</text>' % (X(imax), Y(values[imax]) - 8, values[imax]))
    o.append('</svg>')
    return "".join(o)

def make_weekly_multi_svg(title, unit, labels, series, colors, vfmt=None, W=780, H=310,
                          source="Drewry 周报（WCI &amp; CST）"):
    """周度折线（1~N 序列）：稀疏 x 标签、顶部图例含末值、None 处断线、单序列标末点。

    source 可覆盖副标题中的数据源名称（Alphaliner 快照图传入其表名）。
    """
    if vfmt is None:
        vfmt = lambda v: f"{v:,.0f}"
    padL, padR, padT, padB = 64, 18, 58, 42
    plotW = W - padL - padR; plotH = H - padT - padB
    xs, xf = padL, W - padR; ys, yf = padT, H - padB
    allv = [v for _, vals in series for v in vals if isinstance(v, (int, float))]
    if not allv: return ""
    vmax, vmin = max(allv), min(allv)
    span = (vmax - vmin) or 1
    ylo = max(0.0, vmin - span * 0.15) if vmin >= 0 else vmin - span * 0.15
    yhi = vmax + span * 0.15
    if yhi == ylo: yhi = ylo + 1
    n = len(labels)
    def X(i): return xs + (plotW * (i / (n - 1)) if n > 1 else plotW / 2)
    def Y(v): return ys + plotH * (1 - (v - ylo) / (yhi - ylo))
    o = ['<svg viewBox="0 0 %d %d" xmlns="http://www.w3.org/2000/svg" font-family="-apple-system,Segoe UI,Microsoft YaHei,sans-serif">' % (W, H)]
    o.append('<rect x="0" y="0" width="%d" height="%d" fill="#ffffff"/>' % (W, H))
    o.append('<text x="%d" y="19" fill="#1f2733" font-size="14" font-weight="700">%s</text>' % (padL, title))
    o.append('<text x="%d" y="34" fill="#9aa6b2" font-size="10">单位：%s · 样本 %d 期 · %s ~ %s · 数据源：%s</text>' % (padL, unit, n, labels[0], labels[-1], source))
    step = min(190, plotW // max(1, len(series)))
    for si, (nm, vals) in enumerate(series):
        lx = padL + si * step
        o.append('<circle cx="%.1f" cy="46" r="4" fill="%s"/>' % (lx, colors[si]))
        lv = _dw_last(vals)
        txt = nm + (" " + vfmt(lv) if lv is not None else "")
        o.append('<text x="%.1f" y="50" fill="#1f2733" font-size="10.5">%s</text>' % (lx + 8, txt))
    for g in range(6):
        val = ylo + (yhi - ylo) * g / 5; gy = Y(val)
        o.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="#eef2f6" stroke-width="1"/>' % (xs, gy, xf, gy))
        o.append('<text x="%d" y="%.1f" fill="#7a8694" font-size="10" text-anchor="end">%s</text>' % (xs - 6, gy + 3.5, vfmt(val)))
    o.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="#c3ccd6" stroke-width="1"/>' % (xs, yf, xf, yf))
    xstep = max(1, math.ceil(n / 8))
    for i, lb in enumerate(labels):
        if i % xstep == 0 or i == n - 1:
            o.append('<line x1="%.1f" y1="%d" x2="%.1f" y2="%.1f" stroke="#f1f4f7" stroke-width="1"/>' % (X(i), ys, X(i), yf))
            o.append('<text x="%.1f" y="%d" fill="#7a8694" font-size="9.5" text-anchor="middle">%s</text>' % (X(i), H - 16, str(lb)[5:]))
    for si, (nm, vals) in enumerate(series):
        c = colors[si]; d = ""; open_seg = False
        for i, v in enumerate(vals):
            if v is None:
                open_seg = False; continue
            d += ("L" if open_seg else "M") + "%.1f %.1f " % (X(i), Y(v))
            open_seg = True
        if d:
            o.append('<path d="%s" fill="none" stroke="%s" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"/>' % (d, c))
        for i, v in enumerate(vals):
            if v is None: continue
            o.append('<circle cx="%.1f" cy="%.1f" r="2.4" fill="%s"/>' % (X(i), Y(v), c))
        if len(series) == 1:
            lv = _dw_last(vals)
            if lv is not None:
                o.append('<text x="%.1f" y="%.1f" fill="%s" font-size="11" font-weight="700" text-anchor="end">%s</text>' % (X(n - 1) - 4, Y(lv) - 9, c, vfmt(lv)))
    o.append('</svg>')
    return "".join(o)

def make_util_svg(title, labels, values, color, W=780, H=300):
    """舱位利用率（定性三档，周度）阶梯图：3=紧张 / 2=平衡 / 1=宽松，None 处断开。
    无公开周度数值源，故不画百分比、只画档位，避免给出虚假精度。"""
    padL, padR, padT, padB = 86, 18, 40, 42
    plotW = W - padL - padR; plotH = H - padT - padB
    xs, xf = padL, W - padR; ys, yf = padT, H - padB
    n = len(values)
    if n == 0: return ""
    ylo, yhi = 0.55, 3.45
    def X(i): return xs + (plotW * (i / (n - 1)) if n > 1 else plotW / 2)
    def Y(v): return ys + plotH * (1 - (v - ylo) / (yhi - ylo))
    LV = [(1, "宽松"), (2, "平衡"), (3, "紧张")]
    o = ['<svg viewBox="0 0 %d %d" xmlns="http://www.w3.org/2000/svg" font-family="-apple-system,Segoe UI,Microsoft YaHei,sans-serif">' % (W, H)]
    o.append('<rect x="0" y="0" width="%d" height="%d" fill="#ffffff"/>' % (W, H))
    o.append('<text x="%d" y="19" fill="#1f2733" font-size="14" font-weight="700">%s</text>' % (padL, title))
    o.append('<text x="%d" y="34" fill="#9aa6b2" font-size="10">定性分档（周报正文口径）· 样本 %d 周 · %s ~ %s · 数据源：中远海控_SSE周报数据.xlsx · 舱位利用率</text>' % (padL, n, labels[0], labels[-1]))
    for lv, name in LV:
        gy = Y(lv)
        o.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="#eef2f6" stroke-width="1"/>' % (xs, gy, xf, gy))
        o.append('<text x="%d" y="%.1f" fill="#7a8694" font-size="10" text-anchor="end">%s</text>' % (xs - 8, gy + 3.5, name))
    o.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="#c3ccd6" stroke-width="1"/>' % (xs, yf, xf, yf))
    xstep = max(1, math.ceil(n / 8))
    for i, lb in enumerate(labels):
        if i % xstep == 0 or i == n - 1:
            o.append('<text x="%.1f" y="%d" fill="#7a8694" font-size="9.5" text-anchor="middle">%s</text>' % (X(i), H - 16, str(lb)[5:]))
    segs, cur = [], []
    for i, v in enumerate(values):
        if v is None:
            if cur: segs.append(cur); cur = []
        else:
            cur.append((i, v))
    if cur: segs.append(cur)
    for sg in segs:
        d = ""
        for k, (i, v) in enumerate(sg):
            if k == 0:
                d += "M%.1f %.1f " % (X(i), Y(v))
            else:
                pi, pv = sg[k - 1]
                d += "L%.1f %.1f L%.1f %.1f " % (X(i), Y(pv), X(i), Y(v))
        o.append('<path d="%s" fill="none" stroke="%s" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>' % (d, color))
        for i, v in sg:
            o.append('<circle cx="%.1f" cy="%.1f" r="2.4" fill="%s"/>' % (X(i), Y(v), color))
    tail_none = 0
    for v in reversed(values):
        if v is None: tail_none += 1
        else: break
    if tail_none:
        o.append('<text x="%d" y="%d" fill="#b9c2cc" font-size="9.5" text-anchor="end">末 %d 周周报未披露</text>' % (xf, yf - 6, tail_none))
    last = next(((i, v) for i, v in reversed(list(enumerate(values))) if v is not None), None)
    if last:
        i, v = last
        o.append('<text x="%.1f" y="%.1f" fill="%s" font-size="11" font-weight="700" text-anchor="end">%s</text>' % (X(i) - 4, Y(v) - 9, color, {3:"紧张",2:"平衡",1:"宽松"}[v]))
    o.append('</svg>')
    return "".join(o)

def make_theta_svg(title, unit, labels, values, color, ylo=0.7, yhi=2.1, band=None, W=780, H=300):
    """SCFI/CCFI 即期溢价倍数（周度）：固定 y 轴 + 5–95% 分位带 + 最新/峰值标注。
    labels 跨多年时 x 轴自动切到「年-月」稀疏标注。"""
    padL, padR, padT, padB = 54, 18, 40, 42
    plotW = W - padL - padR; plotH = H - padT - padB
    xs, xf = padL, W - padR; ys, yf = padT, H - padB
    vs = [v for v in values if isinstance(v, (int, float))]
    if not vs: return ""
    n = len(values)
    def X(i): return xs + (plotW * (i / (n - 1)) if n > 1 else plotW / 2)
    def Y(v): return ys + plotH * (1 - (v - ylo) / (yhi - ylo))
    multi = bool(labels and labels[0][:4] != labels[-1][:4])
    o = ['<svg viewBox="0 0 %d %d" xmlns="http://www.w3.org/2000/svg" font-family="-apple-system,Segoe UI,Microsoft YaHei,sans-serif">' % (W, H)]
    o.append('<rect x="0" y="0" width="%d" height="%d" fill="#ffffff"/>' % (W, H))
    o.append('<text x="%d" y="19" fill="#1f2733" font-size="14" font-weight="700">%s</text>' % (padL, title))
    o.append('<text x="%d" y="34" fill="#9aa6b2" font-size="10">单位：%s · 样本 %d 周 · %s ~ %s · 数据源：中远海控_SSE周报数据.xlsx＋运价指数_周度_2021-2025.csv</text>' % (padL, unit, n, labels[0], labels[-1]))
    T = 7
    for g in range(T + 1):
        val = ylo + (yhi - ylo) * g / T
        gy = Y(val)
        o.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="#eef2f6" stroke-width="1"/>' % (xs, gy, xf, gy))
        o.append('<text x="%d" y="%.1f" fill="#7a8694" font-size="10" text-anchor="end">%.1f</text>' % (xs - 6, gy + 3.5, val))
    o.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="#c3ccd6" stroke-width="1"/>' % (xs, yf, xf, yf))
    if band and band[0] is not None and band[1] is not None:
        y_top, y_bot = Y(band[1]), Y(band[0])
        o.append('<rect x="%d" y="%.1f" width="%d" height="%.1f" fill="%s" opacity="0.10"/>' % (xs, y_top, plotW, y_bot - y_top, color))
        for bv in band:
            o.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="%s" stroke-width="1" stroke-dasharray="4 3" opacity="0.55"/>' % (xs, Y(bv), xf, Y(bv), color))
        o.append('<text x="%d" y="%.1f" fill="%s" font-size="9.5" text-anchor="start">95%% 分位 %.2f</text>' % (xs + 3, Y(band[1]) - 4, color, band[1]))
        o.append('<text x="%d" y="%.1f" fill="%s" font-size="9.5" text-anchor="start">5%% 分位 %.2f</text>' % (xs + 3, Y(band[0]) + 12, color, band[0]))
    if multi:
        _seen, idxs = set(), []
        for _i, _lb in enumerate(labels):
            _y = _lb[:4]
            if _y not in _seen:
                _seen.add(_y); idxs.append(_i)
        if len(idxs) < 3:
            step = max(1, n // 6)
            idxs = list(range(0, n, step))
        if idxs[-1] != n - 1:
            idxs.append(n - 1)
    else:
        xstep = max(1, math.ceil(n / 8))
        idxs = [i for i in range(n) if i % xstep == 0 or i == n - 1]
    for i in idxs:
        lb = labels[i]
        txt = (lb[2:4] + "-" + lb[5:7]) if multi else lb[5:]
        o.append('<line x1="%.1f" y1="%d" x2="%.1f" y2="%.1f" stroke="#eef2f6" stroke-width="1"/>' % (X(i), ys, X(i), yf))
        o.append('<text x="%.1f" y="%d" fill="#7a8694" font-size="9.5" text-anchor="middle">%s</text>' % (X(i), H - 16, txt))
    d = ""
    for i, v in enumerate(values):
        if v is None: continue
        d += ("L" if d else "M") + "%.1f %.1f " % (X(i), Y(v))
    if d:
        o.append('<path d="%s" fill="none" stroke="%s" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/>' % (d, color))
    if not multi:
        for i, v in enumerate(values):
            if v is None: continue
            o.append('<circle cx="%.1f" cy="%.1f" r="2.4" fill="%s"/>' % (X(i), Y(v), color))
    vals_idx = [(i, v) for i, v in enumerate(values) if v is not None]
    imax = max(vals_idx, key=lambda t: t[1])
    if imax[0] != n - 1:
        _py = Y(imax[1]) - 8
        _px, _anchor = X(imax[0]), "middle"
        if _py < ys + 12:
            _py, _px, _anchor = Y(imax[1]) + 16, X(imax[0]) + 6, "start"
        o.append('<text x="%.1f" y="%.1f" fill="#7a8694" font-size="10" text-anchor="%s">峰值 %.2f</text>' % (_px, _py, _anchor, imax[1]))
    i_last, v_last = vals_idx[-1]
    o.append('<text x="%.1f" y="%.1f" fill="%s" font-size="11" font-weight="700" text-anchor="end">%.2f</text>' % (X(i_last) - 2, Y(v_last) - 8, color, v_last))
    o.append('</svg>')
    return "".join(o)

def make_demand_yoy_svg(dates, series, ylo=-0.20, yhi=0.30, W=780, H=340):
    """分区域出口同比增速（月频）多线 SVG（浅色主题，复刻 matplotlib 原图：4 色折线、零基准、顶部横排图例、x 轴月份标签斜排）。"""
    padL, padR, padT, padB = 52, 18, 40, 90
    plotW = W - padL - padR; plotH = H - padT - padB
    xs, xf = padL, W - padR; ys, yf = padT, H - padB
    n = len(dates)
    if n == 0: return ""
    def X(i): return xs + (plotW * (i / (n - 1)) if n > 1 else plotW / 2)
    def Y(v): return ys + plotH * (1 - (v - ylo) / (yhi - ylo))
    def yfmt(v): return "0%" if abs(v) < 1e-9 else "%+.0f%%" % (v * 100)
    o = ['<svg viewBox="0 0 %d %d" xmlns="http://www.w3.org/2000/svg" font-family="-apple-system,Segoe UI,Microsoft YaHei,sans-serif">' % (W, H)]
    o.append('<rect x="0" y="0" width="%d" height="%d" fill="#ffffff"/>' % (W, H))
    o.append('<text x="%d" y="19" fill="#1f2733" font-size="14" font-weight="700">分区域出口同比增速（月频）</text>' % padL)
    T = 5
    for g in range(T + 1):
        val = ylo + (yhi - ylo) * g / T
        gy = Y(val)
        o.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="#eef2f6" stroke-width="1"/>' % (xs, gy, xf, gy))
        o.append('<text x="%d" y="%.1f" fill="#7a8694" font-size="10" text-anchor="end">%s</text>' % (xs - 6, gy + 3.5, yfmt(val)))
    o.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="#c3ccd6" stroke-width="1"/>' % (xs, yf, xf, yf))
    o.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="#bbb" stroke-width="0.8"/>' % (xs, Y(0), xf, Y(0)))
    # x 轴月份标签（斜排，复刻 matplotlib rotation=40 ha=right；整体上移避免底部裁剪）
    yBot = H - 28
    for i, lb in enumerate(dates):
        o.append('<text x="%.1f" y="%d" transform="rotate(-40 %.1f %d)" fill="#1f2733" font-size="8" text-anchor="end">%s</text>' % (X(i), yBot, X(i), yBot, lb))
    # 4 条折线（无逐点标记，与原图一致）
    for vals, col, lab in series:
        d = ""
        for i, v in enumerate(vals):
            if v is None: continue
            d += ("L" if d else "M") + "%.1f %.1f " % (X(i), Y(v))
        if d:
            o.append('<path d="%s" fill="none" stroke="%s" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>' % (d, col))
    # 顶部横排图例
    ly = ys + 13
    lx = xs + 2
    for vals, col, lab in series:
        o.append('<line x1="%d" y1="%d" x2="%d" y2="%d" stroke="%s" stroke-width="1.8"/>' % (lx, ly, lx + 16, ly, col))
        o.append('<text x="%d" y="%d" fill="#1f2733" font-size="9">%s</text>' % (lx + 21, ly + 3, lab))
        lx += 70
    o.append('</svg>')
    return "".join(o)

def make_fin_svg(key, title, unit, a_lbl, a_val, q_lbl, q_val, color, avfmt, qvfmt, has_q=True, W=780, H=320, view="annual"):
    """财务单指标 SVG：年度视图(view='annual') 或 季度视图(view='quarterly') 单图，浅色主题。
    has_q=False 时季度视图显示占位文字（该指标仅披露年度数据）。"""
    padL, padR, padT, padB = 54, 16, 40, 42
    plotW = W - padL - padR; plotH = H - padT - padB
    xs, xf = padL, W - padR; ys, yf = padT, H - padB
    o = ['<svg viewBox="0 0 %d %d" xmlns="http://www.w3.org/2000/svg" font-family="-apple-system,Segoe UI,Microsoft YaHei,sans-serif">' % (W, H)]
    o.append('<rect x="0" y="0" width="%d" height="%d" fill="#ffffff"/>' % (W, H))
    o.append('<text x="%d" y="20" fill="#1f2733" font-size="14" font-weight="700">%s</text>' % (padL, title))
    if view == "annual":
        sub = '单位：%s · 数据源：中远海控_财报核心数据.xlsx · 年度核心数据' % unit
    else:
        sub = '单位：%s · 数据源：中远海控_财报核心数据.xlsx · 季度核心数据 · 当季单季还原' % unit
    o.append('<text x="%d" y="35" fill="#9aa6b2" font-size="10">%s</text>' % (padL, sub))

    def _draw(gid, gcls, labels, vals, vfmt, xq):
        g = ['<g class="%s" id="%s">' % (gcls, gid)]
        vs = [v for v in vals if isinstance(v, (int, float))]
        if not vs:
            g.append('<text x="%d" y="%d" fill="#9aa6b2" font-size="12" text-anchor="middle">无数据</text>' % (W // 2, (ys + yf) // 2)); g.append('</g>'); return g
        vmax, vmin = max(vs), min(vs)
        span = (vmax - vmin) or 1
        ylo = vmin - span * 0.15; yhi = vmax + span * 0.15
        if ylo == yhi: ylo = yhi - 1; yhi = yhi + 1
        n = len(vals)
        def X(i): return xs + plotW * (i / (n - 1) if n > 1 else 0.5)
        def Y(v): return ys + plotH * (1 - (v - ylo) / (yhi - ylo))
        for t in range(6):
            val = ylo + (yhi - ylo) * t / 5; gy = Y(val)
            g.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="#eef2f6" stroke-width="1"/>' % (xs, gy, xf, gy))
            g.append('<text x="%d" y="%.1f" fill="#7a8694" font-size="9" text-anchor="end">%s</text>' % (xs - 6, gy + 3.2, vfmt(val)))
        g.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="#c3ccd6" stroke-width="1"/>' % (xs, yf, xf, yf))
        if xq:
            for i, lb in enumerate(labels):
                if lb.endswith("Q1"):
                    gx = X(i)
                    g.append('<line x1="%.1f" y1="%d" x2="%.1f" y2="%d" stroke="#f1f4f7" stroke-width="1"/>' % (gx, ys, gx, yf))
                    g.append('<text x="%.1f" y="%d" fill="#7a8694" font-size="8.5" text-anchor="middle">%s</text>' % (gx, H - 16, lb[:4]))
            gx = X(n - 1)
            g.append('<text x="%.1f" y="%d" fill="#7a8694" font-size="8.5" text-anchor="middle">%s</text>' % (gx, H - 16, labels[-1][:4]))
        else:
            for i, lb in enumerate(labels):
                gx = X(i)
                g.append('<line x1="%.1f" y1="%d" x2="%.1f" y2="%d" stroke="#eef2f6" stroke-width="1"/>' % (gx, ys, gx, yf))
                g.append('<text x="%.1f" y="%d" fill="#7a8694" font-size="9" text-anchor="middle">%s</text>' % (gx, H - 16, lb))
        d = ""
        for i, v in enumerate(vals):
            if v is None: continue
            d += ("L" if d else "M") + "%.1f %.1f " % (X(i), Y(v))
        if d: g.append('<path d="%s" fill="none" stroke="%s" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>' % (d, color))
        for i, v in enumerate(vals):
            if v is None: continue
            g.append('<circle cx="%.1f" cy="%.1f" r="2.8" fill="%s"/>' % (X(i), Y(v), color))
            if (not xq) or labels[i].endswith("Q1") or i == n - 1:
                if xq and i == n - 1 and not labels[i].endswith("Q1"):
                    g.append('<text x="%.1f" y="%.1f" fill="%s" font-size="8.5" text-anchor="end">%s</text>' % (X(i) - 2, Y(v) - 7, color, vfmt(v)))
                else:
                    g.append('<text x="%.1f" y="%.1f" fill="%s" font-size="8.5" text-anchor="middle">%s</text>' % (X(i), Y(v) - 7, color, vfmt(v)))
        g.append('</g>')
        return g

    if view == "annual":
        o += _draw("%s-annual" % key, "fin-a", a_lbl, a_val, avfmt, False)
    else:
        if has_q:
            o += _draw("%s-q" % key, "fin-q", q_lbl, q_val, qvfmt, True)
        else:
            o.append('<g class="fin-q" id="%s-q">' % key)
            o.append('<text x="%d" y="%d" fill="#9aa6b2" font-size="13" text-anchor="middle">该指标仅披露年度数据</text>' % (W // 2, (ys + yf) // 2))
            o.append('</g>')
    o.append('</svg>')
    return "".join(o)

def make_multi_line_svg(title, unit, labels, series, colors, vfmt=None, W=780, H=330,
                        src_note=None, ptype="年", hline=None, xstep=1):
    """多序列折线 SVG（浅色主题，顶部图例、自动 y 轴、网格、可选参考横线）。
    series=[(name, values), ...] 与 colors 等长；hline=(value, label) 如 PMI 荣枯线 (50,"荣枯线 50")。
    xstep>1 时隔点标注 x 轴（季度序列避免 23 个标签重叠），始终保留首末点。
    多序列不画逐点数值标签（避免拥挤），由 y 轴刻度 + 图例 + 底部数据表读取。"""
    if vfmt is None: vfmt=lambda v:f"{v:.1f}"
    if src_note is None: src_note = "中远海控_宏观与政策环境数据.xlsx"
    padL, padR, padT, padB = 54, 18, 60, 48
    plotW = W - padL - padR; plotH = H - padT - padB
    xs, xf = padL, W - padR; ys, yf = padT, H - padB
    allv = [v for _, vals in series for v in vals if isinstance(v, (int, float))]
    if not allv: return ""
    n = len(labels)
    vmax, vmin = max(allv), min(allv)
    if hline is not None:
        vmax = max(vmax, hline[0]); vmin = min(vmin, hline[0])
    span = (vmax - vmin) or 1
    ylo = vmin - span * 0.12; yhi = vmax + span * 0.12
    if ylo == yhi: ylo -= 1; yhi += 1
    def X(i): return xs + (plotW * (i / (n - 1)) if n > 1 else plotW / 2)
    def Y(v): return ys + plotH * (1 - (v - ylo) / (yhi - ylo))
    o = ['<svg viewBox="0 0 %d %d" xmlns="http://www.w3.org/2000/svg" font-family="-apple-system,Segoe UI,Microsoft YaHei,sans-serif">' % (W, H)]
    o.append('<rect x="0" y="0" width="%d" height="%d" fill="#ffffff"/>' % (W, H))
    o.append('<text x="%d" y="19" fill="#1f2733" font-size="14" font-weight="700">%s</text>' % (padL, title))
    if src_note:
        o.append('<text x="%d" y="34" fill="#9aa6b2" font-size="10">单位：%s · 样本 %d %s · %s ~ %s · 数据源：%s</text>' % (padL, unit, n, ptype, labels[0], labels[-1], src_note))
    # 图例（顶部一行）
    step = min(170, plotW // max(1, len(series)))
    for i, (nm, _) in enumerate(series):
        lx = padL + i * step
        o.append('<circle cx="%.1f" cy="45" r="4" fill="%s"/>' % (lx, colors[i]))
        o.append('<text x="%.1f" y="49" fill="#1f2733" font-size="10.5">%s</text>' % (lx + 8, nm))
    # 横向网格 + y 刻度
    T = 5
    for g in range(T + 1):
        val = ylo + (yhi - ylo) * g / T; gy = Y(val)
        o.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="#eef2f6" stroke-width="1"/>' % (xs, gy, xf, gy))
        o.append('<text x="%d" y="%.1f" fill="#7a8694" font-size="10" text-anchor="end">%s</text>' % (xs - 6, gy + 3.5, vfmt(val)))
    o.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="#c3ccd6" stroke-width="1"/>' % (xs, yf, xf, yf))
    # 参考横线（如 PMI 荣枯线 50）
    if hline is not None:
        gy = Y(hline[0])
        o.append('<line x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f" stroke="#9aa6b2" stroke-width="1" stroke-dasharray="4 3"/>' % (xs, gy, xf, gy))
        if len(hline) > 1 and hline[1]:
            o.append('<text x="%d" y="%.1f" fill="#7a8694" font-size="9.5" text-anchor="end">%s</text>' % (xf - 2, gy - 4, hline[1]))
    # 纵向网格 + x 标签
    for i, lbx in enumerate(labels):
        if xstep > 1 and i % xstep and i != n - 1 and i != 0:
            continue
        anchor = "start" if i == 0 else ("end" if i == n - 1 else "middle")
        lx = X(i) + (4 if i == 0 else (-4 if i == n - 1 else 0))
        o.append('<line x1="%.1f" y1="%d" x2="%.1f" y2="%d" stroke="#eef2f6" stroke-width="1"/>' % (X(i), ys, X(i), yf))
        o.append('<text x="%.1f" y="%d" fill="#7a8694" font-size="8.5" text-anchor="%s">%s</text>' % (lx, H - 16, anchor, lbx))
    # 数据线 + 数据点
    for idx, (nm, vals) in enumerate(series):
        c = colors[idx]; d = ""
        for i, v in enumerate(vals):
            if v is None: continue
            d += ("L" if d else "M") + "%.1f %.1f " % (X(i), Y(v))
        if d:
            o.append('<path d="%s" fill="none" stroke="%s" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"/>' % (d, c))
        for i, v in enumerate(vals):
            if v is None: continue
            o.append('<circle cx="%.1f" cy="%.1f" r="2.6" fill="%s"/>' % (X(i), Y(v), c))
    # 单序列标末值（多序列靠图例读数，避免拥挤）
    if len(series) == 1:
        _lv = next((v for v in reversed(series[0][1]) if v is not None), None)
        if _lv is not None:
            o.append('<text x="%.1f" y="%.1f" fill="%s" font-size="11" font-weight="700" text-anchor="end">%s</text>'
                     % (X(n - 1) - 4, Y(_lv) - 9, colors[0], vfmt(_lv)))
    o.append('</svg>')
    return "".join(o)

def _nice_step(span, target=5):
    """选一个"好看"的坐标间隔，使 span/间隔 ≈ target（取 1/2/2.5/5/10 ×10^k 中最接近者）。"""
    if span <= 0:
        return 1.0
    raw = span / float(target)
    mag = 1.0
    while mag * 10 <= raw:
        mag *= 10
    return min((1, 2, 2.5, 5, 10), key=lambda m: abs(m * mag - raw)) * mag

def _fmt_signed_pct(v, d=1):
    """同比标注：带正负号，如 +9.8% / -4.4%（涨=红、跌=绿在上层调用处着色）。"""
    return "%+.{0}f%%".format(d) % (v * 100)

def make_monthly_yoy_svg(title, unit, labels, values, color_now, color_prev="#9aa6b2", y_lo=None, y_hi=None, yoy=None, W=780, H=300, note=True):
    """月度对比折线图：按年分组，每年一条线，x 轴固定为 1–12 月。
    y_lo / y_hi 可同时指定以收紧纵轴区间（如 2500–3300）放大数据带；
    若指定的区间装不下数据，会自动向外扩展，保证所有点都在画布内。
    yoy 传入与 labels 对齐的同比序列（小数比例）时，会在每个数据点旁直接标注同比%，
    不新增线条；最新年标在点的上方，往年标在点的下方，末点下移让位给年末标签。"""
    padL, padR, padT, padB = 54, 18, 56, 42
    plotW = W - padL - padR
    plotH = H - padT - padB
    xs, xf = padL, W - padR
    ys, yf = padT, H - padB
    groups = {}
    for lb, v in zip(labels, values):
        if v is None: continue
        try:
            yy = int(str(lb)[:4]); mm = int(str(lb)[5:7])
        except (ValueError, IndexError):
            continue
        groups.setdefault(yy, {})[mm] = v
    # 同比标注映射 (年, 月) -> 同比(小数比例)
    yoy_map = {}
    if yoy:
        for lb, v in zip(labels, yoy):
            if v is None: continue
            try:
                yy = int(str(lb)[:4]); mm = int(str(lb)[5:7])
            except (ValueError, IndexError):
                continue
            yoy_map[(yy, mm)] = v
    if not groups: return ""
    years = sorted(groups.keys())
    ymax = max(years)
    vs = [v for g in groups.values() for v in g.values() if isinstance(v, (int, float))]
    vmax, vmin = max(vs), min(vs)
    ylo = float(y_lo) if y_lo is not None else (0.0 if vmin >= 0 else vmin * 1.02)
    yhi = float(y_hi) if y_hi is not None else float(_nice_ceil(vmax))
    # 安全兜底：区间必须完整包含数据，否则向外扩展
    if yhi <= vmax: yhi = float(_nice_ceil(vmax))
    if ylo > vmin:  ylo = vmin * 0.98 if vmin > 0 else vmin * 1.02
    if yhi == ylo: yhi = ylo + 1
    def X(m): return xs + plotW * ((m - 1) / 11.0)
    def Y(v): return ys + plotH * (1 - (v - ylo) / (yhi - ylo))
    o = ['<svg viewBox="0 0 %d %d" xmlns="http://www.w3.org/2000/svg" font-family="-apple-system,Segoe UI,Microsoft YaHei,sans-serif">' % (W, H)]
    o.append('<rect x="0" y="0" width="%d" height="%d" fill="#ffffff"/>' % (W, H))
    o.append('<text x="%d" y="19" fill="#1f2733" font-size="14" font-weight="700">%s</text>' % (padL, title))
    if note:
        o.append('<text x="%d" y="34" fill="#9aa6b2" font-size="10">单位：%s · 月度值（x 轴=1–12 月）%s · 数据源：中远海控_行业供需与运价数据.xlsx · 需求端-港口吞吐量&amp;出口</text>'
                 % (padL, unit, " · 点旁标注=同比%" if yoy_map else ""))
    _step = _nice_step(yhi - ylo)
    _val = ylo
    while _val <= yhi + 1e-6:
        gy = Y(_val)
        o.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="#eef2f6" stroke-width="1"/>' % (xs, gy, xf, gy))
        o.append('<text x="%d" y="%.1f" fill="#7a8694" font-size="10" text-anchor="end">%s</text>' % (xs - 6, gy + 3.5, _fmt_axis(_val)))
        _val += _step
    o.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="#c3ccd6" stroke-width="1"/>' % (xs, yf, xf, yf))
    for m in range(1, 13):
        gx = X(m)
        o.append('<line x1="%.1f" y1="%d" x2="%.1f" y2="%d" stroke="#eef2f6" stroke-width="1"/>' % (gx, ys, gx, yf))
        o.append('<text x="%.1f" y="%d" fill="#7a8694" font-size="8.5" text-anchor="middle">%d</text>' % (gx, H - 14, m))
    for yy in years:
        col = color_now if yy == ymax else color_prev
        pts = [(m, groups[yy][m]) for m in sorted(groups[yy])]
        d = ""
        for i, (m, v) in enumerate(pts):
            d += ("L" if d else "M") + "%.1f %.1f " % (X(m), Y(v))
        if d:
            o.append('<path d="%s" fill="none" stroke="%s" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>' % (d, col))
        for m, v in pts:
            o.append('<circle cx="%.1f" cy="%.1f" r="2.6" fill="%s"/>' % (X(m), Y(v), col))
        # 同比% 直接标注在点上（不新增线）：最新年标上方，往年标下方；末点一律下方，让位给年末标签；
        # 往年线的倒数第二个点也移到上方，避免与年末标签（位于其右上方）碰撞
        if yoy_map:
            last_m = pts[-1][0]
            for m, v in pts:
                g = yoy_map.get((yy, m))
                if g is None: continue
                above = (yy == ymax and m != last_m) or (yy != ymax and m == last_m - 1)
                tx = X(m) - (2 if m == 12 else 0)
                ty = Y(v) + (-8.5 if above else 13.5)
                o.append('<text x="%.1f" y="%.1f" fill="%s" font-size="8.5" font-weight="600" text-anchor="middle" '
                         'stroke="#ffffff" stroke-width="2.6" paint-order="stroke">%s</text>'
                         % (tx, ty, col, _fmt_signed_pct(g)))
        m, v = pts[-1]
        anchor = "end" if m == 12 else "middle"
        dx = X(m) - 5 if m == 12 else X(m)
        o.append('<text x="%.1f" y="%.1f" fill="%s" font-size="10" font-weight="700" text-anchor="%s">%d %s</text>' % (dx, Y(v) - 9, col, anchor, yy, _fmt_axis(v)))
    lx = padL
    for yy in years:
        col = color_now if yy == ymax else color_prev
        o.append('<circle cx="%d" cy="%d" r="3.2" fill="%s"/>' % (lx, 47, col))
        o.append('<text x="%d" y="%d" fill="#1f2733" font-size="10">%d</text>' % (lx + 8, 50, yy))
        lx += 42
    o.append('</svg>')
    return "".join(o)

def make_qvol_svg(dates, yoy, vol, W=780, H=390):
    """季度航运货运量组合图（复刻 matplotlib 原图）：左轴 货运量同比% 柱状（红涨绿跌 alpha0.2），
    右轴 单季货运量(万TEU) 红色折线（圆点+值标签），x 轴季度标签竖排，双轴标题，双图例。"""
    C_RED="#c8102e"; C_GRN="#2e9e6b"
    padL, padR, padT, padB = 50, 50, 42, 58
    plotW = W - padL - padR; plotH = H - padT - padB
    xs, xf = padL, W - padR; ys, yf = padT, H - padB
    n = len(dates)
    if n == 0: return ""
    yv = [v for v in yoy if isinstance(v,(int,float))]
    ylo_y = min(0.0, min(yv)); yhi_y = max(0.0, max(yv)); span = (yhi_y - ylo_y) or 1
    ylo_y -= span*0.12; yhi_y += span*0.12
    vmin, vmax = min(vol), max(vol)
    ylo_v = vmin*0.92; yhi_v = vmax*1.08   # 与原 matplotlib twinx ylim 一致
    def Xc(i): return xs + plotW*(i+0.5)/n
    def Yy(v): return ys + plotH*(1-(v-ylo_y)/(yhi_y-ylo_y))
    def Yv(v): return ys + plotH*(1-(v-ylo_v)/(yhi_v-ylo_v))
    bar_w = 0.6*plotW/n
    o=['<svg viewBox="0 0 %d %d" xmlns="http://www.w3.org/2000/svg" font-family="-apple-system,Segoe UI,Microsoft YaHei,sans-serif">'%(W,H)]
    o.append('<rect x="0" y="0" width="%d" height="%d" fill="#ffffff"/>'%(W,H))
    o.append('<text x="%d" y="22" fill="#1f2733" font-size="14" font-weight="700">季度航运货运量（单季，%s–%s）</text>'%(padL, dates[0], dates[-1]))
    # 水平网格（5 段）+ 左轴(同比%)刻度 + 右轴(万TEU)刻度（同一像素行）
    T=5
    for g in range(T+1):
        gy = ys + plotH*g/T
        o.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="#eef2f6" stroke-width="1"/>'%(xs,gy,xf,gy))
        vy = ylo_y + (yhi_y-ylo_y)*g/T
        o.append('<text x="%d" y="%.1f" fill="#7a8694" font-size="9" text-anchor="end">%s</text>'%(xs-6, gy+3, ("%+.0f%%"%(vy*100)) ))
        vv = ylo_v + (yhi_v-ylo_v)*g/T
        o.append('<text x="%d" y="%.1f" fill="%s" font-size="9" text-anchor="start">%s</text>'%(xf+6, gy+3, C_RED, ("%d"%round(vv))))
    # x 轴线
    o.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="#c3ccd6" stroke-width="1"/>'%(xs,yf,xf,yf))
    # 零基准线（灰）
    o.append('<line x1="%d" y1="%.1f" x2="%d" y2="%.1f" stroke="#bbb" stroke-width="0.8"/>'%(xs,Yy(0),xf,Yy(0)))
    # 柱状（同比%，红涨绿跌 alpha0.2）
    for i,v in enumerate(yoy):
        cx=Xc(i); col=C_RED if v>=0 else C_GRN
        y0=Yy(0); y1=Yy(v); top=min(y0,y1); h=abs(y1-y0)
        o.append('<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" fill="%s" fill-opacity="0.20"/>'%(cx-bar_w/2, top, bar_w, h, col))
    # 折线（万TEU，红，圆点+值标签）
    d=""
    for i,v in enumerate(vol):
        d+=("L" if d else "M")+"%.1f %.1f "%(Xc(i),Yv(v))
    o.append('<path d="%s" fill="none" stroke="%s" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"/>'%(d,C_RED))
    for i,v in enumerate(vol):
        o.append('<circle cx="%.1f" cy="%.1f" r="2.4" fill="%s"/>'%(Xc(i),Yv(v),C_RED))
        o.append('<text x="%.1f" y="%.1f" fill="%s" font-size="7" text-anchor="middle">%d</text>'%(Xc(i),Yv(v)-5,C_RED,round(v)))
    # x 轴季度标签（竖排）
    yBot=H-14
    for i,lb in enumerate(dates):
        cx=Xc(i)
        o.append('<text x="%.1f" y="%d" transform="rotate(-90 %.1f %d)" fill="#1f2733" font-size="6.5" text-anchor="start">%s</text>'%(cx,yBot,cx,yBot,lb))
    # 双轴标题
    cy=(ys+yf)/2
    o.append('<text x="%d" y="%.1f" transform="rotate(-90 %d %.1f)" fill="#7a8694" font-size="10" text-anchor="middle">货运量同比 %%</text>'%(15,cy,15,cy))
    o.append('<text x="%d" y="%.1f" transform="rotate(-90 %d %.1f)" fill="%s" font-size="10" text-anchor="middle">单季货运量(万TEU)</text>'%(W-12,cy,W-12,cy,C_RED))
    # 图例：左=柱状(同比%)，右=折线(万TEU)
    o.append('<rect x="%d" y="%d" width="14" height="9" fill="%s" fill-opacity="0.20"/>'%(xs+6, ys+6, C_RED))
    o.append('<text x="%d" y="%d" fill="#1f2733" font-size="8">货运量同比(%%)</text>'%(xs+24, ys+13))
    lx=xf-150
    o.append('<line x1="%d" y1="%d" x2="%d" y2="%d" stroke="%s" stroke-width="1.9"/>'%(lx,ys+10,lx+16,ys+10,C_RED))
    o.append('<circle cx="%.1f" cy="%d" r="2.4" fill="%s"/>'%(lx+8,ys+10,C_RED))
    o.append('<text x="%d" y="%d" fill="#1f2733" font-size="8">单季货运量(万TEU)</text>'%(lx+22, ys+13))
    o.append('</svg>')
    return "".join(o)

# C1 运价指数：SCFI / CCFI / θ 已迁至 sse-weekly.html（2026-11-14 移除主看板图表）
# 长历史缺失（CSV 被删/损坏）时自动降级为 2026 单年、且不画分位带，避免用 40 个点冒充全历史
_LONG_OK = TH_N >= 100
_theta_title = "SCFI / CCFI 即期溢价倍数（%s 周度）" % (
    (theta_long_dates[0][:4] + "-" + theta_long_dates[-1][:4]) if _LONG_OK else "2026")
# θ 图同步移除；_theta_title / _LONG_OK 保留供卡片注解与 META 使用

# C2 五航线即期运价 / C3 舱位利用率：同步移除（明细见 sse-weekly.html 分线块）

# C4 需求：全国港口吞吐量（月度绝对值，独立 SVG；纵轴收紧到 2500–3300 以放大数据带）
CHARTS["demand_thru"] = make_monthly_yoy_svg("全国港口吞吐量（月度）", "万TEU", de_dates, thru, C_THRU, y_lo=2500, y_hi=3300, yoy=thru_y, note=False)
# C4b 需求：海关出口总额（月度，独立 SVG）
CHARTS["demand_exp"]  = make_monthly_yoy_svg("海关出口总额（月度）", "亿美元", de_dates, exp, C_EXP, note=False)

# C5 需求：分区域出口同比（内联 SVG 多线图，复刻 matplotlib）
CHARTS["demand_yoy"]=make_demand_yoy_svg(de_dates, [(exp_y,C_TY,"总出口"),(asean_y,C_ASEAN,"东盟"),(eu_y,C_EUY,"欧盟"),(us_y,C_USY,"美国")])

# C6/C7 供给与调控：卡4 已于 2026-11-14 删除（数据全部由脉搏条 + drewry/alphaliner 周报页承接），
# 对应 supply_fleet / supply_order / supply_idle / control_us / control_eu 五张图同步移除。
# dr_wci / dr_rtm / dr_blank / dr_tp 等序列仍保留：PULSE 与 __META__ 依赖。

# C8/C9 财务核心指标：7 张内联 SVG（年度+季度双视图 toggle，浅色主题，复刻原 matplotlib 双面板）
# 年度(累计) 视图
CHARTS["fin_rev"] =make_fin_svg("fin_rev","营业收入（亿元）","亿元", fin_years, fin_rev_a, fin_q_lbl, fin_rev_q, "#15616d", lambda v:f"{v:.0f}", lambda v:f"{v:.0f}", has_q=True, view="annual")
CHARTS["fin_np"]  =make_fin_svg("fin_np","归母净利润（亿元）","亿元", fin_years, fin_np_a, fin_q_lbl, fin_np_q, "#c8102e", lambda v:f"{v:.0f}", lambda v:f"{v:.0f}", has_q=True, view="annual")
CHARTS["fin_gm"]  =make_fin_svg("fin_gm","毛利率（%）","%", fin_years, fin_gm_a, fin_q_lbl, fin_gm_q, "#2e9e6b", lambda v:f"{v:.1f}%", lambda v:f"{v:.1f}%", has_q=True, view="annual")
CHARTS["fin_ocf"] =make_fin_svg("fin_ocf","经营现金流（亿元）","亿元", fin_years, fin_ocf_a, fin_q_lbl, None, "#d98a14", lambda v:f"{v:.0f}", lambda v:f"{v:.0f}", has_q=False, view="annual")
CHARTS["fin_dar"] =make_fin_svg("fin_dar","资产负债率（%）","%", fin_years, fin_dar_a, fin_q_lbl, None, "#7a8694", lambda v:f"{v:.1f}%", lambda v:f"{v:.1f}%", has_q=False, view="annual")
CHARTS["fin_roe"] =make_fin_svg("fin_roe","ROE摊薄（%）","%", fin_years, fin_roe_a, fin_q_lbl, None, "#1f7a8c", lambda v:f"{v:.1f}%", lambda v:f"{v:.1f}%", has_q=False, view="annual")
CHARTS["fin_eps"] =make_fin_svg("fin_eps","基本EPS（元）","元", fin_years, fin_eps_a, fin_q_lbl, None, "#c8102e", lambda v:f"{v:.2f}", lambda v:f"{v:.2f}", has_q=False, view="annual")
# 季度(当季单季还原) 视图
CHARTS["fin_rev_q"] =make_fin_svg("fin_rev_q","营业收入（当季，亿元）","亿元", fin_years, fin_rev_a, fin_q_lbl, fin_rev_q, "#15616d", lambda v:f"{v:.0f}", lambda v:f"{v:.0f}", has_q=True, view="quarterly")
CHARTS["fin_np_q"]  =make_fin_svg("fin_np_q","归母净利润（当季，亿元）","亿元", fin_years, fin_np_a, fin_q_lbl, fin_np_q, "#c8102e", lambda v:f"{v:.0f}", lambda v:f"{v:.0f}", has_q=True, view="quarterly")
CHARTS["fin_gm_q"]  =make_fin_svg("fin_gm_q","当季毛利率（%）","%", fin_years, fin_gm_a, fin_q_lbl, fin_gm_q, "#2e9e6b", lambda v:f"{v:.1f}%", lambda v:f"{v:.1f}%", has_q=True, view="quarterly")
# 经营现金流/资产负债率/ROE摊薄/基本EPS 无季度披露，季度图不生成（仅保留年度图）

# C10 分红：全年每股分红(柱) + 分红比例(线)
fig,ax=plt.subplots(figsize=(8.8,3.6))
x=range(len(div_years))
ax.bar(x, div_ps, color="#2e9e6b", alpha=.85, width=.55, label="全年每股分红(元)")
for i,v in enumerate(div_ps): ax.text(i, v+0.03, f"{v:.2f}", ha="center", fontsize=8, color="#2e9e6b")
ax.set_ylabel("全年每股分红(元)", color="#2e9e6b"); ax.tick_params(axis="y", colors="#2e9e6b")
ax.set_xticks(list(x)); ax.set_xticklabels(div_years)
ax2=ax.twinx()
ax2.plot(x, div_payout, color="#c8102e", lw=2.6, marker="o", ms=6, label="分红比例")
for i,v in enumerate(div_payout): ax2.text(i, v+1.2, f"{v:.0f}%", ha="center", fontsize=8, color="#c8102e")
ax2.set_ylabel("分红比例(%)", color="#c8102e"); ax2.tick_params(axis="y", colors="#c8102e")
style_ax(ax); ax.set_title("全年每股分红 & 分红比例（2021–2026）", fontsize=12, weight="bold")
l1,la1=ax.get_legend_handles_labels(); l2,la2=ax2.get_legend_handles_labels()
ax.legend(l1+l2, la1+la2, loc="upper right", frameon=False, fontsize=9)
CHARTS["dividend"]=fig_to_b64(fig)

# C11 成本结构：航线成本分项堆叠柱 + 4 个核心指标单线 SVG（年度水平值，2021–2025）
# 数据源：中远海控_财报核心数据.xlsx · 成本结构(集装箱航运业务)
_CNOTE = "中远海控_财报核心数据.xlsx · 成本结构(集装箱航运业务)"
CHARTS["cost_breakdown"] = make_stacked_bar_svg(
    "成本结构：航线成本分项（年度堆叠）", "亿元", cost_years,
    [("设备及货物运输", cost_equip), ("航程成本(含燃油)", cost_voyage),
     ("船舶成本(含租船)", cost_vessel), ("其他业务成本", cost_other)],
    ["#6ea8cd", "#f2b376", "#8cc69b", "#b39bd8"],
    vfmt=lambda v:f"{v:.0f}", ptype="年", src_note=_CNOTE)
CHARTS["cost_total"]   = make_line_svg_wide("集装箱航运业务成本", "亿元", cost_years, cost_total,   "#c8102e", vfmt=lambda v:f"{v:.0f}", ptype="年", src_note=_CNOTE)
CHARTS["cost_fuel"]    = make_line_svg_wide("燃油费估算", "亿元", cost_years, cost_fuel,    "#d98a14", vfmt=lambda v:f"{v:.1f}", ptype="年", src_note=_CNOTE)
CHARTS["cost_charter"] = make_line_svg_wide("租船费估算", "亿元", cost_years, cost_charter, "#2e9e6b", vfmt=lambda v:f"{v:.1f}", ptype="年", src_note=_CNOTE)
CHARTS["cost_perbox"]  = make_line_svg_wide("航线单箱成本", "$/TEU", cost_years, cost_perbox, "#15616d", vfmt=lambda v:f"{v:.0f}", ptype="年", src_note=_CNOTE)

# C12 航线结构占比：各航线货运量份额（100% 堆叠柱 SVG，2021–2025）
_CMAP = {"美线": "#c8102e", "欧地线": "#15616d", "近洋线": "#2e9e6b", "内贸线": "#d98a14", "其它国际": "#7a8694"}
_ROUTE_NOTE = "中远海控_货运量与航线结构数据.xlsx · 分航线箱量与收入明细"
CHARTS["routemix"] = make_pct_stacked_bar_svg(
    "航线结构占比：各航线货运量份额（年度堆叠）", ROUTE_FY, ROUTE_NAMES,
    route_vshare, [_CMAP[nm] for nm in ROUTE_NAMES], src_note="")

# C13 港口码头业务：4 个年度指标各一张内联 SVG 折线图（2021–2025，来源：财报核心数据.xlsx·港口码头业务）
_PNOTE = "中远海控_财报核心数据.xlsx · 港口码头业务"
_APNOTE = "中远海控_港口码头业务数据.xlsx · 年度港口吞吐量 (2021-)"
_SNOTE = "码头业务收入 ÷ 合并营业收入（脚本计算）"
CHARTS["port_rev"]   = make_line_svg_wide("码头业务收入", "亿元", port_years, port_rev,   "#15616d", vfmt=lambda v:f"{v:.1f}", ptype="年", src_note=_APNOTE)
CHARTS["port_gm"]    = make_line_svg_wide("码头业务毛利率", "%", port_years, port_gm,    "#c8102e", vfmt=lambda v:f"{v:.1f}", ptype="年", src_note=_PNOTE)
CHARTS["port_thru"]  = make_line_svg_wide("码头总吞吐量", "万TEU", port_years, port_thru, "#2e9e6b", vfmt=lambda v:f"{v:.0f}", ptype="年", src_note=_APNOTE)
CHARTS["port_share"] = make_line_svg_wide("码头营收占合并营收", "%", port_years, port_share, "#d98a14", vfmt=lambda v:f"{v:.1f}", ptype="年", src_note=_SNOTE)

# ---------- 维度7 宏观与政策环境：5 项核心数据（2021–2025 年度近似） ----------
# 成本驱动（指数化）: 燃油 / 租船 / EU 碳价；运力与需求（水平值）: 红海绕行 + 欧美PMI
# 数据来源：中远海控_宏观与政策环境数据.xlsx（公开数据近似：Ship&Bunker/Argus、Harper Petersen、EU ETS/EEX、ISM/HCOB PMI）
# MYEARS / m_fuel / m_charter / m_ets / m_redsea_ratio / m_redsea_absorb / m_pmi 已在文件头部由该 xlsx 读取
# 宏观与政策环境：6 项核心数据各出一张内联 SVG
# 数据源：中远海控_宏观与政策环境数据.xlsx · 宏观核心数据(年度)（2021–2025，公开数据近似，非公司披露）
_MNOTE = "中远海控_宏观与政策环境数据.xlsx · 宏观核心数据(年度)"
CHARTS["macro_fuel"]          = make_line_svg_wide("VLSFO 燃油价", "$/mt", MYEARS, m_fuel,           "#c8102e", vfmt=lambda v:f"{v:g}",   ptype="年", src_note=_MNOTE)
CHARTS["macro_charter"]       = make_line_svg_wide("Harpex 租船费率指数", "指数", MYEARS, m_charter, "#d98a14", vfmt=lambda v:f"{v:.0f}", ptype="年", src_note=_MNOTE)
CHARTS["macro_ets"]           = make_line_svg_wide("EU ETS 碳价", "€/t", MYEARS, m_ets,             "#2e9e6b", vfmt=lambda v:f"{v:.0f}", ptype="年", src_note=_MNOTE)
# 红海通航（经苏伊士/好望角艘数、苏伊士通行占比）两张图已移至 Drewry 周报页（2026-11-14 从主看板撤回）；
# 仅保留 macro_redsea_ae（亚欧经苏伊士比例）供脉搏条使用。rst_suez/rst_cape/rst_share 原始序列仍保留。
CHARTS["macro_pmi"]           = make_multi_line_svg(
    "欧美制造业/服务业 PMI", "指数", MYEARS,
    [("美制造业", _m_us_manuf), ("美服务业", _m_us_serv),
     ("欧制造业", _m_eu_manuf), ("欧服务业", _m_eu_serv)],
    ["#c8102e", "#d98a14", "#15616d", "#2e9e6b"],
    vfmt=lambda v:f"{v:.1f}", ptype="年",
    src_note="中远海控_宏观与政策环境数据.xlsx · PMI明细(年度)", hline=(50, "荣枯线 50"))

# ---------- 季度航运货运量（单季，2021Q1–2026Q2）：内联 SVG 组合图（复刻 matplotlib） ----------
CHARTS["qvol"]=make_qvol_svg(qvol_dates, qvol_yoy, qvol)
# 单箱链路（季度）：收入 → EBIT 的裂口即「单箱成本 + DA + 码头贡献以外的期间费用」
_QSRC = "中远海控_货运量与航线结构数据.xlsx · 外贸单箱收入；营业利润见 财报核心数据.xlsx · 季度核心数据"
CHARTS["qrev"] = make_multi_line_svg(
    "国际航线单箱收入（季度）", "美元/TEU", qvol_dates,
    [("外贸单箱收入", qrev)], ["#c8102e"],
    vfmt=lambda v: f"{v:,.0f}", src_note="", ptype="季", xstep=4, W=780, H=330)
CHARTS["qrev_dom"] = make_multi_line_svg(
    "内贸单箱收入（季度）", "元/TEU", qvol_dates,
    [("内贸单箱收入", qdom)], ["#d98a14"],
    vfmt=lambda v: f"{v:,.0f}", ptype="季", xstep=4, W=780, H=330, src_note="")
CHARTS["q_ebit"] = make_multi_line_svg(
    "单箱EBIT（季度）", "美元/TEU", qvol_dates,
    [("单箱EBIT", q_ebit)], ["#15616d"],
    vfmt=lambda v: f"{v:,.0f}", ptype="季", xstep=4, W=780, H=330, src_note="")

# ---------- 序列化 ----------
SERIES = {
    "fr_dates":fr_dates, "scfi":scfi, "ccfi":ccfi, "theta":theta, "eu":eu, "med":med, "usw":usw, "use":use, "gulf":gulf, "util":util,
    "de_dates":de_dates, "thru":[v for v in thru if v is not None], "exp":exp, "asean_y":asean_y, "eu_y":eu_y, "us_y":us_y, "exp_y":exp_y,
    "su_dates":su_dates, "fleet":al_fleet_w, "idle_r":idle_r, "order":order,
    "co_dates":co_dates, "blank_us":blank_us, "blank_eu":blank_eu,
    "wci_comp":dr_wci, "wci_rtm":dr_rtm, "wci_lax":dr_lax, "wci_goa":dr_goa, "wci_nyc":dr_nyc,
    "blank_rate":dr_blank, "blank_tp":dr_tp, "blank_ae":dr_ae, "blank_ta":dr_ta,
    "fin_years":fin_years, "fin_rev_a":fin_rev_a, "fin_np_a":fin_np_a, "fin_gm_a":fin_gm_a, "fin_roe_a":fin_roe_a, "fin_ocf_a":fin_ocf_a, "fin_dar_a":fin_dar_a, "fin_eps_a":fin_eps_a,
    "fin_q_lbl":fin_q_lbl, "fin_rev_q":fin_rev_q, "fin_np_q":fin_np_q, "fin_gm_q":fin_gm_q,
    "div_years":div_years, "div_ps":div_ps, "div_payout":div_payout, "div_amt":div_amt,
    "cost_years":cost_years, "cost_equip":cost_equip, "cost_voyage":cost_voyage,
    "cost_vessel":cost_vessel, "cost_perbox":cost_perbox, "cost_vol":cost_vol,
    "cost_total":cost_total, "cost_fuel":cost_fuel, "cost_charter":cost_charter,
    "port_rev":port_rev, "port_gm":port_gm, "port_thru":port_thru, "port_share":port_share,
    "macro_fuel":m_fuel, "macro_charter":m_charter, "macro_ets":m_ets,
    "macro_redsea_ae":rst_ae,
    "macro_pmi":m_pmi,
    "rst_dates":rst_d,
    "qvol_dates":qvol_dates, "qvol":qvol, "qvol_yoy":qvol_yoy, "qvol_cum":qvol_cum,
    "qrev":qrev, "qdom":qdom, "qnp":qnp, "q_ebit":q_ebit,
}
_thru_nn = [(d, t, y) for d, t, y in zip(de_dates, thru, thru_y) if t is not None]
_lt = _thru_nn[-1]                       # 最新有吞吐量数据的月份（9 月吞吐量未发布时为 8 月）
_tmin = min(t for _, t, _ in _thru_nn)
_tmax = max(t for _, t, _ in _thru_nn)
NOTES = {
    "freight": "",
    "supply": "",
    "control": notes_co[-1],
    "demand": (
        f"2026年1–{int(_lt[0][5:])}月全国港口集装箱吞吐量在{_tmin:.0f}–{_tmax:.0f}万TEU区间运行（1/2月为 MOT 合并口径折半），"
        f"{_lt[0]}为{_lt[1]:.0f}万TEU（同比{pct(_lt[2])}，受外贸吞吐量下滑拖累）。"
        f"出口端{de_dates[-1]}达{exp[-1]:.0f}亿美元（同比{pct(exp_y[-1])}），对东盟/欧盟/美国分别{pct(asean_y[-1])}/{pct(eu_y[-1])}/{pct(us_y[-1])}，东盟持续领跑、美国波动最大。"
    ),
    "fin": "2021–2022 为周期峰值（净利 893 / 1097 亿），2023 谷底（239 亿，-78%），2024–2025 修复至 491 / 309 亿；2026H1 归母 134.19 亿（-23.48%，运价/成本/汇率三重挤压），其中 Q2 单季约 75.4 亿（H1−Q1 推算，受 Q2 运价强反弹驱动、环比 H1 显著改善）。资产负债率由 56.8% 降至 41.0%，财务结构持续优化。",
    "div": "2022–2025 分红比例稳定在 ~50%（年报+中报合计）；2021 中报仅转增不派现，比例仅 15.6%。2025 全年每股分红 1.00 元、现金分红 154 亿元（A+H）。",
    "cost": "2021–2022 周期高位单箱成本 1000/1205 美元，2023 运价腰斩降至 786 美元，2024–2025 红海绕行+成本管控趋稳于约 863/866 美元。成本结构中设备及货物运输占比约 48–59%（随运价同向涨跌），航程成本(含燃油)约 17–22%，船舶成本(含租船/折旧)约 16–21%。年报未单列燃油费、租船费明细行；现按 航程成本×70%、船舶成本×30% 估算 2025 年燃油费≈260.6 亿、租船费≈107.9 亿（估算值，非官方披露）。",
}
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
  "annual": [{"period":div_years[i], "annual_ps":div_ps[i]- (fnum(fin_div[i]["中报每股分红(元)"]) or 0),
              "interim_ps":fnum(fin_div[i]["中报每股分红(元)"]), "ps":div_ps[i], "amt":div_amt[i],
              "np":fnum(fin_div[i]["归母净利润(亿元)"]), "payout":div_payout[i]} for i in range(len(fin_div))],
}
# 回购（来源：中远海控_回购明细.xlsx）
BUYBACK = {
  "a_round4": {"first":"2025-11-05","complete":"2026-01-13","cancel":"2026-01-15",
               "shares":55101715,"amt":8.25,"price_low":14.86,"price_high":14.98,"status":"已完成并注销"},
  "a_round5": {"as_of":"2026-08-14","shares":37157524,"amt":5.45,"cap":15.40,
               "price_low":13.69,"price_high":15.40,"status":"进行中·全部注销"},
  "h_ytd": {"as_of":"2026-05-22","times":21,"shares_wan":4489.35,"amt_yi_hkd":6.66,"status":"2026.03.23–05.22 逐日·已注销"},
  "h_round4": {"period":"2025-10~12","shares":123340000,"status":"已完成并注销"},
}
# 成本结构（集装箱航运业务，2021-2025，来源：财报核心数据.xlsx 成本结构表）
# 航线成本分项单位：亿元人民币(RMB)；单箱成本：美元/TEU；货运量：万TEU。
# 燃油费隐含于航程成本、租船费隐含于船舶成本，年报未单列。
COST = {
  "annual": [{"period":cost_years[i], "total":cost_total[i], "equip":cost_equip[i],
              "voyage":cost_voyage[i], "vessel":cost_vessel[i], "other":cost_other[i],
              "perbox":cost_perbox[i], "vol":cost_vol[i],
              "fuel_est":cost_fuel[i], "charter_est":cost_charter[i]} for i in range(len(fin_cost))],
}

# 港口码头业务（2021-2025，来源：财报核心数据.xlsx 港口码头业务表）
# 用户确认：泊位利用率 / 海外布局暂不细化（码头业务占合并营收仅约 2%–6%，占比小）。
PORT = {
  "years": port_years,
  "rev": port_rev, "cost": port_cost, "gm": port_gm, "gp": port_gp,
  "thru": port_thru, "share": port_share,
}

# 宏观与政策环境（维度7）：6 项核心数据（2021–2025 年度，数据源：中远海控_宏观与政策环境数据.xlsx）
# 成本驱动(指数化): 燃油/租船/EU碳价；运力与需求(水平值): 红海绕行比例/吸收率、欧美PMI。
# 均为公开数据近似，非公司披露。
MACRO = {
  "years": MYEARS,
  "fuel": m_fuel, "charter": m_charter, "ets": m_ets,
  "redsea_ratio": m_redsea_ratio, "redsea_absorb": m_redsea_absorb,
  "pmi": m_pmi,
  "pmi_detail": {"us_manuf":_m_us_manuf, "us_services":_m_us_serv,
                 "eu_manuf":_m_eu_manuf, "eu_services":_m_eu_serv},
  "latest": {"fuel":m_fuel[-1], "charter":m_charter[-1], "ets":m_ets[-1],
             "redsea_ratio":m_redsea_ratio[-1], "redsea_absorb":m_redsea_absorb[-1],
             "pmi":m_pmi[-1],
             "pmi_detail":f"美制造业{_m_us_manuf[-1]:.1f}/服务业{_m_us_serv[-1]:.1f} · 欧制造业{_m_eu_manuf[-1]:.1f}/服务业{_m_eu_serv[-1]:.1f}"},
}

# 当日行情快照（A股 + 港股，公开行情近似，非本数据库字段）
# 来源：证券之星 / 腾讯行情，2026-08-06 收盘
QUOTE = {
  "date": "2026-08-06",
  "note": "行情快照（收盘），公开数据近似，非本数据库字段；重跑 build_tracker.py 以刷新",
  "a": {"code":"601919.SH", "name":"中远海控",
        "price":15.37, "chg":-0.03, "pct":-0.19,
        "prev":15.40, "open":15.31, "high":15.45, "low":15.25,
        "amount":"10.29亿", "volume":"67.07万手", "turnover":0.53,
        "pe":9.37, "pb":1.02, "mktcap":"2346.71亿"},
  "h": {"code":"01919.HK",
        "price":15.13, "chg":-0.06, "pct":-0.39,
        "prev":15.19, "open":15.05, "high":15.24, "low":14.96,
        "amount":"1.79亿", "volume":"1189万股", "turnover":0.44,
        "pe":8.14, "pb":0.87, "ah":-15.34},
}


# 每个 SVG（趋势图）的更新频率参数：chart key -> 周/月/季/年
# 卡片指标名后的频率标签由该表自动追加（render_html.py），不在模板里手写。
FREQ = {
    # 月频：港口吞吐量、海关出口总额、分区域出口同比增速
    "demand_thru":"月","demand_exp":"月","demand_yoy":"月",
    # 季频：季度航运货运量 / 单箱收入 / 单箱EBIT、全球运力供给、停航率、财务单季
    "qvol":"季","qrev":"季","qrev_dom":"季","q_ebit":"季","fin_rev_q":"季","fin_np_q":"季","fin_gm_q":"季",
    # 年频：财务年度、股东回报、成本结构、航线结构占比、港口码头、宏观与政策
    "fin_rev":"年","fin_np":"年","fin_gm":"年","fin_ocf":"年","fin_dar":"年","fin_roe":"年","fin_eps":"年",
    "dividend":"年","cost_breakdown":"年","cost_total":"年","cost_fuel":"年","cost_charter":"年","cost_perbox":"年",
    "routemix":"年","port_rev":"年","port_gm":"年","port_thru":"年","port_share":"年",
    "macro_fuel":"年","macro_charter":"年","macro_ets":"年","macro_pmi":"年",
}

# 周度脉搏：四个数据源各自的数据截止日 + 关键数，供主看板顶部横条（render_html.py 渲染）
def _pv(seq, fmt):
    v = _dw_last(seq)
    return fmt(v) if v is not None else "—"

PULSE = [
    {"tag": "DREWRY", "name": "运价与停航", "href": "drewry-weekly.html",
     "asof": dr_dates[-1] if dr_dates else "—",
     "items": [("WCI", _pv(dr_wci, lambda v: f"{v:,.0f}")),
               ("停航率", _pv(dr_blank, lambda v: f"{v * 100:.0f}%"))]},
    {"tag": "ALPHALINER", "name": "运力与公司", "href": "alphaliner-weekly.html",
     "asof": al_dates[-1] if al_dates else "—",
     "items": [("全球运力", _pv(al_fleet_w, lambda v: f"{v:,.0f} 万TEU")),
               ("较上期", ("%+.0f 万TEU" % (al_fleet_w[-1] - al_fleet_w[-2]))
                if len(al_fleet_w) >= 2 else "—")]},
    {"tag": "SSE", "name": "运价指数", "href": "sse-weekly.html",
     "asof": fr_dates[-1] if fr_dates else "—",
     "items": [("SCFI", f"{scfi[-1]:,.0f}"), ("CCFI", f"{ccfi[-1]:,.0f}")]},
    {"tag": "RST", "name": "红海绕航", "href": "drewry-weekly.html#rst",
     "asof": rst_d[-1] if rst_d else "—",
     "items": [("苏伊士/好望角",
                "%s / %s 艘" % (_pv(rst_suez, lambda v: f"{v:.0f}"),
                                _pv(rst_cape, lambda v: f"{v:.0f}"))),
               ("亚欧经苏伊士", _pv(rst_ae, lambda v: f"{v:.0f}%"))]},
]

DATA_JS = "__FREQ__=" + json.dumps(FREQ, ensure_ascii=False) + ";\n" \
        + "__SERIES__=" + json.dumps(SERIES, ensure_ascii=False) + ";\n" \
        + "__PULSE__=" + json.dumps(PULSE, ensure_ascii=False) + ";\n" \
        + "__CHARTS__=" + json.dumps(CHARTS, ensure_ascii=False) + ";\n" \
        + "__VALUES__=" + json.dumps(VALUES, ensure_ascii=False) + ";\n" \
        + "__NOTES__=" + json.dumps(NOTES, ensure_ascii=False) + ";\n" \
        + "__FIN__=" + json.dumps(FIN, ensure_ascii=False) + ";\n" \
        + "__DIV__=" + json.dumps(DIV, ensure_ascii=False) + ";\n" \
        + "__BUYBACK__=" + json.dumps(BUYBACK, ensure_ascii=False) + ";\n" \
        + "__COST__=" + json.dumps(COST, ensure_ascii=False) + ";\n" \
        + "__ROUTE__=" + json.dumps(ROUTE, ensure_ascii=False) + ";\n" \
        + "__PORT__=" + json.dumps(PORT, ensure_ascii=False) + ";\n" \
        + "__MACRO__=" + json.dumps(MACRO, ensure_ascii=False) + ";\n" \
        + "__QUOTE__=" + json.dumps(QUOTE, ensure_ascii=False) + ";\n" \
        + "__META__=" + json.dumps({
            "freight_range": f"{fr_dates[0]} ~ {fr_dates[-1]}（{len(fr_dates)} 周）",
            "demand_range": f"{de_dates[0]} ~ {de_dates[-1]}（{len(de_dates)} 期）",
            "supply_range": f"{al_dates[0]} ~ {al_dates[-1]}（Alphaliner {len(al_dates)} 期快照）",
            "control_range": f"{co_dates[0]} ~ {co_dates[-1]}（{len(co_dates)} 季）",
            "fin_range": f"{fin_years[0]}–{fin_years[-1]} 年报 + {fin_q_lbl[0]}–{fin_q_lbl[-1]} 季报",
            "route_range": "分航线箱量与收入明细，2021–2025 年报口径（全年）",
            "port_range": "港口码头业务，2021–2025 年报口径（全年）",
            "macro_range": "宏观与政策 6 项核心数据：VLSFO燃油价 / Harpex租船费率 / EU ETS碳价 / 亚欧绕航比例 / 运力吸收率 / 欧美制造业·服务业PMI（4 条明细线，2021–2025 年度水平值），数据源 中远海控_宏观与政策环境数据.xlsx，公开数据近似",
            "qvol_range": f"季度货运量明细(2021-)，{qvol_dates[0]} ~ {qvol_dates[-1]}（{len(qvol_dates)} 季）· 来源：中远海控_货运量与航线结构数据.xlsx",
            "gen_time": "2026-08-06",
        }, ensure_ascii=False) + ";"

print("charts:", list(CHARTS.keys()))
print("series lens:", {k:len(v) for k,v in SERIES.items()})
print("VALUES sample:", {k:VALUES[k] for k in ["scfi","ccfi","qvol25","qrev25","q_ebit25","thru","fleet","wci_val","blank_us","macro_redsea_ae25"]})

# 把 DATA_JS 暂存，供下一步合成 HTML
with open(os.path.join(ROOT, "output", "_data_js.txt"),"w",encoding="utf-8") as f:
    f.write(DATA_JS)
print("DATA_JS bytes:", len(DATA_JS))
