# 历史导出工具。正式 06 使用 regional.py 和 regional_book.mjs。
"""生成 data/06_电力规模和分布.xlsx（核电专题数据文件，非 01–06 维度文件）。

数据源：
  1) data/geo_power_bases.json —— 18 个核电厂的厂址、控股集团、上市平台、商运/在建台数
  2) 本脚本内 CAP / OPER —— 装机容量与技术路线（联网核实，见 Sheet「口径与数据源」）

产出结构：
  Sheet1 核电厂清单  核电厂 / 厂址 / 控股集团 / 上市平台 / 机组 / 装机容量 / 技术路线
     · 机组列格式     商运6/在建0/总数6
     · 装机容量列格式 250.6/240/490.6（在运/在建/合计，万千瓦）
  Sheet2 口径与数据源

用法：
    <venv>/bin/python src/build_nuclear_xlsx.py
"""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from paths import DATA  # noqa: E402

SRC = DATA / "geo_power_bases.json"
OUT = DATA / "_archive" / "build_nuclear_xlsx_旧版核电.xlsx"

from openpyxl import Workbook                      # noqa: E402
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side  # noqa: E402

# 装机容量（万千瓦，在运+在建合计）与技术路线
CAP = {
    "徐大堡核电厂":      (498.2, "CAP1000×2（在建，各 129.1 万kW）+ VVER-1200×2（在建，各约 120 万kW）"),
    "红沿河核电厂":      (671.3, "CPR1000（M310 改进型）×6，各 111.9 万kW"),
    "石岛湾核电厂":      (414.5, "HTR-PM 高温气冷堆×1（21.1 万kW）+ CAP1400「国和一号」×1（153.4 万kW）+ 华龙一号×2（在建，各 120 万kW）"),
    "海阳核电厂":        (490.6, "AP1000×2（各 125.3 万kW）+ CAP1000×2（在建，3、4 号，各约 120 万kW）"),
    "田湾核电厂":        (900.8, "VVER-1000×4（106.0/112.6 万kW）+ M310 改进型×2（各 111.8 万kW）+ VVER-1200×2（在建，7、8 号）"),
    "秦山核电基地":      (666.4, "CNP300×1（35 万kW）+ CNP650×4（各 67 万kW，秦山二期）+ CANDU-6 重水堆×2（各 72.8 万kW）+ M310 改进型×2（方家山，各 108.9 万kW）"),
    "三门核电厂":        (490.0, "AP1000×2（各 125 万kW）+ CAP1000×2（在建，3、4 号，各约 120 万kW）"),
    "三澳核电厂":        (484.8, "华龙一号×1（121.2 万kW）+ 华龙一号×3（在建，2–4 号）"),
    "宁德核电厂":        (675.6, "CPR1000×4（各 108.9 万kW）+ 华龙一号×2（在建，5、6 号）"),
    "福清核电厂":        (667.8, "M310/CPR1000×4（各 108.9 万kW）+ 华龙一号×2（各 116.1 万kW，5 号机为全球首堆）"),
    "漳州核电厂":        (484.8, "华龙一号×2（各 121.2 万kW）+ 华龙一号×2（在建，3、4 号）"),
    "太平岭核电厂":      (484.8, "华龙一号×2（各 121.2 万kW）+ 华龙一号×2（在建，3、4 号）"),
    "陆丰核电厂":        (242.4, "华龙一号×2（在建，5、6 号，各 121.2 万kW）"),
    "大亚湾·岭澳核电厂": (616.2, "M310×2（大亚湾，98.4/102.6 万kW）+ M310 改进型×4（岭澳，99.0/108.6 万kW）"),
    "台山核电厂":        (350.0, "EPR×2（各 175 万kW，中法合营）"),
    "阳江核电厂":        (651.6, "CPR1000/ACPR1000+×6，各 108.6 万kW"),
    "防城港核电厂":      (454.8, "CPR1000×2（各 108.6 万kW）+ 华龙一号×2（各 118.8 万kW）"),
    "昌江核电厂":        (382.5, "CNP650×2（各 65 万kW）+ 华龙一号×2（3 号 2026-09-17 商运、4 号在建，各 120 万kW）+ ACP100「玲龙一号」小堆×1（在建，12.5 万kW）"),
}

# 在运装机（万kW，仅商运机组；源：中国核能行业协会运行机组容量表）
OPER = {
    "徐大堡核电厂": 0.0, "红沿河核电厂": 671.3, "石岛湾核电厂": 174.5, "海阳核电厂": 250.6,
    "田湾核电厂": 660.8, "秦山核电基地": 666.4, "三门核电厂": 250.0, "三澳核电厂": 121.2,
    "宁德核电厂": 435.6, "福清核电厂": 667.8, "漳州核电厂": 242.4, "太平岭核电厂": 242.4,
    "陆丰核电厂": 0.0, "大亚湾·岭澳核电厂": 616.2, "台山核电厂": 350.0, "阳江核电厂": 651.6,
    "防城港核电厂": 454.8, "昌江核电厂": 130.0,
}

