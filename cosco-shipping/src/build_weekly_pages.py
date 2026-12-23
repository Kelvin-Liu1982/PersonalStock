#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Drewry / Alphaliner / SSE 周报独立展示页生成器
=============================================
数据源（三个文件，互不混用）：
  · 数据源/中远海控_Drewry周报数据.xlsx     —— WCI / IACI / CST / RST 四张表 + 分析要点
  · 数据源/中远海控_Alphaliner周报数据.xlsx —— 全球 / COSCO 两张表 + 分析要点
  · 数据源/中远海控_SSE周报数据.xlsx        —— SCFI&CCFI 综合（2021 起）+ SCFI 分线（仅当年）

产出三个**内容严格隔离**的页面：
  · drewry-weekly.html     —— 四大来源：WCI（运价）/ IACI（亚洲区内）/ CST（停航）/ RST（红海绕航）
  · alphaliner-weekly.html —— 全球船队 / 中远海控 两大模块：运力 + 公司
  · sse-weekly.html        —— SCFI&CCFI 综合 / SCFI 分航线

设计原则：三套数据采样频率、口径与噪声来源不同，不做量价对照、不互为解释变量。

运行：
  python src/build_weekly_pages.py --only alphaliner   # 只重建 Alphaliner 页（每周六快照用）
  python src/build_weekly_pages.py --only drewry      # 只重建 Drewry 页
  python src/build_weekly_pages.py --only sse         # 只重建 SSE 页
  python src/build_weekly_pages.py                   # 不带参数＝三页全量重建（手工维护时用）

各 build_*() 只读自己那个 xlsx，不联网、不写回数据源；--only 用于把「谁的数据更新了」
与「谁的页面被重写」严格对齐，避免 Alphaliner 快照时连带重渲染 Drewry / SSE 页面。
"""
import os
import re
import json
import html
import datetime
import openpyxl

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)          # 项目根 = src/ 的上一级
OUT_DIR = os.path.join(ROOT, "output")
os.makedirs(OUT_DIR, exist_ok=True)
XLSX = os.path.join(ROOT, "数据源", "中远海控_行业供需与运价数据.xlsx")
# 两个周报各自独立成文件（2026-11-13 起，均含 分析要点 表）
DR_XLSX = os.path.join(ROOT, "数据源", "中远海控_Drewry周报数据.xlsx")
AL_XLSX = os.path.join(ROOT, "数据源", "中远海控_Alphaliner周报数据.xlsx")
S_XLSX = os.path.join(ROOT, "数据源", "中远海控_SSE周报数据.xlsx")
OUT_DR = os.path.join(OUT_DIR, "drewry-weekly.html")
OUT_AL = os.path.join(OUT_DIR, "alphaliner-weekly.html")
OUT_SSE = os.path.join(OUT_DIR, "sse-weekly.html")

SHEET_AN = "分析要点"

C_TEAL = "#15616d"
C_BLUE = "#185FA5"
C_GREEN = "#2e9e6b"
C_GRAY = "#7a8694"
C_RED = "#c8102e"
C_AMBER = "#d98a14"
C_PURPLE = "#6b5ca5"
C_INK = "#1f2733"
C_DIM = "#7a8694"
C_LINE = "#e3e8ee"


# ---------------------------------------------------------------- 数据读取
def _d(v):
    if hasattr(v, "date"):
        return v.date().isoformat()
    if isinstance(v, datetime.date):
        return v.isoformat()
    s = str(v)[:10] if v is not None else ""
    return s if re.match(r"^20\d\d-\d\d-\d\d$", s) else None


def _num(v):
    """数值化：源表里数字有 int 也有字符串（如 '33688151'），统一转 float。"""
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    try:
        return float(str(v).replace(",", "").strip())
    except (TypeError, ValueError):
        return None


AL_G_FIELDS = [
    ("ships", "全球在运营船舶(艘)"), ("fleet", "全球运力(TEU)"), ("dwt", "总载重吨(DWT)"),
    ("fully_ships", "其中全集装箱船(艘)"), ("fully", "全集装箱船运力(TEU)"),
    ("ta", "跨大西洋周运力(TEU)"), ("tp", "跨太平洋周运力(TEU)"),
    ("fe", "远东-欧洲周运力(TEU)"),
]
AL_C_FIELDS = [
    ("rank", "排名"), ("share_raw", "全球份额(%)"), ("cosco", "总运力(TEU)"),
    ("cosco_ships", "总艘数"), ("owned", "自有运力(TEU)"), ("owned_ships", "自有艘数"),
    ("chart", "租入运力(TEU)"), ("chart_ships", "租入艘数"), ("chart_pct", "租入占比(%)"),
    ("order", "手持订单(TEU)"), ("order_ships", "订单艘数"),
    ("order_pct", "订单占现有运力(%)"),
]


def _al_sheet(wb, name, fields):
    """读一张表：{发布时间: {key: 数值}}；表头在第 1 行，表下说明区自动跳过。"""
    if name not in wb.sheetnames:
        raise KeyError("Alphaliner 数据文件缺 sheet「%s」" % name)
    w = wb[name]
    hdr = {str(w.cell(1, c).value).strip(): c
           for c in range(1, w.max_column + 1) if w.cell(1, c).value}
    for _, cn in fields:
        if cn not in hdr:
            raise KeyError("%s 表缺列: %s" % (name, cn))
    out = {}
    for r in range(2, w.max_row + 1):
        d = _d(w.cell(r, 1).value)
        if not d:
            continue
        out[d] = {k: _num(w.cell(r, hdr[cn]).value) for k, cn in fields}
    return out


def read_alphaliner(xlsx=None):
    """`全球` 与 `COSCO` 两表按发布时间合并。

    口径要点：
      · 「全球份额(%)」源表是 `#REF!` 断链，一律按 公司总运力 ÷ 全球运力 重算；
      · 2026-06-17 与 2026-10-02 两期缺自有/租入/订单拆分，留空断线；
      · 快照为**不定期**（间隔 4–28 天），x 轴按真实日期定位，不做等距。
    """
    wb = openpyxl.load_workbook(xlsx or AL_XLSX, data_only=True)
    g = _al_sheet(wb, "全球", AL_G_FIELDS)
    c = _al_sheet(wb, "COSCO", AL_C_FIELDS)
    out = []
    for d in sorted(set(g) | set(c)):
        a, b = g.get(d, {}), c.get(d, {})
        if a.get("fleet") is None and b.get("cosco") is None:
            continue
        rec = dict(d=d)
        rec.update({k: a.get(k) for k, _ in AL_G_FIELDS})
        rec.update({k: b.get(k) for k, _ in AL_C_FIELDS})
        rec["share"] = (rec["cosco"] / rec["fleet"] * 100
                        if rec.get("cosco") and rec.get("fleet") else None)
        rec["per_ship"] = (rec["fleet"] / rec["ships"]
                           if rec.get("fleet") and rec.get("ships") else None)
        # 拆分自洽性：自有 + 租入 与 总运力 对不上（>0.5%）视为串列/缺位，图示断线
        rec["_split_gap"] = (rec["cosco"] - rec["owned"] - rec["chart"]
                             if all(rec.get(k) for k in ("cosco", "owned", "chart"))
                             else None)
        rec["_split_bad"] = bool(rec["_split_gap"] is not None
                                 and abs(rec["_split_gap"]) / rec["cosco"] > 0.005)
        if rec["_split_bad"]:
            rec["chart"] = None
        out.append(rec)
    return out


# IACI 表：综合 + 周环比 + 8 条主要航线（按表头名读取，缺失不报错）
IACI_COLUMNS = [
    ("iaci",     "IACI综合(美元/40ft)"),
    ("iaci_wow", "IACI周环比(%)"),
    ("r_np",     "Shanghai to Nehru Port(美元/40ft)"),
    ("r_tp",     "Shanghai to Tanjung Pelepas(美元/40ft)"),
    ("r_sg",     "Shanghai to Singapore(美元/40ft)"),
    ("r_yk",     "Shanghai to Yokohama(美元/40ft)"),
    ("r_jk",     "Jakarta to Shanghai(美元/40ft)"),
    ("r_bs",     "Busan to Shanghai(美元/40ft)"),
    ("r_hc",     "Ho Chi Minh City to Shanghai(美元/40ft)"),
    ("r_yy",     "Yokohama to Shanghai(美元/40ft)"),
]

WCI_COLUMNS = [
    ("wci", "WCI综合(美元/FEU)"), ("wow", "WCI周环比(%)"),
    ("rtm", "上海-鹿特丹(美元/FEU)"), ("lax", "上海-洛杉矶(美元/FEU)"),
    ("goa", "上海-热那亚(美元/FEU)"), ("nyc", "上海-纽约(美元/FEU)"),
]

CST_COLUMNS = [
    ("planned", "计划航次"), ("blank_n", "停航航次"), ("blank", "停航率(%)"),
    ("blank_tp", "跨太平洋东行取消量(%)"),
    ("blank_ae", "亚洲-北欧/地中海占取消量(%)"),
    ("blank_ta", "跨大西洋占取消量(%)"), ("ontime", "按计划营运率(%)"),
]


def _sheet_dict(wb, name, cols, texts=()):
    """读一张表：{发布日期: {key: value}}，跳过表下的口径说明区。

    texts 中的 key 按字符串读取（如「覆盖周数」W47–W51），其余按数值。
    """
    w = wb[name]
    hdr = {str(w.cell(1, c).value).strip().lstrip("\u3000"): c
           for c in range(1, w.max_column + 1) if w.cell(1, c).value}
    out = {}
    for r in range(2, w.max_row + 1):
        d = _d(w.cell(r, 1).value)
        if not d:
            continue
        rec = {}
        for key, cn in cols:
            if cn not in hdr:
                rec[key] = "" if key in texts else None
            elif key in texts:
                rec[key] = str(w.cell(r, hdr[cn]).value or "")
            else:
                rec[key] = _num(w.cell(r, hdr[cn]).value)
        out[d] = rec
    return out


def _wk(d):
    """ISO 周键 (ISO 年, 周序号)。

    CST 每周五发布、WCI/IACI 每周四发布，同一期在两表里的日期天然相差 1 天，
    因此**按 ISO 周归并**，而不是要求日期字符串相等。
    """
    y, w, _ = datetime.date.fromisoformat(d).isocalendar()
    return (y, w)


def _by_week(dct, name):
    out = {}
    for d, rec in dct.items():
        k = _wk(d)
        if k in out:
            raise RuntimeError(
                "%s 表在同一 ISO 周 %s 出现两行：%s / %s"
                % (name, k, out[k][0], d))
        out[k] = (d, rec)
    return out


# 临时开关：仅当 CST 尚未发布而 WCI/IACI 已发布时，允许 WCI 领先 CST 一周。
# 默认 False，保持原有严格校验；由 --allow-wci-ahead 显式开启，不伪造 CST 数据。
ALLOW_WCI_AHEAD = False


def read_drewry():
    """三张表按 ISO 周合并成一条时间序列。

    日期口径：各表保留自己的发布日（WCI/IACI 周四、CST 周五），
    记录里 `d` 为 WCI 侧日期（作跨表统一键），`d_cst` 为 CST 侧日期。
    CST 在新表中按**百分数**存储，此处不再 ×100（旧表为小数比例）。
    """
    wb = openpyxl.load_workbook(DR_XLSX, data_only=True)
    wci = _by_week(_sheet_dict(wb, "WCI", WCI_COLUMNS), "WCI")
    cst = _by_week(_sheet_dict(wb, "CST", CST_COLUMNS + [("_win", "覆盖周数")],
                               texts=("_win",)), "CST")
    iaci = _by_week(_sheet_dict(wb, "IACI", IACI_COLUMNS), "IACI")

    # 周序必须一一对应；两边差几天要落在「周四 vs 周五」的正常范围内
    if set(wci) != set(cst):
        only_w = sorted(k for k in set(wci) - set(cst))
        only_c = sorted(k for k in set(cst) - set(wci))
        tolerant = (ALLOW_WCI_AHEAD and not only_c
                    and all(k > max(cst) for k in only_w))
        if not tolerant:
            raise RuntimeError(
                "WCI 与 CST 的周序不匹配（WCI %d 周 / CST %d 周）。"
                "仅 WCI 有：%s；仅 CST 有：%s" % (len(wci), len(cst),
                                          only_w[:6], only_c[:6]))
        print(f"⚠ WCI 领先 CST {len(only_w)} 周（{only_w}），本期 CST 块沿用上期数据，"
              f"待 CST 补齐后须重渲染")
    bad = []
    for k in sorted(set(wci) & set(cst)):
        gap = _ord(cst[k][0]) - _ord(wci[k][0])
        if abs(gap) > 3:
            bad.append((wci[k][0], cst[k][0], gap))
    if bad:
        raise RuntimeError(
            "CST 与 WCI 同日期间的日期差超过 3 天，疑似错列或跨期：%s" % bad[:5])
    stray = sorted(set(iaci) - set(wci))
    if stray:
        raise RuntimeError("IACI 存在 WCI 中不存在的周：%s" % stray[:6])

    out = []
    for k in sorted(set(wci) | set(cst)):
        w = wci.get(k, (None, {}))[1]
        c = cst.get(k, (None, {}))[1]
        i = iaci.get(k, (None, {}))[1]
        d = wci.get(k, cst.get(k, (None,)))[0]
        d_cst = cst.get(k, (None,))[0]
        if (w.get("wci") is None and c.get("blank") is None
                and i.get("iaci") is None):
            continue                       # 占位行不参与展示
        rec = dict(d=d, d_cst=d_cst, window=c.get("_win", ""))
        rec.update({kk: w.get(kk) for kk, _ in WCI_COLUMNS})
        rec.update({kk: c.get(kk) for kk, _ in CST_COLUMNS})
        rec.update({kk: i.get(kk) for kk, _ in IACI_COLUMNS})
        out.append(rec)
    return out


def read_rst():
    """Red Sea Diversion Tracker：周度苏伊士/好望角通航艘数。

    返回 [{d, suez, cape, ae_share}]，按周结束日升序；表下说明区自动跳过。
    """
    wb = openpyxl.load_workbook(DR_XLSX, data_only=True)
    if "RST" not in wb.sheetnames:
        return []
    w = wb["RST"]
    hdr = {str(w.cell(1, c).value).strip(): c
           for c in range(1, w.max_column + 1) if w.cell(1, c).value}
    out = []
    for r in range(2, w.max_row + 1):
        d = _d(w.cell(r, 1).value)
        if not d:
            continue
        g = lambda k: _num(w.cell(r, hdr[k]).value) if k in hdr else None
        out.append(dict(d=d, suez=g("经苏伊士(艘/周)"), cape=g("经好望角(艘/周)"),
                        ae_share=g("亚欧运力经苏伊士(%)")))
    return out


def _ord(s):
    return datetime.date.fromisoformat(s).toordinal()


# ---------------------------------------------------------------- 分析要点
def read_analysis(xlsx=None):
    """读 sheet「分析要点」，返回 {来源: {asof, title, points}}（取各来源最新一版）。

    sheet 结构：A 数据截止 | B 来源 | C 标题 | D 要点 | E 序 | F 采集时间
    Drewry 侧由 drewry_ingest.py 写入；Alphaliner 侧由 alphaliner_sync.py 写入。
    缺该 sheet 时返回 {}，页面降级为仅显示自动生成注解。
    """
    wb = openpyxl.load_workbook(xlsx or DR_XLSX, data_only=True)
    if SHEET_AN not in wb.sheetnames:
        return {}
    w = wb[SHEET_AN]
    hdr = {str(w.cell(1, c).value).strip(): c
           for c in range(1, w.max_column + 1) if w.cell(1, c).value}
    need = ["数据截止", "来源", "要点"]
    for k in need:
        if k not in hdr:
            return {}
    groups = {}
    for r in range(2, w.max_row + 1):
        d = _d(w.cell(r, hdr["数据截止"]).value)
        src = str(w.cell(r, hdr["来源"]).value or "").strip().upper()
        pt = str(w.cell(r, hdr["要点"]).value or "").strip()
        if not d or not src or not pt:
            continue
        g = groups.setdefault((src, d), {"asof": d, "title": "", "points": []})
        t = str(w.cell(r, hdr.get("标题", 3)).value or "").strip()
        if t and not g["title"]:
            g["title"] = t
        order = _num(w.cell(r, hdr["序"]).value) if "序" in hdr else None
        g["points"].append((order if order is not None else 999, pt))
    out = {}
    for (src, d), g in groups.items():
        if src in out and out[src]["asof"] >= g["asof"]:
            continue
        g["points"] = [p for _, p in sorted(g["points"], key=lambda x: x[0])]
        out[src] = g
    return out


def pct(a, b):
    """b 相对 a 的百分比变化；任一为空返回 None。"""
    return (b / a - 1) * 100 if (a and b) else None


def stats(rows, key):
    """单个字段的末期/前期/周环比/年内极值。返回 None 表示该字段无数据。"""
    seq = [(r["d"], r[key]) for r in rows if r[key] is not None]
    if not seq:
        return None
    d1, v1 = seq[-1]
    d0, v0 = seq[-2] if len(seq) > 1 else (None, None)
    vals = [v for _, v in seq]
    lo, hi = min(vals), max(vals)
    return dict(d=d1, v=v1, d0=d0, v0=v0, wow=pct(v0, v1), lo=lo, hi=hi,
                lo_d=seq[vals.index(lo)][0], hi_d=seq[vals.index(hi)][0], n=len(vals))


def _streak(vals):
    """末期连续同向的期数（含末期）。"""
    seq = [v for v in vals if v is not None]
    if len(seq) < 2:
        return 0, 0
    sign = 1 if seq[-1] > seq[-2] else (-1 if seq[-1] < seq[-2] else 0)
    if sign == 0:
        return 0, 0
    n = 1
    for i in range(len(seq) - 1, 0, -1):
        d = 1 if seq[i] > seq[i - 1] else (-1 if seq[i] < seq[i - 1] else 0)
        if d != sign:
            break
        n += 1
    return sign, n - 1


def _dir_word(p):
    return "上涨" if p > 0 else ("下跌" if p < 0 else "持平")


# ---------------------------------------------------------------- SVG 绘制
def esc(s):
    return html.escape(str(s), quote=True)


def trend(cid, title, unit, blocks, colors, *, bar=False, zero=False):
    """保留各自的发布日期与空值。生成的单文件页面可离线筛选和重绘。"""
    series = []
    for i, (name, dates, vals) in enumerate(blocks):
        color = colors[i % len(colors)]
        if len(dates) != len(vals):
            raise ValueError(f"{title} 日期与数值长度不一致")
        series.append(dict(name=name, color=color, points=dict(zip(dates, vals))))
    data = json.dumps(dict(unit=unit, series=series, bar=bar, zero=zero),
                      ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    return (f'<div class="plot" id="{cid}" aria-label="{esc(title)}" '
            f'data-chart="{esc(data)}"></div>')


def bars(cid, title, unit, dates, vals):
    return trend(cid, title, unit, [(title, dates, vals)], [C_RED], bar=True)


def spark(vals, color, W=120, H=34):
    v = [x for x in vals if x is not None]
    if len(v) < 2:
        return ""
    lo, hi = min(v), max(v)
    pts = []
    for i, x in enumerate(vals):
        if x is None:
            continue
        px = 2 + i / max(1, len(vals) - 1) * (W - 4)
        py = H - 3 - (x - lo) / max(1e-9, hi - lo) * (H - 7)
        pts.append(f"{px:.1f},{py:.1f}")
    return (f'<svg viewBox="0 0 {W} {H}" width="{W}" height="{H}" aria-hidden="true">'
            f'<path d="M{" L".join(pts)}" fill="none" stroke="{color}" stroke-width="1.8" '
            f'stroke-linejoin="round" stroke-linecap="round"/></svg>')


# ---------------------------------------------------------------- HTML 骨架
AL_SYNC_BLOCK = """<script>
const AL_SYNC_URL = (localStorage.getItem('alSyncUrl') || 'http://127.0.0.1:8765/sync');
/* 服务端写的是本机磁盘 html：file:// 或本机静态服务才能 reload 到新页面；
   Cloudflare 线上副本 reload 后仍是旧版本，只能提示需推送后才生效。 */
