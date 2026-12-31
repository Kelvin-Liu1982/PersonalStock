"""把圭亚那 Stabroek 的月度产量整理成工作簿，并做权益反推。

与巴西的根本差别：**这里没有可以直接下载的机器可读数据集**。
圭亚那政府的月度产量通过 OilNOW 的《Guyana's Oil Ledger》专栏披露（数据源为政府生产报表），
因此本脚本内置的是一张**带出处的人工整理表**，不是抓取结果——
每条数值都能追溯到具体公开报道，但需要人工维护。

三个口径问题（比巴西更麻烦，因为涉及 PSC 分成）：

  1. **WI ≠ 实得**。CNOOC 持 Stabroek 25% 工作权益，但 Stabroek 是 PSC：
     2% 权利金 + 最高 75% 成本油 + 余额（利润油）政府与承包商五五分。
     满额成本回收时承包商拿 85.5%；2026 年 8 月政府披露其份额已达 39.8%，承包商降至 60.2%。
     也就是说，同样一桶毛产量，中海油 2026 年实得比 2025 年少约三成。
  2. **成本回收是渐变的**，不是年初一次性切换。40% 的降幅发生在 2026 年某个时点，
     本文用「85.5% 上限 / 60.2% 下限」做区间，而不是假装知道逐月比例。
  3. **分项目产量并非每月都披露**。Liza 1 / Liza 2 / Payara / Yellowtail 的口径只在部分月份公开，
     缺的写「待补」，不插值。

运行： python src/build_guyana.py
"""
from collections import defaultdict
from datetime import date, datetime

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

import paths

HEAD_FONT = Font(bold=True, size=10)
HEAD_FILL = PatternFill("solid", fgColor="EDF1F5")
TODO_FILL = PatternFill("solid", fgColor="FFF6E5")

WI = 0.25             # CNOOC 工作权益
CONTRACTOR_FULL = 0.855   # 满额成本回收时承包商份额（政府 2% 权利金 + 12.5% 利润油）
CONTRACTOR_NOW = 0.602    # 2026-08 政府披露份额 39.8% 对应值

# 月份, 总产量(千桶/日), Liza1, Liza2, Payara, Yellowtail, 来源
MONTHLY = [
    ["2025-07", 664, None, None, None, None, "OilNOW：7 月均产 664 千桶/日"],
    ["2025-08", 685, None, None, None, None, "OilNOW：Yellowtail 8/8 投产，当月 685"],
    ["2025-09", 771, 129, 244, 264, 134, "OilNOW：四项目合计 771"],
    ["2025-10", 841, None, None, None, None, "OilNOW：10 月 841"],
    ["2025-11", 894, None, None, None, None, "OilNOW：11 月 894"],
    ["2025-12", 892, 130, 244, 256, 262, "OilNOW：12 月 892，含四项目拆分"],
    ["2026-01", 915, 131, 265, 264, 255, "OilNOW：1 月 915，28.375 百万桶"],
    ["2026-02", 918, None, None, None, None, "OilNOW：2 月 918，创年内高点"],
    ["2026-03", 910, None, None, None, None, "OilNOW：3 月 910"],
    ["2026-04", 903, 122, 259, None, None, "OilNOW：4 月 903，Liza1/Liza2 已披露"],
    ["2026-05", 895, 108, 261, None, None, "OilNOW：5 月 895"],
    ["2026-06", 869, 101, 250, None, None, "OilNOW：6 月 869"],
    ["2026-07", 886, 108, 245, 263, 270, "OilNOW：7 月 886，含四项目拆分"],
    ["2026-08", 832, 115, 239, 207, 271, "OilNOW：8 月 832，Payara 检修"],
    ["2026-09", 906, 117, 260, 254, 275, "OilNOW：9 月 906，环比 +8.9%"],
]

PERIODS = [
    ["2025H1", 181, 115.7, "政府年中报告：2026 上半年 163.3 百万桶，2025 同期 115.7"],
    ["2025 前三季度", 273, 180.7, "OilNOW：YTD 9 月 662 千桶/日 × 273 天"],
    ["2025 全年", 365, 261.3, "OilNOW：2025 全年均产 716 千桶/日"],
    ["2026H1", 181, 163.3, "政府年中报告"],
    ["2026 前八个月", 243, 216.0, "OilNOW：1–8 月累计约 216 百万桶"],
    ["2026 前三季度", 273, 243.6, "按月度合计（见「月度产量」表）"],
]


# 若工作簿里有用户贴入的 OilNOW 日度记录，月度表一律从日度重算，不再用下方
# 内置的 MONTHLY 常量——否则重跑本脚本会把用户手动整理的数据冲掉。
DAILY_COLS = ["Total(k bbl/d)", "Liza 1", "Liza 2", "Payara", "Yellowtail"]