# 「十五五」新增基地（A 层：已核准待开工；B 层：已开工但原 18 厂表未收录）
# (核电厂, 厂址, 控股集团, 上市平台, 商运, 在建, 在运容量, 在建容量, 技术路线)
EXTRA = [
    ("辽宁庄河核电厂", "辽宁大连庄河", "中核集团", "中国核电(601985)", 0, 2, 0, 240,
     "华龙一号×2（一期 1、2 号；2026-07-31 国常会核准，待开工；规划 6 台，单机约 120 万kW）"),
    ("江苏徐圩核能供热发电厂", "江苏连云港徐圩新区", "中核集团", "中国核电(601985)", 0, 1, 0, 120,
     "华龙一号×2 + 高温气冷堆×1（一期；压水堆与高温气冷堆双堆耦合，以工业供汽为主；1 号 2026-01-16 FCD 为「十五五」开工首台机组，2 号计划 2027 开工，3 号高温气冷堆申请建造许可证中）"),
    ("山东招远核电厂", "山东烟台招远", "中广核", "中国广核(003816)", 0, 2, 0, 242.4,
     "华龙一号×6（规划，每台配置高位收水自然通风冷却塔；1 号 2025-11-18 FCD、2 号 2026-09-05 FCD；单机容量以官方后续披露为准，暂按 121.2 万kW 计）"),
    ("山东莱阳核电厂", "山东烟台莱阳", "国家电投", "电投产融(000958)", 0, 2, 0, 300,
     "国和一号×2（一期 1、2 号；2026-07-31 国常会核准，待开工；规划 6 台，单机约 150 万kW）"),
    ("浙江金七门核电厂", "浙江宁波象山", "中核集团", "中国核电(601985)", 0, 4, 0, 480,
     "华龙一号×2（1、2 号，单台 120 万kW，1 号 2025-08-10 FCD）+ 华龙一号 2.0×2（3、4 号，2026-07-31 核准待开工）；规划 6 台约 720 万kW，中国核电持股 51%"),
    ("广东廉江核电厂", "广东湛江廉江", "国家电投", "电投产融(000958)", 0, 2, 0, 250,
     "CAP1000×2（一期 1、2 号，单机 125 万kW；1 号 2023-09、2 号 2024-04 开工，计划 2028 投运）；规划 6 台总装机 850 万kW"),
    ("广西白龙核电厂", "广西防城港江山半岛", "国家电投", "电投产融(000958)", 0, 2, 0, 250,
     "CAP1000×2（一期 1、2 号，单机 125 万kW；1 号 2025-12 FCD，2 号计划年内 FCD）；规划 2 台 CAP1000 + 4 台国和一号，总装机 862 万kW"),
]

# 对既有基地的扩容（A 层新增机组并入同一基地行）
PATCH = {
    "太平岭核电厂": {"uc_add": 2, "cap_uc_add": 243.4,
                     "tech_add": "；三期 5、6 号（华龙一号 2.0，单台 1217MW，2026-07-31 国常会核准，待开工）"},
}

