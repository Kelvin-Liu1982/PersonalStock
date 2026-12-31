"""04 / 05 反推结果 → 「权益 / 合同变更」分项 → data/06_权益变更桥.xlsx。

⚠️ 本脚本不产生新的产量数据，只把已有的反推曲线按产量桥口径重新分解。

核心判断（决定主桥怎么填）：
  公司披露的「净产量」接近**工作权益（WI）口径**，不是 PSC 实得口径。
  Stabroek 政府分成从 14.5% 升到 39.8%，改变的是**现金流桶数**，不是报表净产量。
  因此主桥的「权益/合同变更」项 = 0.0（期内没有权益比例变更影响报表口径），
  而分成率变化的影响单独放进「影子桥」，**两张桥不得相加**。

  这不是「算不出来」，而是一个可被年报附注推翻的判断；若附注显示公司按实得口径披露，
  主桥该列应改为影子桥的合同变更效应，结论随之反转。

双轨结构：
  1. 主桥（data/02_产量桥.xlsx，官方 WI 口径）：权益/合同变更 = 0.0，状态「已核·WI口径」
  2. 影子桥（本脚本产出的 06，PSC 实得口径）：把 2025 9M→2026 9M 的实得变动拆成
     「毛产量增长效应」+「合同变更效应」，两项相加必须等于实得实际变动。

公式（以 9M 为例）：
  实得 = 毛产量 × WI 25% × 承包商分成率 r
  毛产量增长效应 = (WI26 − WI25) × r25        （保持旧分成率）
  合同变更效应   = WI26 × (r26 − r25)         （保持新权益量）
  两者之和 = 实得26 − 实得25

口径限制（必须随表呈现）：
  60.2% 是 2026-08 政府披露的时点值，成本回收是渐变过程。本脚本按
  「2026 全年 60.2%」做简化，属于效应**上界**；若全年仍按 85.5%，效应为 0。
  真实效应落在 0 ~ −15.4 百万桶之间，见「情景区间」表。

运行： python src/build_entitlement_bridge.py
"""
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

import paths
from xlsx_read import read_workbook

HEAD_FONT = Font(bold=True, size=10)
HEAD_FILL = PatternFill("solid", fgColor="EDF1F5")
TODO_FILL = PatternFill("solid", fgColor="FFF6E5")

WI = 0.25
RATE_2025 = 0.855          # 满额成本回收时承包商份额
RATE_2026 = 0.602          # 政府份额 39.8% 后的承包商份额（2026-08 时点）
RATE_STEP = "2026-01"      # 简化假设：自 2026 年起适用新分成率
DAYS = {1: 31, 2: 28, 3: 31, 4: 30, 5: 31, 6: 30, 7: 31, 8: 31, 9: 30, 10: 31, 11: 30, 12: 31}

PERIODS = [
    # 标签, 2025 键, 2026 键, 2026Q3 键说明
    ["2025H1→2026H1", "2025H1", "2026H1"],
    ["2025Q3→2026Q3", "Q3", "Q3"],
    ["2025 9M→2026 9M", "2025 前三季度", "2026 前三季度"],
]


def _write_sheet(ws, header, rows, widths=None):
    ws.append(header)
    for c in range(1, len(header) + 1):
        cell = ws.cell(row=1, column=c)
        cell.font = HEAD_FONT
        cell.fill = HEAD_FILL
        cell.alignment = Alignment(vertical="center")
    for r in rows:
        ws.append(list(r))
    for i, w in enumerate(widths or [], start=1):
        ws.column_dimensions[get_column_letter(i)].width = w
    for row in ws.iter_rows(min_row=2, max_row=ws.max_row, max_col=len(header)):
        for cell in row:
            if isinstance(cell.value, str) and cell.value.startswith("待"):
                cell.fill = TODO_FILL
    ws.freeze_panes = "A2"


def sheet_rows(path, name):
    """按表头名读成 dict 列表。"""
    sheets, _ = read_workbook(path)
    rows = sheets[name]
    header = [str(h).strip() if h is not None else "" for h in rows[0]]
    out = []
    for r in rows[1:]:
        rec = {header[i]: r[i] for i in range(min(len(header), len(r))) if header[i]}
        out.append(rec)
    return out