def read_new_daily_months(wb, known_months):
    """只读比已知月份更新的日度行：日度表按日期**升序**，故从表尾倒序读，
    遇到已知月份立即停止。已有 10 个月且无新数据时只读最后 1 行即退出。
    """
    ws = next((w for w in wb.worksheets if "日度产量" in w.title), None)
    if ws is None:
        return None, 0
    hdr = [c.value for c in ws[1]]
    col = {name: i + 1 for i, name in enumerate(hdr)}
    date_col = col.get("Date")
    val_cols = [col.get(c) for c in DAILY_COLS]
    if date_col is None or any(c is None for c in val_cols):
        raise ValueError(f"日度产量表头缺列：{hdr}（需要 Date + {DAILY_COLS}）")
    cutoff = max(known_months) if known_months else ""
    buckets, scanned = defaultdict(list), 0
    for row in range(ws.max_row, 1, -1):          # 表尾 → 表头
        dt = ws.cell(row, date_col).value
        if not isinstance(dt, (date, datetime)):
            continue
        key = f"{dt.year}-{dt.month:02d}"
        if key <= cutoff:
            break
        buckets[key].append([ws.cell(row, c).value for c in val_cols])
        scanned += 1
    return buckets, scanned


def monthly_from_buckets(buckets):
    """按自然月求算术平均；缺失的分项目写「待补」，不插值。"""
    out = []
    for key in sorted(buckets):
        g = buckets[key]
        y = key[:4]
        avgs = []
        for i in range(len(DAILY_COLS)):
            nums = [v[i] for v in g if isinstance(v[i], (int, float))]
            avgs.append(round(sum(nums) / len(nums), 1) if nums else None)
        if avgs[0] is None:
            continue
        out.append([key, avgs[0]] +
                   [("待补" if v is None else v) for v in avgs[1:]] +
                   [f"OilNOW Daily Record {y} · 日度算术均值（{len(g)} 天）"])
    return out


def read_monthly(ws):
    return [list(r) for r in ws.iter_rows(min_row=2, values_only=True) if r[0] is not None]


def append_new_months(new_rows):
    """只追加新月份行；不动已有行、日度产量、期间汇总与参数与来源。"""
    wb = load_workbook(paths.XLSX_GUYANA)
    ws = wb["月度产量"]
    for r in new_rows:
        ws.append(r)

    ws3 = wb["权益反推"]
    # 防御：若两表行数曾不一致，按月度表全量重建权益反推，避免新行错位。
    all_rows = read_monthly(ws)
    if len(read_monthly(ws3)) != len(all_rows):
        while ws3.max_row > 1:
            ws3.delete_rows(2)
        for r in all_rows:
            g = r[1]
            ws3.append([r[0], g, round(g * WI, 1), round(g * WI * CONTRACTOR_FULL, 1),
                        round(g * WI * CONTRACTOR_NOW, 1)])
    else:
        for r in new_rows:
            g = r[1]
            ws3.append([r[0], g, round(g * WI, 1), round(g * WI * CONTRACTOR_FULL, 1),
                        round(g * WI * CONTRACTOR_NOW, 1)])

    ws4 = wb["参数与来源"]
    if not any(str(ws4.cell(i, 1).value) == "月度产量口径" for i in range(2, ws4.max_row + 1)):
        ws4.append(["月度产量口径",
                    f"OilNOW Daily Record · 按日算术均值（{all_rows[0][0]} ~ {all_rows[-1][0]}）",
                    "日度数据见「日度产量」sheet；由 src/build_guyana.py 增量派生，勿手改月度表"])
    wb.save(paths.XLSX_GUYANA)