HDR = ["核电厂", "厂址", "控股集团", "上市平台", "机组", "装机容量（万千瓦·在运/在建/合计）", "技术路线"]
GRP_KEY = {"中核集团": "中核"}
NOTES = [
    ("数据时点", "2026-09-19 整理；机组台数以看板口径（商运 62 / 在建 26）为准，与协会口径存在差异，见下。"),
    ("机组列格式", "商运X/在建Y/总数Z：X=已投入商业运行机组，Y=已开工建设机组（已核准未开工不单列），Z=X+Y。石岛湾高温气冷堆为「两堆带一机」，按 1 台机组计。"),
    ("装机容量列格式", "在运/在建/合计，单位万千瓦，例「250.6/240/490.6」= 海阳在运 250.6 万kW + 在建 240 万kW（3、4 号 CAP1000 各约 120 万kW）= 合计 490.6 万kW。在建机组按公开单机容量计。"),
    ("装机容量来源", "中国核能行业协会 2025 年 1–6 月运行核电机组容量表（逐机组 MWe）+ 各集团/项目公司公告。在运合计 6585.6 万kW、含在建合计 9627.1 万kW。昌江 382.5 万kW 与公开基地口径一致（交叉验证）。"),
    ("权威口径对照", "中国核能行业协会《中国核能发展报告 2026》：截至 2025 年底商运 59 台 / 6252 万kW，在建 35 台 / 4190 万kW（在建规模连续 19 年全球第一）。本表 62 台偏高，因纳入 2026 年新投产机组与部分跨年节点差异。"),
    ("重要更新（2026）", "① 昌江 3 号（华龙一号，120 万kW）2026-09-17 投入商运，4 号预计 2027-08 投产；基地总装机 382.5 万kW（含玲龙一号 12.5 万kW）。② 石岛湾扩建一期为华龙一号×2（各 120 万kW），1 号 2024-07 开工、2 号 2025-05 开工，计划 2029 建成。"),
    ("控股集团口径", "按项目公司最新股权结构；多业主以「·」并列，顺序按持股比例。集团统计按第一控股方计：中广核 9 / 中核 6 / 国家电投 2 / 华能 1。"),
    ("上市平台说明", "中核集团→中国核电(601985)；中广核→中国广核(003816)；国家电投→电投产融(000958，2025 年底完成电投核能注入，集团核能唯一上市平台，控股海阳 65%、联营红沿河 45%、三门 14%)；华能→华能国际(600011) 参股。"),
    ("主要数据源", "① 中国核能行业协会 2025 年 1–6 月运行核电机组容量表 ② 中国核能发展报告 2026 蓝皮书 ③ 国家核安全局/新华社机组商运公告 ④ 各集团官网与央视/科技日报公开报道 ⑤ 各项目公司股权结构公开披露"),
    ("参考链接", "china-nea.cn（协会）；gov.cn / news.cn（商运公告）；chng.com.cn（华能石岛湾扩建机型）；cctv.com（昌江 3 号商运）；spic.com.cn 与 000958 公告（电投产融）"),
    ("新增基地口径", "庄河、莱阳、金七门二期、太平岭三期为 2026-07-31 国常会核准的「十五五」首批项目，尚未浇筑核岛第一罐混凝土（FCD）；按中国核能行业协会「核准在建」口径计入在建列，并在技术路线列注明「待开工」。"),
    ("新增基地说明", "金七门一期（1、2 号，1 号 2025-08-10 FCD）、徐圩 1 号（2026-01-16 FCD，十五五开工首台机组）、招远 1、2 号（2025-11-18 / 2026-09-05 FCD）、廉江一期（2023-09 / 2024-04 开工）、白龙一期（1 号 2025-12 FCD）均为已开工基地，原 18 厂表未收录，本次补入。"),
    ("未收录说明", "① 福建霞浦（示范快堆）等状态未获本次权威源交叉确认，暂不录入；② 仅进入选址环评/场址审查阶段的项目（三澳三期、漳州 5、6 号、白龙 3、4 号、石岛湾扩建二期、廉江二期、招远二期、海阳辛安、徐圩二期）及内陆储备厂址（桃花江、彭泽、咸宁大畈）均为规划/预判，不进入本表。"),
    ("总量与目标", "「十四五」累计核准 46 台；2026-07-31 核准后大陆在运 + 核准在建 120 台 / 1.35 亿kW，规模世界第一。《新型能源体系建设「十五五」规划》：2030 年在运核电装机 1.1 亿kW 左右（较 2025 年 +76%）。"),
    ("遗留待核", "① 海阳 3–6 号：电投核能半年报称 4 台在建，本表按 2 台计 ② 徐大堡 3、4 号 VVER-1200 单机容量各源 120–127 万kW 不一 ③ 三澳/太平岭首台商运时点各源略有出入 ④ 招远、莱阳、庄河单机容量以官方后续披露为准"),
]