def n(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def build():
    # ---- 05：期间汇总与月度权益反推 ----
    guy_period = {str(r["期间"]): r for r in sheet_rows(paths.XLSX_GUYANA, "期间汇总")}
    guy_ent = sheet_rows(paths.XLSX_GUYANA, "权益反推")

    def gross(key):
        return n(guy_period[key]["总产量(百万桶)"])

    g25h1, g26h1 = gross("2025H1"), gross("2026H1")
    g259m, g269m = gross("2025 前三季度"), gross("2026 前三季度")
    g25q3, g26q3 = round(g259m - g25h1, 1), round(g269m - g26h1, 1)
    gross_by = {
        "2025H1": g25h1, "2026H1": g26h1,
        "Q3": [g25q3, g26q3],
        "2025 前三季度": g259m, "2026 前三季度": g269m,
    }

    def pair(label, k25, k26):
        if k25 == "Q3":
            return gross_by["Q3"][0], gross_by["Q3"][1]
        return gross_by[k25], gross_by[k26]

    # ---- sheet1：影子桥（3 期有完整毛产量数据的期间）----
    shadow = []
    for label, k25, k26 in PERIODS:
        a, b = pair(label, k25, k26)
        wi25, wi26 = a * WI, b * WI
        beg, end = wi25 * RATE_2025, wi26 * RATE_2026
        vol_effect = (wi26 - wi25) * RATE_2025
        rate_effect = wi26 * (RATE_2026 - RATE_2025)
        shadow.append([
            label, "Stabroek · PSC 实得口径",
            round(beg, 1), round(vol_effect, 1), round(rate_effect, 1),
            round(end, 1), round((end / beg - 1) * 100, 1),
            0.0, "不与官方桥相加",
        ])

    # ---- sheet2：月度效应（分月台阶 + 累计）----
    monthly, cum_act, cum_cf = [], 0.0, 0.0
    for r in guy_ent:
        m = str(r["月份"])
        wi = n(r["WI 25%(千桶/日)"])
        full = n(r["实得@85.5%(千桶/日)"])
        now = n(r["实得@60.2%(千桶/日)"])
        if wi is None or full is None or now is None:
            continue
        rate = RATE_2026 if m >= RATE_STEP else RATE_2025
        # 直接复用 05 工作簿已算好的两条实得曲线，不再二次乘算，
        # 否则 2025 段会因两次独立四舍五入出现 ±0.1 的假效应。
        cf = full                      # 反事实：始终按 2025 的 85.5%
        act = cf if rate == RATE_2025 else now
        eff = act - cf
        d = DAYS[int(m.split("-")[1])]
        cum_act += act * d / 1000
        cum_cf += cf * d / 1000
        monthly.append([
            m, n(r["总产量(千桶/日)"]), round(wi, 1), rate,
            round(act, 1), round(cf, 1), round(eff, 1),
            round(cum_act, 2), round(cum_cf, 2),
            "2025 权益反推 / 2026 政府份额 39.8%（时点值）",
        ])

    # ---- sheet3：Búzios 同月对照（权益恒定，增长归「新项目投产」）----
    bz = {str(r["月份"]): r for r in sheet_rows(paths.XLSX_BRAZIL, "月度产量")}
    buzios, t25, t26, e25, e26 = [], 0.0, 0.0, 0.0, 0.0
    for mm in ("06", "07", "08"):
        a, b = bz.get("2025-" + mm), bz.get("2026-" + mm)
        if not a or not b:
            continue
        va, vb = n(a["油田合计(千桶/日)"]), n(b["油田合计(千桶/日)"])
        ea, eb = n(a["一体化权益法权益(千桶/日)"]), n(b["一体化权益法权益(千桶/日)"])
        buzios.append([mm + " 月", va, vb, ea, eb, round(eb - ea, 1),
                       "权益恒定 7.34% → 归「新项目投产」"])
        t25 += va; t26 += vb; e25 += ea; e26 += eb
    buzios.append(["3 个月合计 / 均值", round(t25 / 3, 1), round(t26 / 3, 1),
                   round(e25 / 3, 1), round(e26 / 3, 1), round((e26 - e25) / 3, 1),
                   "ANP 可用区间仅 2025-06→2026-08，故只做 6–8 月同月对比"])

    # ---- sheet4：情景区间（分成率渐变的不确定性）----
    wi26 = g269m * WI
    scenarios = []
    for tag, r, note in [
        ("无变更（2026 仍 85.5%）", RATE_2025, "成本回收尚未完成的下界情景"),
        ("全期新分成率（60.2%）", RATE_2026, "当前简化假设，效应上界"),
        ("按披露时点阶跃（8 月起 60.2%）", None, "示意：1–7 月沿用 85.5%，8–9 月切换为 60.2%；非连续线性，仅为区间中点参考"),
    ]:
        if r is not None:
            ent = wi26 * r
            eff = wi26 * (r - RATE_2025)
        else:
            # 1–7 月按 181 天 / 9M 273 天 的毛产量权重近似
            w_old = g26h1 + (g26q3 * 31 / 92)   # 7 月占比近似
            ent = (w_old * WI * RATE_2025) + ((g269m - w_old) * WI * RATE_2026)
            eff = ent - wi26 * RATE_2025
        scenarios.append([
            tag, round(ent, 1), round(eff, 1),
            round((ent / (g259m * WI * RATE_2025) - 1) * 100, 1), note,
        ])

    # ---- sheet5：参数与来源 ----
    params = [
        ["主桥口径", "公司披露接近 WI 口径", "9M 海外液体反推：按 WI 25% 剩余海外日均 271 千桶/日（−12%，符合成熟资产衰减）；按 PSC 实得为 360 千桶/日（+17%，与资产结构不符）。待年报附注确认"],
        ["主桥「权益/合同变更」", "0.0（4 期均已核）", "期内无权益比例变更；Ametista / Block 7 / Zhylyoi 均为勘探期新区块，不贡献产量。PSC 分成率变化只改实得桶数，不改报表净产量"],
        ["影子桥口径", "PSC 实得，独立于官方桥", "毛产量 × WI 25% × 承包商分成率；**不得与主桥分项相加**"],
        ["WI", "25%", "ExxonMobil 45%（作业者）/ Chevron via Hess 30% / CNOOC 25%"],
        ["2025 承包商分成率", "85.5%", "2% 权利金 + 最高 75% 成本油 + 利润油五五分；满额成本回收情形"],
        ["2026 承包商分成率", "60.2%", "2026-08-18 圭亚那总统披露政府份额达 39.8%（约 550 亿美元投资已回收）"],
        ["分成率适用时点", "简化为 2026-01 起", "⚠️ 60.2% 是 2026-08 的**时点值**，成本回收是渐变过程；真实效应在 0 ~ −15.4 百万桶之间"],
        ["Búzios 一体化权益", "7.34%（期内恒定）", "ANP 登记 BÚZIOS / BÚZIOS_ECO 双代码；权益产量增长归「新项目投产」，不归「权益/合同变更」"],
        ["Búzios 可比区间", "2025-06 → 2026-08", "ANP 2025-01~05 分区文件残缺（全国合计仅约 115 千桶/日），已按 ≥3,000 千桶/日 闸门剔除，故 9M 无法完整对齐"],
        ["分项舍入", "±0.1 百万桶", "各分项独立四舍五入到 1 位，加总与期初期末之差可能有 0.1 的尾差；底层按未舍入值精确闭合"],
        ["数据源", "data/04_巴西反推.xlsx、data/05_圭亚那反推.xlsx", "本脚本只读这两份，不重新抓取外部数据"],
    ]

    wb = Workbook()
    ws = wb.active
    ws.title = "影子桥"
    _write_sheet(ws, ["期次", "口径", "期初实得(百万桶)", "毛产量增长效应", "合同变更效应",
                      "期末实得(百万桶)", "实得同比(%)", "主桥该项(官方WI)", "说明"],
                 shadow, widths=[22, 24, 18, 18, 16, 18, 14, 18, 22])

    ws = wb.create_sheet("月度效应")
    _write_sheet(ws, ["月份", "毛产量(千桶/日)", "WI 25%(千桶/日)", "适用分成率", "实得(千桶/日)",
                      "反事实@85.5%(千桶/日)", "合同变更效应(千桶/日)", "实得累计(百万桶)",
                      "反事实累计(百万桶)", "来源"],
                 monthly, widths=[12, 16, 18, 14, 16, 22, 22, 18, 20, 42])

    ws = wb.create_sheet("Búzios同月对照")
    _write_sheet(ws, ["月份", "2025 油田合计(千桶/日)", "2026 油田合计(千桶/日)",
                      "2025 权益(千桶/日)", "2026 权益(千桶/日)", "权益增量(千桶/日)", "增减归属"],
                 buzios, widths=[20, 22, 22, 22, 22, 20, 62])

    ws = wb.create_sheet("情景区间")
    _write_sheet(ws, ["情景", "2026 9M 实得(百万桶)", "合同变更效应(百万桶)", "实得同比(%)", "说明"],
                 scenarios, widths=[30, 22, 24, 16, 50])

    ws = wb.create_sheet("参数与来源")
    _write_sheet(ws, ["参数", "取值", "来源与说明"], params, widths=[26, 34, 100])

    paths.DATA.mkdir(parents=True, exist_ok=True)
    wb.save(paths.XLSX_ENTITLE)

    print(f"已生成 {paths.XLSX_ENTITLE.relative_to(paths.ROOT)}  {paths.XLSX_ENTITLE.stat().st_size:,} bytes")
    print(f"  影子桥 {len(shadow)} 期 · 月度效应 {len(monthly)} 个月 · Búzios 同月 {len(buzios)-1} 个月 · 情景 {len(scenarios)} 个")
    for r in shadow:
        chk = round(r[3] + r[4], 1)
        delta = round(r[5] - r[2], 1)
        flag = "✓" if abs(chk - delta) <= 0.15 else "✗"
        print(f"  {r[0]:<20} 期初 {r[2]:>5} → 量 {r[3]:>+6} → 率 {r[4]:>+6} → 期末 {r[5]:>5} "
              f"| 分解合计 {chk:>+6} vs 实际 {delta:>+6} {flag}")
    return shadow


if __name__ == "__main__":
    build()