const AL_IS_LOCAL = (location.protocol === 'file:' ||
                     /^(127\\.0\\.0\\.1|localhost)$/.test(location.hostname));
function alSetStatus(text, cls){
  const el = document.getElementById('al-status'); if(!el) return;
  el.textContent = text || ''; el.className = 'al-status' + (cls ? ' ' + cls : ''); el.title = text || '';
}
/* reload 会清空状态行，用 sessionStorage 把结果带过一次刷新 */
document.addEventListener('DOMContentLoaded', function(){
  try{
    const s = sessionStorage.getItem('alSyncResult');
    if(s){ sessionStorage.removeItem('alSyncResult'); const o = JSON.parse(s); alSetStatus(o.text, o.cls || 'ok'); }
  }catch(e){}
});
async function syncAlphaliner(btn){
  const old = btn.textContent;
  btn.disabled = true; btn.textContent = '同步中…';
  alSetStatus('抓取 Alphaliner PublicTop100 → 写 xlsx → 只重建本页 → 三项校验…');
  try{
    const r = await fetch(AL_SYNC_URL, {method:'POST', headers:{'Content-Type':'application/json'}, body:'{}'});
    const j = await r.json();
    if(!j.ok){
      const err = new Error(j.error || ('HTTP ' + r.status));
      err.stage = j.stage; err.partial = j.partial;
      throw err;
    }
    const g = j.global, c = j.cosco, pd = j.publish_date || (j.fetched_at || '').slice(0, 10);
    const gg = j.global_row || {}, cc = j.cosco_row || {};
    const act = (gg.action === 'appended' || cc.action === 'appended') ? '新增' : '覆盖';
    const ck = j.checks || {};
    const bad = ck.checks ? Object.keys(ck.checks).filter(function(k){ return !ck.checks[k].ok; })
                            .map(function(k){ return ck.checks[k].detail; }) : [];
    const ckTxt = (ck.all_passed === false) ? ('校验未通过：' + (bad.join('；') || '结果缺失'))
                                            : '校验 3/3 通过';
    const rd = j.render || {};
    const pages = (rd.pages || ['alphaliner-weekly.html']).join(',');
    const status = pd + ' · 全球 ' + (g.active_teu/1e4).toFixed(1) + ' 万TEU／中远 ' +
        (c.total_teu/1e4).toFixed(1) + ' 万TEU（订单 ' + c.order_pct + '%）· ' + act +
        '「全球」第 ' + (gg.row || '?') + ' 行、「COSCO」第 ' + (cc.row || '?') + ' 行｜' +
        ckTxt + '｜仅重建 ' + pages +
        (AL_IS_LOCAL ? '，页面即将刷新' : '；当前为线上副本，本机数据与本地页面已更新，线上需推送后才生效');
    const cls = (ck.all_passed === false) ? 'err' : 'ok';
    alSetStatus(status, cls);
    btn.textContent = '已同步 ' + pd.slice(5);
    btn.title = '写入「全球」第 ' + (gg.row || '?') + ' 行、「COSCO」第 ' + (cc.row || '?') + ' 行；' +
        '耗时 ' + j.elapsed_ms + 'ms；备份 ' + (j.backup || '—');
    if(AL_IS_LOCAL){
      try{ sessionStorage.setItem('alSyncResult', JSON.stringify({text: status, cls: cls})); }catch(e){}
      setTimeout(function(){ location.reload(); }, 1400);
    }
  }catch(e){
    let msg;
    if(/Failed to fetch|NetworkError|load failed/i.test(e.message || '')){
      msg = '未连接本地服务：请先运行 python src/alphaliner_server.py（默认 127.0.0.1:8765）';
    }else if(/锁文件/.test(e.message || '')){
      msg = '请先关闭 Excel 中的「中远海控_Alphaliner周报数据.xlsx」，再点同步';
    }else if(e.partial && e.partial.written){
      msg = '数据已写入（' + (e.partial.publish_date || '当日') + '），但「' +
            (e.stage || '后续') + '」阶段失败：' + e.message + '；请检查后重试';
    }else{
      msg = '同步失败' + (e.stage ? '［' + e.stage + '］' : '') + '：' + e.message;
    }
    alSetStatus(msg, 'err'); btn.textContent = '未连接';
    btn.title = '请先在本机启动服务：cd cosco-shipping && python src/alphaliner_server.py';
  }finally{
    btn.disabled = false;
    setTimeout(function(){ btn.textContent = old; }, 9000);
  }
}
</script>
"""


def weekly_page(name, title, sections, foot, sync=False):
    """Drewry 与 Alphaliner 共用桌面模板。导航只列出本次有数据的板块。"""
    with open(os.path.join(HERE, "weekly_desktop.html"), encoding="utf-8") as f:
        page = f.read()
    links = "".join(f'<a href="#{key}">{label}</a>' for key, label, body in sections if body)
    reports = "".join(f'<strong>{label} 周报</strong>' if label == name else
                      f'<a href="{label.lower()}-weekly.html">{label} 周报</a>'
                      for label in ("Drewry", "Alphaliner", "SSE"))
    button = ('<button class="al-sync-btn" id="al-btn" onclick="syncAlphaliner(this)">'
              '同步 Alphaliner TOP100</button>') if sync else ""
    return (page.replace("__NAME__", name).replace("__TITLE__", title)
            .replace("__SECTIONS__", links).replace("__REPORTS__", reports)
            .replace("__BUTTON__", button).replace("__SYNC__", AL_SYNC_BLOCK if sync else "")
            .replace("__BODY__", "".join(body for _, _, body in sections) + foot))


def _emph(s):
    """要点文本的轻量排版：**强调** → 加粗；$金额 / 百分比 / 比例自动加粗。"""
    s = esc(s)
    s = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", s)
    s = re.sub(r"(\$[\d,]+(?:\.\d+)?)", r"<b>\1</b>", s)
    s = re.sub(r"([−+-]?\d+(?:\.\d+)?%)", r"<b>\1</b>", s)
    s = re.sub(r"(\d+/\d+)(?![\d%])", r"<b>\1</b>", s)
    return s


def blk(bid, badge, title, sub, meta, inner):
    """各板块标题条：徽章 + 中文名 + 英文/口径 + 右侧数据截止。"""
    return (f'<section class="blk" id="{bid}"><div class="blk-hd">'
            f'<span class="blk-badge">{esc(badge)}</span><h2>{esc(title)}</h2>'
            f'<span class="blk-sub">{esc(sub)}</span>'
            f'<div class="blk-meta">{meta}</div></div>{inner}</section>')


def kps_block(heading, an, fallback=""):
    """本期要点卡：标题来自官方原文，要点由 drewry_ingest.py 落库。

    默认折叠为 details（摘要行显示期次+标题），点击展开完整要点，
    展开后保留完整要点。
    """
    if not an or not an.get("points"):
        if not fallback:
            return ""
        return (f'<div class="kps"><div class="kps-body" style="border-top:none">'
                f'<div class="kps-h">{esc(heading)}<em>官方要点未录入</em></div>'
                f'<div class="kps-none">{fallback}</div></div></div>')
    t = an.get("title") or ""
    items = "".join(f"<li>{_emph(p)}</li>" for p in an["points"])
    return (f'<details class="kps"><summary>'
            f'<span class="kps-h" title="{esc(heading)}">本期要点</span><em>{esc(t)}</em></summary>'
            f'<div class="kps-body"><ol>{items}</ol></div></details>')


def kpi2(items):
    cards = []
    for it in items:
        cards.append(
            f'<article class="kpi" style="--color:{it.get("color", C_TEAL)}" '
            f'title="{esc(it.get("src", ""))}"><div class="kpi-l">{esc(it["name"])}</div>'
            f'<div class="kpi-v">{esc(it["v"])}<small>{esc(it["unit"])}</small></div>'
            f'<div class="kpi-c {it.get("cls", "")}">{it.get("d1", "—")}</div>'
            f'<div class="kpi-2">{it.get("d2", "")}</div>'
            f'<div class="kpi-s">{it.get("spark", "")}</div></article>')
    return '<div class="kpis">' + "".join(cards) + "</div>"


def route_table(title, head, rows, note="", wide=False):
    """分航线当期对照表。rows: (名称, 本期, 上期, 周环比%, 年内低, 年内高)。"""
    h = "".join(f"<th>{esc(x)}</th>" for x in head)
    body = []
    for name, cur, prev, wow, lo, hi in rows:
        if wow is None:
            cls, ar, wtxt = "flat", "", "—"
        else:
            cls = "up" if wow > 0 else ("down" if wow < 0 else "flat")
            ar = "▲" if wow > 0 else ("▼" if wow < 0 else "")
            wtxt = f"{wow:+.2f}%"
        body.append(f"<tr><td>{esc(name)}</td><td>{cur}</td><td>{prev}</td>"
                    f'<td class="{cls}" data-change="{wow if wow is not None else ""}">{wtxt}'
                    f'<span style="font-size:9px;margin-left:2px">{ar}</span></td>'
                    f"<td>{lo}</td><td>{hi}</td></tr>")
    n = f'<div class="ann">{note}</div>' if note else ""
    return (f'<div class="chart{" wide" if wide else ""}">'
            f'<div class="chart-hd">{esc(title)}</div>'
            f'<table class="rtab routes"><tr>{h}</tr>{"".join(body)}</table>{n}</div>')


def grid_table(title, head, rows, note="", wide=True, wrap=False):
    """通用对照表（单元格内容需自行格式化，可含 HTML 着色）。

    wrap=True 时单元格允许折行（长文本列用，如周报正文摘要）。
    """
    h = "".join(f"<th>{esc(x)}</th>" for x in head)
    body = "".join("<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>" for r in reversed(rows))
    n = f'<div class="ann">{note}</div>' if note else ""
    return (f'<div class="chart{" wide" if wide else ""}">'
            f'<div class="chart-hd">{esc(title)}</div>'
            f'<table class="rtab{" wrap" if wrap else ""}"><tr>{h}</tr>{body}</table>{n}</div>')


def chart_ann(title, plot, ann="", cap=""):
    detail = (f'<details class="analysis"><summary>本期解读</summary>'
              f'<div class="ann">{ann}</div></details>') if ann else ""
    return (f'<article class="chart"><div class="chart-hd">{esc(title)}'
            f'<small class="unit"></small><button class="zoom" title="放大图表" '
            f'aria-label="放大{esc(title)}">⛶</button></div>'
            f'<div class="legend"></div>{plot}<div class="caption">'
            f'<small>{esc(cap)}</small>{detail}</div></article>')


def chg(seq):
    a = next((v for v in seq if v is not None), None)
    b = next((v for v in reversed(seq) if v is not None), None)
    return (b / a - 1) * 100 if a and b else 0.0


def last(seq):
    return next((v for v in reversed(seq) if v is not None), 0)


def col(rows, k):
    return [r[k] for r in rows]


# ---------------------------------------------------------------- 页面 A
# ---------------------------------------------------------------- 页面 A
# 三大来源 → 三块，严格按 WCI / IACI / CST 从上到下排布
DR_ROUTES = [("rtm", "上海-鹿特丹", C_BLUE),
             ("lax", "上海-洛杉矶", C_RED),
             ("goa", "上海-热那亚", C_AMBER),
             ("nyc", "上海-纽约", C_PURPLE)]
DR_IROUTES = [("r_np", "上海-尼赫鲁港", C_RED),
              ("r_tp", "上海-丹绒帕拉帕斯", C_BLUE),
              ("r_sg", "上海-新加坡", C_TEAL),
              ("r_yk", "上海-横滨", C_AMBER)]
DR_IBACK = [("r_jk", "雅加达-上海", C_RED),
            ("r_bs", "釜山-上海", C_BLUE),
            ("r_hc", "胡志明市-上海", C_TEAL),
            ("r_yy", "横滨-上海", C_AMBER)]
def _row_at(dr, d):
    return next((r for r in reversed(dr) if r["d"] == d), dr[-1])


def _count(v, unit=""):
    return "—" if v is None else f"{v:,.0f}{unit}"


def build_drewry():
    dr = read_drewry()
    an = read_analysis()
    ds = col(dr, "d")            # WCI/IACI 侧日期（跨表统一键）
    dsc = [r["d_cst"] or r["d"] for r in dr]   # CST 自己的发布日（周五，比 WCI 晚 1 天）
    c = lambda k: col(dr, k)
    n_period = len(dr)

    # ---------------- 统计基元（每块只算自己的字段，互不引用 ----------------
    sw, si, sb = stats(dr, "wci"), stats(dr, "iaci"), stats(dr, "blank")
    so, spl, sbn = stats(dr, "ontime"), stats(dr, "planned"), stats(dr, "blank_n")
    rs = {k: stats(dr, k) for k, _, _ in DR_ROUTES}
    irs = {k: stats(dr, k) for k, _, _ in DR_IROUTES + DR_IBACK}

    # ================================================================ ① WCI
    def kpi_wci():
        items = [dict(name="WCI 综合指数", v=f'{sw["v"]:,.0f}', unit="USD/FEU",
                      d1=f'周环比 {sw["wow"]:+.2f}%',
                      cls="up" if sw["wow"] > 0 else "down",
                      d2=f'<i>年内</i> {chg(c("wci")):+.2f}%',
                      spark=spark(c("wci"), C_RED),
                      src=f'Drewry · {sw["d"]}', color=C_RED)]
        for k, nm, cc in DR_ROUTES:
            s = rs[k]
            if not s:
                continue
            items.append(dict(name=nm, v=f'{s["v"]:,.0f}', unit="USD/FEU",
                              d1=f'周环比 {s["wow"]:+.2f}%' if s["wow"] is not None else "—",
                              cls="up" if (s["wow"] or 0) > 0 else ("down" if (s["wow"] or 0) < 0 else "flat"),
                              d2=f'<i>年内</i> {chg(c(k)):+.2f}%',
                              spark=spark(c(k), cc),
                              src=f'Drewry · {s["d"]}', color=cc))
        return kpi2(items)

    w1 = trend("w1", "WCI 综合指数", "USD/FEU",
                   [("WCI 综合", ds, c("wci"))], [C_RED])
    w2 = trend("w2", "四条上海出口航线", "USD/FEU",
                   [(nm, ds, c(k)) for k, nm, _ in DR_ROUTES],
                   [cc for _, _, cc in DR_ROUTES])
    w3 = bars("w3", "WCI 综合周环比", "%", ds, c("wow"))

    sign, nstr = _streak(c("wci"))
    w1_ann = (f'本期 <b>{sw["v"]:,.0f}</b>（周环比 <b>{sw["wow"]:+.2f}%</b>，官方概述取整 '
              f'<b>{sw["wow"]:.0f}%</b>）' +
              (f'，已连续 <b>{nstr} 周{_dir_word(sign)}</b>' if nstr >= 2 else "") +
              f'；年内高点 <b>{sw["hi"]:,.0f}</b>（{sw["hi_d"]}）、低点 <b>{sw["lo"]:,.0f}</b>'
              f'（{sw["lo_d"]}），当前距高点 <b>{pct(sw["hi"], sw["v"]):+.2f}%</b>。')

    wows = [(nm, rs[k]["wow"]) for k, nm, _ in DR_ROUTES if rs[k] and rs[k]["wow"] is not None]
    downs = [x for x in wows if x[1] < 0]
    ups = [x for x in wows if x[1] > 0]
    flats = [x for x in wows if x[1] == 0]
    worst = min(wows, key=lambda x: x[1]) if wows else None
    best = max(wows, key=lambda x: x[1]) if wows else None
    w2_ann = (f'四条航线 <b>{len(downs)}</b> 跌 / <b>{len(flats)}</b> 平 / <b>{len(ups)}</b> 涨；'
              + (f'周涨跌幅最低为 <b>{worst[0]} {worst[1]:+.2f}%</b>，' if worst else "")
              + (f'最高为 <b>{best[0]} {best[1]:+.2f}%</b>。' if best else "")
              + "综合指数覆盖八条航线，图中仅列上海出口的四条。")

    bw = [(r["d"], r["wow"]) for r in dr if r["wow"] is not None]
    bmax = max(bw, key=lambda x: x[1]) if bw else None
    bmin = min(bw, key=lambda x: x[1]) if bw else None
    w3_ann = (f'本期 <b>{sw["wow"]:+.2f}%</b>；全部 {len(bw)} 期中单周最大涨幅 '
              f'<b>{bmax[1]:+.2f}%</b>（{bmax[0]}）、最大跌幅 <b>{bmin[1]:+.2f}%</b>（{bmin[0]}）；'
              f'上涨 <b>{sum(1 for _, v in bw if v > 0)}</b> 周、下跌 '
              f'<b>{sum(1 for _, v in bw if v < 0)}</b> 周。') if bmax and bmin else ""

    wtab = route_table(
        "分航线当期对照（USD/FEU）",
        ["航线", "本期", "上期", "周环比", "年内低", "年内高"],
        [("WCI 综合", f'{sw["v"]:,.0f}', f'{sw["v0"]:,.0f}', sw["wow"],
          f'{sw["lo"]:,.0f}', f'{sw["hi"]:,.0f}')]
        + [(nm, f'{rs[k]["v"]:,.0f}', f'{rs[k]["v0"]:,.0f}', rs[k]["wow"],
            f'{rs[k]["lo"]:,.0f}', f'{rs[k]["hi"]:,.0f}')
           for k, nm, _ in DR_ROUTES if rs[k]],
        note="「周环比」按本表相邻两期实际值计算，与官方取整表述可能有 ±0.5pct 差异；"
             "「年内」区间取本表已录期次的最小/最大值。")

    blk_wci = blk("wci", "WCI", "世界集装箱运价指数",
                  "World Container Index · 8 条东西向主干航线加权即期价",
                  f'数据截止 <b>{sw["d"]}</b><br>Drewry 官网 · 每周四',
                  kps_block(f'本期要点 · {sw["d"]}', an.get("WCI"),
                            "本期官方要点尚未录入，下图注解仅由本表数据计算。")
                  + kpi_wci()
                  + '<div class="chart-grid">'
                  + chart_ann("WCI 综合指数", w1, w1_ann,
                              "综合指数覆盖八条航线")
                  + chart_ann("四条上海出口航线", w2, w2_ann,
                              "点击航线名称可单独显示或隐藏曲线")
                  + chart_ann("WCI 综合周环比", w3, w3_ann, "正值红、负值绿")
                  + wtab
                  + "</div>"
                  + '<div class="note">WCI 是<b>即期运价</b>（USD/FEU，不含长协与码头操作费），'
                    f'每周四发布，覆盖 8 条东西向主干航线；本表只录 4 条上海出口航线，'
                    f'另 4 条回程方向（鹿/洛/热/纽→上海）未录入。'
                    f'<b>WCI 反映的是即期市场，中远海控收入仍有相当比例来自长协，'
                    f'因此它是运价的先行指标而非收入直接映射。</b></div>')

    # ================================================================ ② IACI
    def kpi_iaci():
        items = [dict(name="IACI 综合", v=f'{si["v"]:,.0f}', unit="USD/40ft",
                      d1=f'周环比 {si["wow"]:+.2f}%',
                      cls="up" if si["wow"] > 0 else "down",
                      d2=f'<i>年内</i> {chg(c("iaci")):+.2f}%',
                      spark=spark(c("iaci"), C_RED),
                      src=f'Drewry · {si["d"]}', color=C_RED)]
        for k, nm, cc in [DR_IROUTES[0], DR_IROUTES[2], DR_IBACK[0]]:
            s = irs[k]
            if not s:
                continue
            items.append(dict(name=nm, v=f'{s["v"]:,.0f}', unit="USD/40ft",
                              d1=f'周环比 {s["wow"]:+.2f}%' if s["wow"] is not None else "—",
                              cls="up" if (s["wow"] or 0) > 0 else ("down" if (s["wow"] or 0) < 0 else "flat"),
                              d2=f'<i>年内</i> {chg(c(k)):+.2f}%',
                              spark=spark(c(k), cc),
                              src=f'Drewry · {s["d"]}', color=cc))
        return kpi2(items)

    dr_q = [x for x in dr if x["iaci"] is not None]
    dr_w = [x for x in dr if x["iaci_wow"] is not None]
    dr_ir = [x for x in dr if x["r_np"] is not None]
    qd = [x["d"] for x in dr_q]
    rd = [x["d"] for x in dr_ir]
    i1 = trend("i1", "IACI 综合指数", "USD/40ft",
                   [("IACI 综合", qd, [x["iaci"] for x in dr_q])], [C_RED])
    i2 = bars("i2", "IACI 综合周环比", "%",
                 [x["d"] for x in dr_w], [x["iaci_wow"] for x in dr_w])
    i3 = trend("i3", "上海出发四条航线", "USD/40ft",
                   [(nm, rd, [x[k] for x in dr_ir]) for k, nm, _ in DR_IROUTES],
                   [cc for _, _, cc in DR_IROUTES])
    i4 = trend("i4", "回程 / 区域内四条航线", "USD/40ft",
                   [(nm, rd, [x[k] for x in dr_ir]) for k, nm, _ in DR_IBACK],
                   [cc for _, _, cc in DR_IBACK])

    outbound = [(nm, irs[k]["wow"]) for k, nm, _ in DR_IROUTES if irs[k] and irs[k]["wow"] is not None]
    inbound = [(nm, irs[k]["wow"]) for k, nm, _ in DR_IBACK if irs[k] and irs[k]["wow"] is not None]
    iworst = min(outbound, key=lambda x: x[1], default=None)
    ibest = max(inbound, key=lambda x: x[1], default=None)
    i1_ann = (f'本期 <b>{si["v"]:,.0f}</b>（{si["v"] - si["v0"]:+,.0f} 美元 / '
              f'<b>{si["wow"]:+.2f}%</b>）；'
              f'年内高点 <b>{si["hi"]:,.0f}</b>（{si["hi_d"]}）、低点 <b>{si["lo"]:,.0f}</b>'
              f'（{si["lo_d"]}），当前距高点 <b>{pct(si["hi"], si["v"]):+.2f}%</b>。')
    i2_ann = (f'本期 <b>{si["wow"]:+.2f}%</b>；全部 {len(dr_w)} 期中上涨 '
              f'<b>{sum(1 for x in dr_w if x["iaci_wow"] > 0)}</b> 期、下跌 '
              f'<b>{sum(1 for x in dr_w if x["iaci_wow"] < 0)}</b> 期；'
              f'单期最大涨幅 <b>{max(x["iaci_wow"] for x in dr_w):+.2f}%</b>、'
              f'最大跌幅 <b>{min(x["iaci_wow"] for x in dr_w):+.2f}%</b>。') if dr_w else ""
    i3_ann = (f'上海出发四条中 <b>{sum(1 for k, _, _ in DR_IROUTES if irs[k]["wow"] < 0)}</b> 条下跌；'
              + (f'周涨跌幅最低为 <b>{iworst[0]} {iworst[1]:+.2f}%</b>。' if iworst else "")
              + f'该组量级 {min(irs[k]["lo"] for k, _, _ in DR_IROUTES):,.0f}–'
                f'{max(irs[k]["hi"] for k, _, _ in DR_IROUTES):,.0f} 美元/40ft，是中国出口方向的报价中枢。')
    i4_ann = (f'回程线绝对量级仅 <b>{min(irs[k]["lo"] for k, _, _ in DR_IBACK):,.0f}–'
              f'{max(irs[k]["hi"] for k, _, _ in DR_IBACK):,.0f}</b> 美元/40ft；'
              + (f'本期 <b>{ibest[0]} {ibest[1]:+.2f}%</b> 涨幅看似最大，' if ibest and ibest[1] > 5 else "")
              + '<b>但基数只有百美元级，单周波动可轻易超过 ±15%，方向意义远弱于上海出口航线，'
                '不可用作运价趋势判断。</b>')

    itab = route_table(
        "8 条分航线当期对照（USD/40ft）",
        ["航线", "本期", "上期", "周环比", "年内低", "年内高"],
        [(nm, f'{irs[k]["v"]:,.0f}', f'{irs[k]["v0"]:,.0f}', irs[k]["wow"],
          f'{irs[k]["lo"]:,.0f}', f'{irs[k]["hi"]:,.0f}')
         for k, nm, _ in DR_IROUTES + DR_IBACK if irs[k]],
        note="默认按上海出发和回程分组。点击周环比可对全部航线排序。", wide=True)

    blk_iaci = blk("iaci", "IACI", "亚洲区内集装箱运价指数",
                   "Intra-Asia Container Index · 18 条航线专属指数 + 综合",
                   f'数据截止 <b>{si["d"]}</b><br>Drewry 官网 · 每周四',
                   kps_block(f'本期要点 · {si["d"]}', an.get("IACI"),
                             "本期官方要点尚未录入，下图注解仅由本表数据计算。")
                   + kpi_iaci()
                  + '<div class="chart-grid">'
                  + chart_ann("IACI 综合指数", i1, i1_ann,
                              "区内运价按每个 40 英尺集装箱计价")
                  + chart_ann("IACI 综合周环比", i2, i2_ann, "正值红、负值绿")
                  + chart_ann("上海出发四条航线", i3, i3_ann, "中国出口方向")
                  + chart_ann("回程 / 区域内四条航线", i4, i4_ann, "回程方向 · 与左图分列因量级相差一个数量级")
                  + itab
                  + "</div>"
                   + '<div class="note">IACI 由 <b>18 条航线专属指数 + 1 个综合指数</b>构成，'
                     '单位美元/40ft，不含起运港与目的港码头操作费（THC），2026-01-02 起由双周改为周更。'
                     f'本表录综合 {len(dr_q)} 期、分航线 {len(dr_ir)} 期（8 条），'
                     '<b>并非 18 条全覆盖，因此不可由这 8 条反算综合指数</b>。'
                     'IACI 只覆盖亚洲区内航线，与 WCI 的东西向干线是两套独立市场，'
                     '不构成同一运价的短长期关系。</div>')

    # ================================================================ ③ CST
    cst_row = _row_at(dr, sb["d"]) if sb else dr[-1]
    win = cst_row.get("window") or ""
    # CST 每周五发布，比 WCI/IACI（周四）晚一天；表内按周四日期归并，页面须显示真实截止日
    cst_asof = ((an.get("CST") or {}).get("asof")
                or next((x for x in reversed(dsc) if x), ds[-1]))

    def kpi_cst():
        items = []
        if sb:
            items.append(dict(name="未来五周停航率", v=f'{sb["v"]:.0f}', unit="%",
                              d1=f'较上期 {(sb["v"] - sb["v0"]):+.1f}pct' if sb["v0"] is not None else "—",
                              cls="up" if sb["v"] > sb["v0"] else "down",
                              d2=f'<i>年内</i> {sb["lo"]:.0f}–{sb["hi"]:.0f}%',
                              spark=spark(c("blank"), C_TEAL),
                              src=f'Drewry CST · {cst_asof}', color=C_TEAL))
        if spl:
            items.append(dict(name="计划航次", v=f'{spl["v"]:,.0f}', unit="班",
                              d1=f'较上期 {spl["v"] - spl["v0"]:+,.0f} 班' if spl["v0"] else "—",
                              cls="up" if spl["v"] > spl["v0"] else "down",
                              d2=f'<i>覆盖</i> {esc(win)}',
                              spark=spark(c("planned"), C_GRAY),
                              src=f'Drewry CST · {cst_asof}', color=C_GRAY))
        if sbn:
            items.append(dict(name="停航航次", v=f'{sbn["v"]:,.0f}', unit="班",
                              d1=f'较上期 {sbn["v"] - sbn["v0"]:+,.0f} 班' if sbn["v0"] else "—",
                              cls="up" if sbn["v"] > sbn["v0"] else "down",
                              d2=f'<i>实际比值</i> {sbn["v"] / spl["v"] * 100:.2f}%' if spl else "",
                              spark=spark(c("blank_n"), C_AMBER),
                              src=f'Drewry CST · {cst_asof}', color=C_AMBER))
        if so:
            items.append(dict(name="按计划营运率", v=f'{so["v"]:.0f}', unit="%",
                              d1=f'较上期 {(so["v"] - so["v0"]):+.1f}pct' if so["v0"] is not None else "—",
                              cls="up" if so["v"] > so["v0"] else "down",
                              d2=f'<i>年内</i> {so["lo"]:.0f}–{so["hi"]:.0f}%',
                              spark=spark(c("ontime"), C_BLUE),
                              src=f'Drewry CST · {cst_asof}', color=C_BLUE))
        return kpi2(items)

    c1 = trend("c1", "未来五周停航率", "%",
                   [("停航率", dsc, c("blank"))], [C_RED])
    c2 = trend("c2", "未来五周停航航次", "班",
                   [("停航航次", dsc, c("blank_n"))], [C_AMBER],
                   zero=True)
    c3 = trend("c3", "分航线取消量占比", "%",
                   [("跨太平洋东行", dsc, c("blank_tp")),
                    ("亚洲-北欧/地中海", dsc, c("blank_ae")),
                    ("跨大西洋", dsc, c("blank_ta"))],
                   [C_RED, C_TEAL, C_AMBER])

    s_tp, s_ae, s_ta = stats(dr, "blank_tp"), stats(dr, "blank_ae"), stats(dr, "blank_ta")
    d_blank = (sb["v"] - sb["v0"]) if (sb and sb["v0"] is not None) else 0
    c1_ann = (f'未来五周停航率 <b>{sb["v"]:.0f}%</b>（上期 {sb["v0"]:.0f}%，'
              f'<b>{d_blank:+.0f}pct</b>）；年内区间 <b>{sb["lo"]:.0f}–{sb["hi"]:.0f}%</b>，'
              f'高点在 {sb["hi_d"]}。对应按计划营运率 <b>{so["v"]:.0f}%</b>'
              f'（上期 {so["v0"]:.0f}%）——两者互为补数，'
              + ("停航率上升说明船司在主动收紧运力托价。" if d_blank > 0 else
                 ("停航率持平，运力投放节奏未变。" if d_blank == 0 else
                  "停航率下降说明运力在回归航线。"))
              ) if sb and so else ""
    c2_ann = (f'计划 <b>{spl["v"]:,.0f}</b> 班、停航 <b>{sbn["v"]:,.0f}</b> 班，'
              f'实际比值 <b>{sbn["v"] / spl["v"] * 100:.2f}%</b>（表内取整 {sb["v"]:.0f}%）；'
              f'停航航次年内 <b>{sbn["lo"]:,.0f}–{sbn["hi"]:,.0f}</b> 班，而计划航次稳定在 '
              f'<b>{spl["lo"]:,.0f}–{spl["hi"]:,.0f}</b> 班——'
              f'<b>计划航次几乎不动，停航航次才是波动来源，故只画停航航次</b>。') if spl and sbn and sb else ""
    c3_ann = (f'本期结构：亚欧 <b>{s_ae["v"]:.0f}%</b>（上期 {s_ae["v0"]:.0f}%）、'
              f'跨太 <b>{s_tp["v"]:.0f}%</b>（上期 {s_tp["v0"]:.0f}%）、'
              f'跨大西洋 <b>{s_ta["v"]:.0f}%</b>（上期 {s_ta["v0"]:.0f}%）；'
              f'跨大西洋占比年内区间 <b>{s_ta["lo"]:.0f}–{s_ta["hi"]:.0f}%</b>。') if s_tp and s_ae and s_ta else ""

    ctab = grid_table("最近 9 期停航计划", ["发布日期", "覆盖周", "计划航次", "停航航次", "停航率"],
                      [[r["d_cst"], esc(r["window"]), _count(r["planned"]), _count(r["blank_n"]),
                        _count(r["blank"], "%")] for r in
                       [r for r in dr if r["d_cst"] and r["blank"] is not None][-9:]],
                      note="每期覆盖未来五周，窗口存在重叠，航次不可跨期累加。", wide=False)
    blk_cst = blk("cst", "CST", "取消航次追踪",
                  "Cancelled Sailings Tracker · 未来五周东西向主干航线",
                  f'覆盖周 <b>{esc(win)}</b> · 数据截止 <b>{cst_asof}</b>'
                  f'<br>Drewry 官网 · 每周五' + (" · 本周数据待更新" if dr[-1]["d_cst"] is None else ""),
                  kps_block(f'本期要点 · {cst_asof}', an.get("CST"),
                            "本期官方要点尚未录入，下图注解仅由本表数据计算。")
                  + kpi_cst()
                  + '<div class="chart-grid">'
                  + chart_ann("未来五周停航率", c1, c1_ann,
                              f"覆盖 {win} · 停航率＝停航÷计划，为前瞻值")
                  + chart_ann("未来五周停航航次", c2, c2_ann, "停航航次为波动来源")
                  + chart_ann("分航线取消量占比", c3, c3_ann, "三项合计约 100%")
                  + ctab
                  + "</div>"
                  + '<div class="note">停航率按每次公告中未来五周的计划航次计算。'
                    '统计覆盖跨太平洋东行、亚欧和跨大西洋航线。分航线占比以全部取消航次为分母，'
                    '不能用作单条航线的停航率。</div>')

    # ================================================================ ④ RST
    # Red Sea Diversion Tracker：唯一的「绕航退潮」周度定量来源，双周更新
    rst = read_rst()
    blk_rst = ""
    if rst:
        rs = []
        for x in rst:
            tot = (x["suez"] or 0) + (x["cape"] or 0)
            rs.append(dict(d=x["d"], suez=x["suez"], cape=x["cape"],
                           total=tot or None,
                           share=(x["suez"] / tot * 100) if tot else None,
                           ae_share=x["ae_share"]))
        rd = [x["d"] for x in rs]
        ss, sc = stats(rs, "suez"), stats(rs, "cape")
        st, ssh = stats(rs, "total"), stats(rs, "share")
        sa = next((x for x in reversed(rs) if x["ae_share"] is not None), None)
        r_asof = (an.get("RST") or {}).get("asof") or ss["d"]

        def kpi_rst():
            return kpi2([
                dict(name="经苏伊士", v=f'{ss["v"]:,.0f}', unit="艘/周",
                     d1=f'较上周 {ss["v"] - ss["v0"]:+.0f} 艘',
                     cls="up" if ss["v"] > ss["v0"] else "down",
                     d2=f'<i>样本</i> {ss["lo"]:,.0f}–{ss["hi"]:,.0f}',
                     spark=spark([x["suez"] for x in rs], C_RED),
                     src=f'Drewry RST · {r_asof}', color=C_RED),
                dict(name="经好望角", v=f'{sc["v"]:,.0f}', unit="艘/周",
                     d1=f'较上周 {sc["v"] - sc["v0"]:+.0f} 艘',
                     cls="up" if sc["v"] > sc["v0"] else "down",
                     d2=f'<i>样本</i> {sc["lo"]:,.0f}–{sc["hi"]:,.0f}',
                     spark=spark([x["cape"] for x in rs], C_BLUE),
                     src=f'Drewry RST · {r_asof}', color=C_BLUE),
                dict(name="苏伊士通行占比", v=f'{ssh["v"]:.1f}', unit="%",
                     d1=f'较上周 {ssh["v"] - ssh["v0"]:+.1f}pct',
                     cls="up" if ssh["v"] > ssh["v0"] else "down",
                     d2=f'<i>样本</i> {ssh["lo"]:.1f}–{ssh["hi"]:.1f}%',
                     spark=spark([x["share"] for x in rs], C_TEAL),
                     src="苏伊士÷（苏伊士+好望角）· 按艘数", color=C_TEAL),
                dict(name="亚欧运力经苏伊士", v=f'{sa["ae_share"]:.0f}' if sa else "—",
                     unit="%",
                     d1="官方仅给出当期值", cls="flat",
                     d2="<i>口径</i> 运力份额，非艘数",
                     spark="", src=f'Drewry RST · {sa["d"] if sa else r_asof}',
                     color=C_PURPLE),
            ])

        r1 = trend("r1", "经苏伊士 vs 经好望角（周度通航艘数）", "艘/周",
                       [("经苏伊士", rd, [x["suez"] for x in rs]),
                        ("经好望角", rd, [x["cape"] for x in rs])],
                       [C_RED, C_BLUE], zero=True)
        r2 = trend("r2", "苏伊士通行占比", "%",
                       [("苏伊士占比", rd, [x["share"] for x in rs])],
                       [C_TEAL])
        r3 = trend("r3", "两线合计通行艘数", "艘/周",
                       [("合计", rd, [x["total"] for x in rs])],
                       [C_GRAY], zero=True)

        dip = min(rs, key=lambda x: x["total"] or 9e9)
        r1_ann = (f'本期经苏伊士 <b>{ss["v"]:,.0f}</b> 艘、经好望角 <b>{sc["v"]:,.0f}</b> 艘，'
                  f'合计 <b>{st["v"]:,.0f}</b> 艘；苏伊士较上周 '
                  f'<b>{ss["v"] - ss["v0"]:+.0f}</b> 艘，占两线合计 '
                  f'<b>{ssh["v"]:.1f}%</b>。官方另称同比 <b>+130%</b>。')
        r2_ann = (f'苏伊士通行占比 <b>{ssh["v"]:.1f}%</b>（上周 {ssh["v0"]:.1f}%，'
                  f'<b>{ssh["v"] - ssh["v0"]:+.1f}pct</b>）；样本区间 '
                  f'<b>{ssh["lo"]:.1f}–{ssh["hi"]:.1f}%</b>，低点 {ssh["lo_d"]}、高点 {ssh["hi_d"]}。'
                  + (f'占比已从低点回升 <b>{ssh["v"] - ssh["lo"]:.1f}pct</b>，'
                     '即绕航退潮在数量层面已经发生。' if ssh["v"] > ssh["lo"] else ""))
        r3_ann = (f'两线合计 <b>{st["v"]:,.0f}</b> 艘/周，样本区间 <b>{st["lo"]:,.0f}–{st["hi"]:,.0f}</b>。'
                  f'该值的<b>稳定性</b>决定前两张图的可比性：合计应大致恒定，'
                  f'只是货量在两线之间重新分配。'
                  f'异常周 <b>{dip["d"]}</b> 合计仅 <b>{dip["total"]:,.0f}</b> 艘（下一周即回补），'
                  f'疑节假日短周或数据缺报，<b>勿读作航线切换</b>。')

        # 最近 9 周逐周对照
        def _d_cell(p):
            if p is None:
                return '<span class="flat">—</span>'
            cls = "up" if p > 0 else ("down" if p < 0 else "flat")
            ar = "▲" if p > 0 else ("▼" if p < 0 else "")
            return f'<span class="{cls}">{p:+.1f}%{ar}</span>'

        tail = rs[-9:]
        rows_t = []
        for i, x in enumerate(tail):
            pos = len(rs) - len(tail) + i
            prev = rs[pos - 1]["suez"] if pos else None
            wow = (x["suez"] / prev - 1) * 100 if prev else None
            rows_t.append([esc(x["d"]), f'{x["suez"]:,.0f}', f'{x["cape"]:,.0f}',
                           f'{x["total"]:,.0f}', f'{x["share"]:.1f}%', _d_cell(wow)])
        rtab = grid_table("最近 9 周逐周对照",
                          ["周结束日", "经苏伊士", "经好望角", "合计", "苏伊士占比", "苏伊士周环比"],
                          rows_t, wide=False,
                          note="「经苏伊士周环比」按本表相邻两周计算；官方仅公布当期艘数与同比，不逐期给出周环比。")

        blk_rst = blk("rst", "RST", "红海绕航追踪",
                      "Red Sea Diversion Tracker · 苏伊士 vs 好望角 集装箱船通行",
                      f'周结束日 <b>{rd[-1]}</b> · 发布于 {r_asof}<br>Drewry 官网 · 每两周周二',
                      kps_block(f'本期要点 · {r_asof}', an.get("RST"),
                                "本期官方要点尚未录入，下图注解仅由本表数据计算。")
                      + kpi_rst()
                      + '<div class="chart-grid">'
                      + chart_ann("经苏伊士 vs 经好望角", r1, r1_ann,
                                  "按周统计全集装箱船通行艘数")
                      + chart_ann("苏伊士通行占比", r2, r2_ann, "按艘数计算，非运力口径")
                      + chart_ann("两线合计通行艘数", r3, r3_ann, "稳定性校验：合计应大致恒定")
                      + rtab
                      + "</div>"
                      + '<div class="note">通行艘数由官网图表估读，误差约 ±3 艘。'
                        '苏伊士通行占比按两条路径的船舶艘数计算，亚欧运力占比按运力计算，两者分母不同。</div>')

    # ================================================================ 组装
    foot = (f'<div class="foot"><span>数据来源：Drewry World Container Index / Intra-Asia Container '
            f'Index / Cancelled Sailings Tracker / Red Sea Diversion Tracker 官网；'
            f'本期要点为官方原文提炼，RST 艘数为图表数字化。</span>'
            f'<span>更新：WCI 与 IACI 每周四、CST 每周五、RST 每两周周二；'
            f'本页由 build_weekly_pages.py 从 xlsx 重建，非实时。</span></div>')
    doc = weekly_page("Drewry", "运价与停航", [
        ("wci", "WCI 运价", blk_wci), ("iaci", "IACI 亚洲", blk_iaci),
        ("cst", "CST 停航", blk_cst), ("rst", "RST 绕航", blk_rst),
    ], foot)
    open(OUT_DR, "w", encoding="utf-8").write(doc)
    return OUT_DR, doc, n_period, sum(len((an.get(k) or {}).get("points") or [])
                                     for k in ("WCI", "IACI", "CST", "RST"))

# ---------------------------------------------------------------- 页面 B
# ---------------------------------------------------------------- 页面 B
def _chg_txt(s, unit="%", what="较上期"):
    """stats() → (文案, 配色类)。"""
    if not s or s.get("wow") is None:
        return "—", "flat"
    w = s["wow"]
    cls = "up" if w > 0 else ("down" if w < 0 else "flat")
    return f"{what} {w:+.2f}{unit}", cls


def al_points_global(al):
    """全球运力块的「本期要点」。

    Alphaliner 官网只给数字、**没有任何文字洞察**，因此这一块的分析全部由本表数据生成，
    每期自动刷新，不依赖人工撰写。返回 (标题, [要点])。
    """
    g = [r for r in al if r["fleet"]]
    if len(g) < 3:
        return "", []
    c, p = g[-1], g[0]
    ytd = pct(p["fleet"], c["fleet"])
    tp = [(r["d"], r["tp"]) for r in g if r["tp"]]
    fe = [(r["d"], r["fe"]) for r in g if r["fe"]]
    ta = [(r["d"], r["ta"]) for r in g if r["ta"]]
    tp_max = max(tp, key=lambda x: x[1]) if tp else None
    fe_max = max(fe, key=lambda x: x[1]) if fe else None
    ta_max = max(ta, key=lambda x: x[1]) if ta else None
    per = p["per_ship"] or 0
    ratio = (c["fully"] / c["fleet"] * 100) if c.get("fully") else None
    gap = (c["fleet"] - c["fully"]) if c.get("fully") else None
    gaps = [(_ord(g[i + 1]["d"]) - _ord(g[i]["d"])) for i in range(len(g) - 1)]
    med = sorted(gaps)[len(gaps) // 2]

    title = ("全球运力 %.1f 万TEU 创年内新高，三大干线仅跨大西洋收缩" % (c["fleet"] / 1e4))
    pts = [
        "全球在运营运力 %.1f 万TEU（年初至今 %+.2f%%），本期即年内峰值；在运营船舶 %s 艘（%+.2f%%）。"
        % (c["fleet"] / 1e4, ytd, f"{c['ships']:,.0f}", pct(p["ships"], c["ships"])),
        "单船平均 %.0f TEU/艘（年初 %.0f）：运力增速快于艘数增速，增量主要来自大型化而非单纯加船。"
        % (c["fleet"] / c["ships"], per),
        "全集装箱船 %.1f 万TEU（%+.2f%%），占全部在运营运力的 %.1f%%；差额 %.1f 万TEU 为非全集装箱船。"
        % (c["fully"] / 1e4, pct(p["fully"], c["fully"]), ratio, gap / 1e4),
        "干线投放分化：跨太平洋 %.1f 万TEU/周（%+.1f%%，峰 %.1f @%s）、远东-欧洲 %.1f 万（%+.1f%%，峰 %.1f @%s）、"
        "跨大西洋 %.1f 万（%+.1f%%，峰值即年初 %.1f）——亚欧与跨太在加投，跨大西洋在撤线。"
        % (c["tp"] / 1e4, pct(p["tp"], c["tp"]), tp_max[1] / 1e4, tp_max[0],
           c["fe"] / 1e4, pct(p["fe"], c["fe"]), fe_max[1] / 1e4, fe_max[0],
           c["ta"] / 1e4, pct(p["ta"], c["ta"]), ta_max[1] / 1e4),
        "快照为**不定期**更新（间隔 %d–%d 天，中位 %d 天），x 轴按真实日期定位；"
        "不宜把它当等距周序列做差分或求周环比均值。" % (min(gaps), max(gaps), med),
    ]
    return title, pts


def al_points_cosco(al):
    """COSCO 块的「本期要点」——同样由数据生成，重点落在份额与订单这两个前瞻量上。"""
    g = [r for r in al if r["cosco"] and r["fleet"]]
    if len(g) < 3:
        return "", []
    c, p = g[-1], g[0]
    sh = [(r["d"], r["share"]) for r in g if r["share"] is not None]
    sh_lo, sh_hi = min(sh, key=lambda x: x[1]), max(sh, key=lambda x: x[1])
    orders = [(r["d"], r["order_pct"]) for r in g if r["order_pct"] is not None]
    op_hi = max(orders, key=lambda x: x[1]) if orders else None
    g_ytd = pct(p["fleet"], c["fleet"])
    c_ytd = pct(p["cosco"], c["cosco"])

    title = ("份额稳在 %.2f%%，订单占现有运力 %.1f%%——2027 年后运力增速大概率反超行业"
             % (c["share"], c["order_pct"] or 0))
    pts = [
        "中远运力 %.1f 万TEU（%+.2f%%）、%s 艘，全球排名第 %d；增速慢于行业的 %+.2f%%，"
        "份额由 %.2f%% 微降至 %.2f%%。"
        % (c["cosco"] / 1e4, c_ytd, f"{c['cosco_ships']:,.0f}", c["rank"] or 0,
           g_ytd, p["share"], c["share"]),
        "份额年内区间 %.2f%%（%s）～%.2f%%（%s），振幅不足 %.2f 个百分点——"
        "相对位置基本锁定，行业扩张主要由头部与他司推动，而非中远。"
        % (sh_lo[1], sh_lo[0], sh_hi[1], sh_hi[0], sh_hi[1] - sh_lo[1]),
        "自有 %.1f 万 + 租入 %.1f 万TEU，租入占比 %.1f%%（年初 %.1f%%），运力结构一年未变。"
        % (c["owned"] / 1e4, (c["chart"] or 0) / 1e4, c["chart_pct"] or 0, p["chart_pct"] or 0),
        "手持订单 %.1f 万TEU／%s 艘，占现有运力 %.1f%%（年内峰值 %.1f%% @%s），"
        "在头部承运人里属高位。"
        % ((c["order"] or 0) / 1e4, f"{c['order_ships']:,.0f}", c["order_pct"] or 0,
           op_hi[1] if op_hi else 0, op_hi[0] if op_hi else "—"),
        "含义：若订单按期交付，运力两年内将增长约 %.0f%%，远高于行业 %.1f%% 的年增速——"
        "份额大概率上行，但同时压低行业运价中枢。**这是本页唯一具前瞻性的信号。**"
        % (c["order_pct"] or 0, g_ytd),
    ]
    return title, pts


def build_alphaliner():
    al = read_alphaliner()
    an = read_analysis(AL_XLSX)
    ds = col(al, "d")
    c = lambda k: col(al, k)
    wan = lambda seq: [v / 10000 if v is not None else None for v in seq]

    fleet_w, fully_w = wan(c("fleet")), wan(c("fully"))
    cosco_w, owned_w, chart_w, order_w = (wan(c("cosco")), wan(c("owned")),
                                          wan(c("chart")), wan(c("order")))
    ta_w, tp_w, fe_w = wan(c("ta")), wan(c("tp")), wan(c("fe"))
    idx_fleet = [v / fleet_w[0] * 100 if v else None for v in fleet_w]
    idx_cosco = [v / cosco_w[0] * 100 if v else None for v in cosco_w]

    sg = stats(al, "fleet")
    ss = stats(al, "ships")
    sf = stats(al, "fully")
    sp = stats(al, "per_ship")
    sta, stp, sfe = stats(al, "ta"), stats(al, "tp"), stats(al, "fe")
    sc = stats(al, "cosco")
    ssh, sord, sop = stats(al, "share"), stats(al, "order"), stats(al, "order_pct")
    scop = stats(al, "chart_pct")
    cp0 = c("chart_pct")[0]        # 年初租入占比

    # 本期要点：优先用 xlsx 里同期的官方/人工版本，否则用数据生成版
    def _kps(src):
        a = an.get(src)
        gen = al_points_global(al) if src == "全球" else al_points_cosco(al)
        if a and a.get("asof") == ds[-1] and a.get("points"):
            return a
        return dict(asof=ds[-1], title=gen[0], points=gen[1])

    # ============================================================ ① 全球
    def kpi_g():
        items = [
            dict(name="全球在运营运力", v=f'{sg["v"] / 1e4:,.1f}', unit="万TEU",
                 d1=_chg_txt(sg)[0], cls=_chg_txt(sg)[1],
                 d2=f'<i>年内</i> {chg(c("fleet")):+.2f}%',
                 spark=spark(fleet_w, C_TEAL), src=f'Alphaliner · {sg["d"]}', color=C_TEAL),
            dict(name="全集装箱船运力", v=f'{sf["v"] / 1e4:,.1f}', unit="万TEU",
                 d1=_chg_txt(sf)[0], cls=_chg_txt(sf)[1],
                 d2=f'<i>年内</i> {chg(c("fully")):+.2f}%',
                 spark=spark(fully_w, C_BLUE), src=f'Alphaliner · {sf["d"]}', color=C_BLUE),
            dict(name="全球在运营船舶", v=f'{ss["v"]:,.0f}', unit="艘",
                 d1=_chg_txt(ss)[0], cls=_chg_txt(ss)[1],
                 d2=f'<i>年内</i> {chg(c("ships")):+.2f}%',
                 spark=spark(c("ships"), C_GRAY), src=f'Alphaliner · {ss["d"]}', color=C_GRAY),
            dict(name="单船平均运力", v=f'{sp["v"]:,.0f}', unit="TEU/艘",
                 d1=_chg_txt(sp)[0], cls=_chg_txt(sp)[1],
                 d2=f'<i>年内</i> {chg(c("per_ship")):+.2f}%',
                 spark=spark(c("per_ship"), C_AMBER), src=f'Alphaliner · {sp["d"]}', color=C_AMBER),
        ]
        return kpi2(items)

    g1 = trend("g1", "全球船队运力", "万TEU",
                   [("全部在运营", ds, fleet_w), ("全集装箱船", ds, fully_w)],
                   [C_TEAL, C_BLUE])
    g2 = trend("g2", "三大干线周运力投放", "万TEU",
                   [("跨太平洋", ds, tp_w), ("远东-欧洲", ds, fe_w), ("跨大西洋", ds, ta_w)],
                   [C_RED, C_BLUE, C_GRAY])
    g3 = trend("g3", "单船平均运力（大型化）", "TEU/艘",
                   [("单船平均", ds, c("per_ship"))], [C_AMBER])
    g4 = trend("g4", "在运营船舶数与全集装箱船", "艘",
                   [("在运营船舶", ds, c("ships")), ("其中全集装箱船", ds, c("fully_ships"))],
                   [C_GRAY, C_BLUE])

    share_gap = (sf["v"] / sg["v"] * 100) if sg["v"] else 0
    g1_ann = (f'本期全部在运营 <b>{sg["v"] / 1e4:,.1f}</b> 万TEU、全集装箱船 '
              f'<b>{sf["v"] / 1e4:,.1f}</b> 万TEU，后者占比 <b>{share_gap:.1f}%</b>，'
              f'差额 <b>{(sg["v"] - sf["v"]) / 1e4:,.1f}</b> 万TEU 为非全集装箱船。'
              f'两条线几乎平行，说明运力增长几乎全部来自集装箱船本身。')
    g2_ann = (f'跨太平洋 <b>{stp["v"] / 1e4:,.1f}</b> 万TEU/周（{_chg_txt(stp)[0]}）、'
              f'远东-欧洲 <b>{sfe["v"] / 1e4:,.1f}</b> 万（{_chg_txt(sfe)[0]}）、'
              f'跨大西洋 <b>{sta["v"] / 1e4:,.1f}</b> 万（{_chg_txt(sta)[0]}）。'
              f'年内跨太 <b>{pct(c("tp")[0], stp["v"]):+.1f}%</b>、欧线 '
              f'<b>{pct(c("fe")[0], sfe["v"]):+.1f}%</b>、大西洋 '
              f'<b>{pct(c("ta")[0], sta["v"]):+.1f}%</b>——'
              f'唯一在撤线的是跨大西洋。')
    g3_ann = (f'单船平均由 <b>{c("per_ship")[0]:,.0f}</b> 升至 <b>{sp["v"]:,.0f}</b> TEU/艘'
              f'（<b>{chg(c("per_ship")):+.2f}%</b>），同期运力 <b>{chg(c("fleet")):+.2f}%</b>、'
              f'艘数 <b>{chg(c("ships")):+.2f}%</b>；'
              f'运力增速高于艘数增速约 '
              f'<b>{chg(c("fleet")) - chg(c("ships")):+.2f}pct</b>，'
              f'这部分差额就是大型化的贡献。<b>判断供给压力要看运力而非艘数。</b>')
    sfs = stats(al, "fully_ships")
    g4_ann = (f'本期在运营船舶 <b>{ss["v"]:,.0f}</b> 艘，其中全集装箱船 <b>{sfs["v"]:,.0f}</b> 艘、'
              f'占 <b>{sfs["v"] / ss["v"] * 100:.1f}%</b>，其余 <b>{ss["v"] - sfs["v"]:,.0f}</b> 艘'
              f'为非全集装箱船。年内艘数 '
              f'<b>{chg(c("ships")):+.2f}%</b>、全集装箱船 '
              f'<b>{chg(c("fully_ships")):+.2f}%</b>——'
              f'集装箱船的增长略快于总体，说明新增运力集中在集装箱板块。')

    tab_g = grid_table(
        "最近 9 期快照",
        ["发布时间", "在运营运力(万TEU)", "在运营船舶(艘)", "单船平均(TEU)",
         "跨太平洋(万TEU/周)", "远东-欧洲", "跨大西洋"],
        [[esc(r["d"]),
          f'{r["fleet"] / 1e4:,.1f}' if r["fleet"] else "—",
          f'{r["ships"]:,.0f}' if r["ships"] else "—",
          f'{r["per_ship"]:,.0f}' if r["per_ship"] else "—",
          f'{r["tp"] / 1e4:,.1f}' if r["tp"] else "—",
          f'{r["fe"] / 1e4:,.1f}' if r["fe"] else "—",
          f'{r["ta"] / 1e4:,.1f}' if r["ta"] else "—"]
         for r in al[-9:]],
        note="快照不定期，行间间隔 4–28 天，相邻行不可直接当作「一周」比较。")

    blk_g = blk("global", "GLOBAL", "全球船队",
                "Alphaliner PublicTop100 · Global figures + Regional Trades",
                f'数据截止 <b>{sg["d"]}</b><br>官网每日更新 · 本页每周六取一次快照',
                kps_block(f'本期要点 · {sg["d"]}', _kps("全球"),
                          "本期要点生成失败，下图注解仍可用。")
                + kpi_g()
                + '<div class="chart-grid">'
                + chart_ann("全球船队运力", g1, g1_ann,
                            '快照日期间隔不等，横轴按实际日期排列')
                + chart_ann("三大干线周运力", g2, g2_ann,
                            "同一 y 轴；跨大西洋量级仅为另两条的 1/4")
                + chart_ann("单船平均运力", g3, g3_ann, "全球运力 ÷ 在运营船舶艘数")
                + chart_ann("在运营船舶数 / 全集装箱船", g4, g4_ann,
                            "艘数口径；两线差额＝非全集装箱船")
                + tab_g
                + "</div>")

    # ============================================================ ② COSCO
    def kpi_c():
        return kpi2([
            dict(name="中远海控运力", v=f'{sc["v"] / 1e4:,.1f}', unit="万TEU",
                 d1=_chg_txt(sc)[0], cls=_chg_txt(sc)[1],
                 d2=f'<i>年内</i> {chg(c("cosco")):+.2f}%',
                 spark=spark(cosco_w, C_RED), src=f'Alphaliner · {sc["d"]}', color=C_RED),
            dict(name="全球份额", v=f'{ssh["v"]:.2f}', unit="%",
                 d1=f'较上期 {ssh["v"] - ssh["v0"]:+.2f}pct',
                 cls="up" if ssh["v"] > ssh["v0"] else "down",
                 d2=f'<i>年内</i> {ssh["lo"]:.2f}–{ssh["hi"]:.2f}%',
                 spark=spark(c("share"), C_PURPLE), src="公司运力 ÷ 全球运力", color=C_PURPLE),
            dict(name="手持订单 / 现有运力", v=f'{sop["v"]:.1f}', unit="%",
                 d1=f'较上期 {sop["v"] - sop["v0"]:+.1f}pct',
                 cls="up" if sop["v"] > sop["v0"] else "down",
                 d2=f'<i>年内峰</i> {sop["hi"]:.1f}%',
                 spark=spark(c("order_pct"), C_GREEN),
                 src=f'Alphaliner · {sop["d"]}', color=C_GREEN),
            dict(name="租入运力占比", v=f'{scop["v"]:.1f}', unit="%",
                 d1=f'较上期 {scop["v"] - scop["v0"]:+.1f}pct',
                 cls="up" if scop["v"] > scop["v0"] else "down",
                 d2=f'<i>年内</i> {scop["lo"]:.1f}–{scop["hi"]:.1f}%',
                 spark=spark(c("chart_pct"), C_TEAL), src="运力结构", color=C_TEAL),
        ])

    s1 = trend("s1", "中远 vs 全球（年初 = 100）", "指数",
                   [("全球运力", ds, idx_fleet), ("中远海控", ds, idx_cosco)],
                   [C_GRAY, C_RED])
    s2 = trend("s2", "中远全球运力份额", "%",
                   [("全球份额", ds, c("share"))], [C_PURPLE])
    # 订单绝对量与订单占比分图展示，避免双轴误读。
    s3 = trend("s3", "手持订单（未交付运力）", "万TEU",
                   [("手持订单", ds, order_w)], [C_GREEN])
    # 自有与租入拆成两张图：两者量级差 1.5 倍，合画时租入的波动会被压平
    s4 = trend("s4", "自有运力", "万TEU",
                   [("自有运力", ds, owned_w)], [C_TEAL])
    s5 = trend("s5", "租入运力", "万TEU",
                   [("租入运力", ds, chart_w)], [C_AMBER])

    s6 = trend("s6", "手持订单占现有运力比例", "%",
               [("订单占比", ds, c("order_pct"))], [C_GREEN])
    s1_ann = (f'年初至今全球 <b>{chg(c("fleet")):+.2f}%</b>、中远 '
              f'<b>{chg(c("cosco")):+.2f}%</b>，公司落后行业 '
              f'<b>{abs(chg(c("cosco")) - chg(c("fleet"))):.2f}pct</b>。'
              f'月末两条线间距即累计跑输幅度：<b>中远这一年是在被行业稀释，而不是扩张。</b>')
    s2_ann = (f'份额 <b>{ssh["v"]:.2f}%</b>（上期 {ssh["v0"]:.2f}%），年内 '
              f'<b>{ssh["lo"]:.2f}–{ssh["hi"]:.2f}%</b>，'
              f'低点 {ssh["lo_d"]}、高点 {ssh["hi_d"]}，振幅仅 '
              f'<b>{ssh["hi"] - ssh["lo"]:.2f}pct</b>。'
              f'<b>份额的稳定性说明公司没有份额战意图，运力投放按自身节奏走。</b>')
    s3_ann = (f'手持订单 <b>{sord["v"] / 1e4:,.1f}</b> 万TEU，占现有运力 '
              f'<b>{sop["v"]:.1f}%</b>（上期 {sop["v0"]:.1f}%，年内峰 {sop["hi"]:.1f}% @{sop["hi_d"]}）。'
              f'两个数字是同一件事的两种标度——分母（现有运力）变化很慢，'
              f'可在相邻图中对照两者变化。'
              f'订单/运力是全球航运最可靠的运力前瞻指标：'
              f'<b>{sop["v"]:.0f}% 意味着交付完成后船队规模接近翻半倍</b>，'
              f'这个量级会同时压低行业运价中枢。')
    sown, scht = stats(al, "owned"), stats(al, "chart")
    s4_ann = (f'自有运力 <b>{sown["v"] / 1e4:,.1f}</b> 万TEU（{_chg_txt(sown)[0]}），'
              f'占公司总运力 <b>{sown["v"] / sc["v"] * 100:.1f}%</b>；年内 '
              f'<b>{chg(c("owned")):+.2f}%</b>，区间 '
              f'<b>{sown["lo"] / 1e4:,.1f}–{sown["hi"] / 1e4:,.1f}</b> 万TEU。'
              f'自有运力是刚性成本端，变化极慢，一年只挪了约 '
              f'<b>{(sown["hi"] - sown["lo"]) / 1e4:,.1f}</b> 万TEU。')
    s5_ann = (f'租入运力 <b>{scht["v"] / 1e4:,.1f}</b> 万TEU（{_chg_txt(scht)[0]}），'
              f'占 <b>{scht["v"] / sc["v"] * 100:.1f}%</b>；年内 '
              f'<b>{chg(c("chart")):+.2f}%</b>，快于自有的 '
              f'<b>{chg(c("owned")):+.2f}%</b>，'
              f'租入占比因此由 <b>{cp0:.1f}%</b> 升到 <b>{scop["v"]:.1f}%</b>。'
              f'<b>租入是弹性成本：运价上行时放大利润，下行时也是最先被退掉的那部分。</b>')

    tab_c = grid_table(
        "最近 9 期快照",
        ["发布时间", "总运力(万TEU)", "艘数", "全球份额", "自有(万TEU)",
         "租入(万TEU)", "租入占比", "订单(万TEU)", "订单/现有"],
        [[esc(r["d"]),
          f'{r["cosco"] / 1e4:,.1f}' if r["cosco"] else "—",
          f'{r["cosco_ships"]:,.0f}' if r["cosco_ships"] else "—",
          f'{r["share"]:.2f}%' if r["share"] else "—",
          f'{r["owned"] / 1e4:,.1f}' if r["owned"] else "—",
          f'{r["chart"] / 1e4:,.1f}' if r["chart"] else "—",
          f'{r["chart_pct"]:.1f}%' if r["chart_pct"] else "—",
          f'{r["order"] / 1e4:,.1f}' if r["order"] else "—",
          f'{r["order_pct"]:.1f}%' if r["order_pct"] else "—"]
         for r in al[-9:]],
        note="「—」为源表该期缺列或串列（2026-06-17、2026-10-02 整段缺拆分；"
             "2026-06-25 租入列少一位数，已按拆分不自洽剔除）。")

    blk_c = blk("cosco", "COSCO", "中远海控",
                "Alphaliner TOP100 · COSCO Group 一行",
                f'数据截止 <b>{sc["d"]}</b><br>全球排名第 {int(al[-1]["rank"] or 0)} · 官网每日更新',
                kps_block(f'本期要点 · {sc["d"]}', _kps("COSCO"),
                          "本期要点生成失败，下图注解仍可用。")
                + kpi_c()
                + '<div class="chart-grid">'
                + chart_ann("中远 vs 全球（年初=100）", s1, s1_ann,
                            "两条线间距＝累计相对强弱")
                + chart_ann("全球运力份额", s2, s2_ann, "公司运力 ÷ 全球运力")
                + chart_ann("手持订单（未交付运力）", s3, s3_ann,
                            "已下单但尚未交付的运力")
                + chart_ann("手持订单占现有运力比例", s6, cap="手持订单运力 ÷ 现有运力")
                + chart_ann("自有运力", s4, s4_ann, "中远海控自有船舶运力")
                + chart_ann("租入运力", s5, s5_ann,
                            "缺失或拆分不一致的快照保留断点")
                + tab_c
                + "</div>")

    # ============================================================ 组装
    foot = (f'<div class="foot"><span>数据来源：Alphaliner PublicTop100（Global figures / '
            f'Regional Trades / TOP100 第 4 行 COSCO Group），官网每日更新，本页每周六取一次快照。</span>'
            f'<span>本页 {len(al)} 期不定期快照；分析要点与图表注解由本表数据生成（官网无文字洞察）。</span></div>')
    doc = weekly_page("Alphaliner", "运力与公司", [
        ("global", "全球船队", blk_g), ("cosco", "中远海控", blk_c),
    ], foot, sync=True)
    open(OUT_AL, "w", encoding="utf-8").write(doc)
    return OUT_AL, doc, len(al), (len(_kps("全球")["points"]) + len(_kps("COSCO")["points"]))


# ---------------------------------------------------------------- 页面 C
# SSE（上海航运交易所）：SCFI & CCFI 综合指数（长序列）+ SCFI 分航线（仅当年）
SSE_ROUTES = [("eu",  "欧洲航线",   C_BLUE,   "USD/TEU", "欧线"),
              ("med", "地中海航线", C_TEAL,   "USD/TEU", "地中"),
              ("usw", "美西航线",   C_RED,    "USD/FEU", "美西"),
              ("use", "美东航线",   C_PURPLE, "USD/FEU", "美东"),
              ("pw",  "波斯湾航线", C_AMBER,  "USD/TEU", "波斯")]



def _pctp(v):
    """源表周环比按小数比例存（0.0051 = 0.51%），统一转百分数。"""
    x = _num(v)
    return None if x is None else x * 100


def _sse_col(h, prefix):
    """列定位：兼容表头里的全/半角括号与空格差异。"""
    def norm(s):
        return s.replace("（", "(").replace("）", ")").replace(" ", "")
    for k, c in h.items():
        if norm(k).startswith(norm(prefix)):
            return c
    raise KeyError("SSE 表缺少列：%s" % prefix)


def read_sse():
    """读 SSE 两张表 → (综合指数序列, 分航线序列)。

    综合表 2021-01-08 起 290 期；分线表只有当年 43 期（2026 年内）。
    两表日期在 2026 段完全对齐，但分线没有历史 → 两块各自成图，不做跨表相减。
    """
    wb = openpyxl.load_workbook(S_XLSX, data_only=True)

    def hdr(ws):
        return {str(ws.cell(1, c).value).strip(): c
                for c in range(1, ws.max_column + 1) if ws.cell(1, c).value}

    w = wb["SCFI&CCFI"]
    h = hdr(w)
    ci = {k: _sse_col(h, k) for k in
          ("SCFI综合指数", "SCFI周环比", "CCFI综合指数", "CCFI周环比", "SCFI/CCFI")}
    idx = []
    for r in range(2, w.max_row + 1):
        d = _d(w.cell(r, 1).value)
        if not d:
            continue
        idx.append(dict(
            d=d,
            scfi=_num(w.cell(r, ci["SCFI综合指数"]).value),
            scfi_wow=_pctp(w.cell(r, ci["SCFI周环比"]).value),
            ccfi=_num(w.cell(r, ci["CCFI综合指数"]).value),
            ccfi_wow=_pctp(w.cell(r, ci["CCFI周环比"]).value),
            ratio=_num(w.cell(r, ci["SCFI/CCFI"]).value)))

    w = wb["SCFI 分线"]
    h = hdr(w)
    ku, kn = _sse_col(h, "舱位利用率"), _sse_col(h, "市场行情简评")
    fl = []
    for r in range(2, w.max_row + 1):
        d = _d(w.cell(r, 1).value)
        if not d:
            continue
        rec = dict(d=d,
                   util=str(w.cell(r, ku).value or "").strip(),
                   note=str(w.cell(r, kn).value or "").strip())
        for k, cn, _, _, _ in SSE_ROUTES:
            rec[k] = _num(w.cell(r, _sse_col(h, cn)).value)
        fl.append(rec)
    return idx, fl


def build_sse():
    """仅 SSE 使用独立模板，内嵌数据以便离线切换区间。"""

    idx, fl = read_sse()
    idx.sort(key=lambda row: row["d"])
    fl.sort(key=lambda row: row["d"])
    for row in idx:
        if not row["ccfi"]:
            row["ccfi"] = row["ccfi_wow"] = None
        row["ratio"] = row["scfi"] / row["ccfi"] if row["ccfi"] and row["scfi"] else None
    for row in fl:
        row.pop("note", None)
    data = dict(index=idx, routes=fl,
                meta=[dict(key=k, name=name.replace("航线", ""), color=color, unit=unit)
                      for k, name, color, unit, _ in SSE_ROUTES])
    with open(os.path.join(HERE, "sse_weekly_template.html"), encoding="utf-8") as template:
        payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        doc = template.read().replace("__SSE_DATA__", payload.replace("<", r"\u003c"))
    with open(OUT_SSE, "w", encoding="utf-8") as page:
        page.write(doc)
    return OUT_SSE, doc, len(idx), 0


BUILDERS = {
    "drewry": build_drewry,
    "alphaliner": build_alphaliner,
    "sse": build_sse,
}


def main(argv=None):
    """按 --only 重建指定周报页；默认 all（三页全量，保持原有行为）。"""
    import argparse
    ap = argparse.ArgumentParser(description="Drewry / Alphaliner / SSE 周报页生成器")
    ap.add_argument("--only", choices=(*BUILDERS, "all"), default="all",
                    help="只重建指定页面；默认 all（三页全量重建）")
    ap.add_argument("--allow-wci-ahead", action="store_true",
                    help="允许 WCI 领先 CST 一周（CST 未发布时临时渲染，不伪造数据）")
    args = ap.parse_args(argv)
    global ALLOW_WCI_AHEAD
    ALLOW_WCI_AHEAD = args.allow_wci_ahead

    targets = list(BUILDERS) if args.only == "all" else [args.only]
    results = []
    for name in targets:
        path, doc, n, extra = BUILDERS[name]()
        size = len(doc.encode("utf-8"))
        results.append({"page": name, "path": path, "bytes": size,
                        "periods": n, "svg": doc.count("<svg "), "points": extra})
        print(f"生成 {os.path.basename(path):26s} {size:>7,} B  "
              f"SVG {doc.count('<svg '):>2d} 张  数据 {n} 期" +
              (f"  官方要点 {extra} 条" if extra else ""))
    skipped = [n for n in BUILDERS if n not in targets]
    if skipped:
        print("未渲染（数据未更新）: " + ", ".join(skipped))
    return results


if __name__ == "__main__":
    main()