def build():
    """返回 (全部月度行, 本次新增月份数, 本次扫描的日度行数)。"""
    if paths.XLSX_GUYANA.exists():
        wb = load_workbook(paths.XLSX_GUYANA)
        if "月度产量" in wb.sheetnames:
            known = {str(r[0]) for r in read_monthly(wb["月度产量"])}
            buckets, scanned = read_new_daily_months(wb, known)
            if buckets is not None:
                new_rows = monthly_from_buckets(buckets)
                if new_rows:
                    append_new_months(new_rows)
                    wb = load_workbook(paths.XLSX_GUYANA)
                return read_monthly(wb["月度产量"]), len(new_rows), scanned

    wb = Workbook()

    ws = wb.active
    ws.title = "月度产量"
    ws.append(["月份", "总产量(千桶/日)", "Liza 1", "Liza 2", "Payara", "Yellowtail", "来源"])
    for r in MONTHLY:
        ws.append([r[0], r[1]] + [("待补" if v is None else v) for v in r[2:6]] + [r[6]])

    ws2 = wb.create_sheet("期间汇总")
    ws2.append(["期间", "天数", "总产量(百万桶)", "日均(千桶/日)", "说明"])
    for p in PERIODS:
        ws2.append([p[0], p[1], p[2], round(p[2] * 1000 / p[1]), p[3]])

    ws3 = wb.create_sheet("权益反推")
    ws3.append(["月份", "总产量(千桶/日)", "WI 25%(千桶/日)", "实得@85.5%(千桶/日)", "实得@60.2%(千桶/日)"])
    for r in MONTHLY:
        g = r[1]
        ws3.append([r[0], g, round(g * WI, 1), round(g * WI * CONTRACTOR_FULL, 1), round(g * WI * CONTRACTOR_NOW, 1)])

    ws4 = wb.create_sheet("参数与来源")
    ws4.append(["参数", "取值", "来源与说明"])
    for row in [
        ["工作权益", "CNOOC 25%（ExxonMobil 45% 作业者 / Chevron via Hess 30%）", "ExxonMobil 与 CNOOC 公告一致"],
        ["权利金", "2%", "Stabroek 石油协议"],
        ["成本油上限", "月度产量的 75%", "Stabroek 石油协议"],
        ["利润油分成", "政府 50% / 承包商 50%", "同上"],
        ["满额成本回收时政府份额", "14.5%（2% 权利金 + 12.5% 利润油）", "承包商 85.5%"],
        ["2026-08 政府份额", "39.8%", "圭亚那总统 2026-08-18 公开披露，承包商降至 60.2%"],
        ["已回收投资", "约 550 亿美元", "ExxonMobil 披露，比原计划提前约两年完成回收"],
        ["数据来源", "OilNOW《Guyana's Oil Ledger》转引政府生产数据", "无机器可读数据集，人工整理并逐条标注出处"],
        ["口径提醒", "分项目产量非每月披露，缺失写待补", "不对缺失月份插值"],
    ]:
        ws4.append(row)

    for sh, widths in ((ws, [10, 16, 10, 10, 10, 12, 52]),
                       (ws2, [16, 8, 16, 16, 52]),
                       (ws3, [10, 16, 16, 20, 20]),
                       (ws4, [24, 46, 60])):
        for c in range(1, sh.max_column + 1):
            cell = sh.cell(row=1, column=c)
            cell.font = HEAD_FONT
            cell.fill = HEAD_FILL
            cell.alignment = Alignment(vertical="center")
        for i, w in enumerate(widths, start=1):
            sh.column_dimensions[get_column_letter(i)].width = w
        sh.freeze_panes = "A2"
    for row in ws.iter_rows(min_row=2, max_row=ws.max_row):
        for c in row:
            if isinstance(c.value, str) and c.value.startswith("待"):
                c.fill = TODO_FILL

    wb.save(paths.XLSX_GUYANA)
    return MONTHLY, len(MONTHLY), len(MONTHLY) * 30


def summarize(monthly):
    m26 = [r for r in monthly if str(r[0]).startswith("2026-")]
    m25 = [r for r in monthly if str(r[0]).startswith("2025-")]
    days = {1: 31, 2: 28, 3: 31, 4: 30, 5: 31, 6: 30, 7: 31, 8: 31, 9: 30, 10: 31, 11: 30, 12: 31}

    def cum(rows):
        return sum(r[1] * days[int(r[0].split("-")[1])] for r in rows) / 1000

    g26 = cum(m26)
    last_m = m26[-1][0].split("-")[1] if m26 else "—"
    print(f"  2026 年 1–{last_m} 月：毛产量 {g26:.1f} 百万桶")
    print(f"    WI 25%          {g26*WI:.1f} 百万桶")
    print(f"    实得 @60.2%     {g26*WI*CONTRACTOR_NOW:.1f} 百万桶")
    print(f"    实得 @85.5%     {g26*WI*CONTRACTOR_FULL:.1f} 百万桶")
    last = m26[-1]
    print(f"  最新 {last[0]}：{last[1]} 千桶/日 → WI {last[1]*WI:.1f}，"
          f"实得 {last[1]*WI*CONTRACTOR_NOW:.1f}（@{CONTRACTOR_NOW*100:.1f}%）")


if __name__ == "__main__":
    monthly, added, scanned = build()
    print(f"{paths.XLSX_GUYANA.name}：共 {len(monthly)} 个月，本次新增 {added} 个月 / 扫描日度 {scanned} 行")
    summarize(monthly)