def main():
    G = json.loads(SRC.read_text(encoding="utf-8"))
    plants = G["nuclear"]["plants"]
    missing = [p["name"] for p in plants if p["name"] not in CAP or p["name"] not in OPER]
    if missing:
        raise SystemExit(f"[error] 缺少容量数据：{missing}")

    thin = Side(style="thin", color="D9D9D9")
    bd = Border(left=thin, right=thin, top=thin, bottom=thin)
    hfill = PatternFill("solid", fgColor="1F3864")
    hfont = Font(name="PingFang SC", size=11, bold=True, color="FFFFFF")
    bfont = Font(name="PingFang SC", size=10.5)

    wb = Workbook()
    ws = wb.active
    ws.title = "核电厂清单"
    ws.append(HDR)
    for c in range(1, len(HDR) + 1):
        cell = ws.cell(row=1, column=c)
        cell.fill, cell.font, cell.border = hfill, hfont, bd
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    ws.row_dimensions[1].height = 32

    rows, tot_op, tot_uc = [], 0, 0
    tot_cap_op = tot_cap_uc = 0.0

    for p in plants:                                   # 既有 18 厂（含 A 层扩容 patch）
        total, tech = CAP[p["name"]]
        pt = PATCH.get(p["name"], {})
        op = p["op"]
        uc = p["uc"] + pt.get("uc_add", 0)
        cap_op = OPER[p["name"]]
        cap_uc = round(total - cap_op, 1) + pt.get("cap_uc_add", 0)
        tech = tech + pt.get("tech_add", "")
        rows.append([p["name"], p["loc"], p["group"], p["listed"], op, uc, cap_op, round(cap_uc, 1), tech])
        tot_op += op
        tot_uc += uc
        tot_cap_op += cap_op
        tot_cap_uc += cap_uc

    for nm, loc, grp, lst, op, uc, co, cu, tech in EXTRA:   # 新增基地
        rows.append([nm, loc, grp, lst, op, uc, co, cu, tech])
        tot_op += op
        tot_uc += uc
        tot_cap_op += co
        tot_cap_uc += cu

    for i, (nm, loc, grp, lst, op, uc, cap_op, cap_uc, tech) in enumerate(rows, start=2):
        ws.append([nm, loc, grp, lst, "商运%d/在建%d/总数%d" % (op, uc, op + uc),
                   "%s/%s/%s" % (num(cap_op), num(cap_uc), num(round(cap_op + cap_uc, 1))), tech])
        for c in range(1, len(HDR) + 1):
            cell = ws.cell(row=i, column=c)
            cell.font, cell.border = bfont, bd
            cell.alignment = Alignment(vertical="center", wrap_text=(c == len(HDR)),
                                       horizontal="center" if c in (5, 6) else "left")
        ws.row_dimensions[i].height = 30

    n = len(rows)
    cap_op = round(tot_cap_op, 1)
    cap_uc = round(tot_cap_uc, 1)
    cap_all = round(cap_op + cap_uc, 1)
    r = n + 2
    # 控股集团统计（多业主按第一控股方计）
    gc = {}
    for row in rows:
        k = GRP_KEY.get(row[2].split("·")[0], row[2].split("·")[0])
        gc[k] = gc.get(k, 0) + 1
    gc_txt = " / ".join("%s %d" % (k, gc[k]) for k in ("中广核", "中核", "国家电投", "华能") if gc.get(k))
    ws.append(["合计", "%d 个核电基地" % n, gc_txt + "（按第一控股方）",
               "3 家主要上市平台", "商运%d/在建%d/总数%d" % (tot_op, tot_uc, tot_op + tot_uc),
               "%s/%s/%s" % (num(cap_op), num(cap_uc), num(cap_all)), "——"])
    for c in range(1, len(HDR) + 1):
        cell = ws.cell(row=r, column=c)
        cell.font = Font(name="PingFang SC", size=10.5, bold=True)
        cell.fill = PatternFill("solid", fgColor="F2F2F2")
        cell.border = bd
        cell.alignment = Alignment(vertical="center", horizontal="center" if c in (5, 6) else "left")

    for col, w in zip("ABCDEFG", [18, 14, 17, 24, 20, 30, 52]):
        ws.column_dimensions[col].width = w
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = "A1:G%d" % (n + 1)

    w2 = wb.create_sheet("口径与数据源")
    w2.append(["项", "内容"])
    for c in (1, 2):
        cell = w2.cell(row=1, column=c)
        cell.fill, cell.font = hfill, hfont
        cell.alignment = Alignment(horizontal="center", vertical="center")
    for k, v in NOTES:
        w2.append([k, v])
    w2.column_dimensions["A"].width = 18
    w2.column_dimensions["B"].width = 110
    for i in range(2, len(NOTES) + 2):
        w2.cell(row=i, column=1).font = Font(name="PingFang SC", size=10.5, bold=True)
        w2.cell(row=i, column=1).alignment = Alignment(vertical="top")
        w2.cell(row=i, column=2).font = Font(name="PingFang SC", size=10.5)
        w2.cell(row=i, column=2).alignment = Alignment(vertical="top", wrap_text=True)
        w2.row_dimensions[i].height = 46
    w2.freeze_panes = "A2"

    wb.save(OUT)
    print(f"[nuclear-xlsx] {n} 个基地 → {OUT.name} "
          f"({len(OUT.read_bytes()) / 1024:.1f} KB)")
    print(f"[nuclear-xlsx] 机组 商运{tot_op}/在建{tot_uc}/总数{tot_op + tot_uc} · "
          f"容量 {num(cap_op)}/{num(cap_uc)}/{num(cap_all)} 万kW")
    print(f"[nuclear-xlsx] 集团 {gc_txt}")


def num(v):
    """去尾零：250.0 → 250，490.6 → 490.6。"""
    s = f"{round(float(v), 1):.1f}"
    return s[:-2] if s.endswith(".0") else s


if __name__ == "__main__":
    main()
