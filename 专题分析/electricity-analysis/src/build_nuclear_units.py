# 历史导出工具。正式 06 使用 regional.py 和 regional_book.mjs。
"""生成 data/06_电力规模和分布.xlsx 的「核电厂清单」——机组级明细（18 字段）。

数据口径
  · 状态判定与运行数据时点：2025-12-31（昌江 3 号按 2026-09-17 实际商运单列）
  · 发电量 / 利用小时：中国核能行业协会《2025 年 1–6 月全国核电运行情况》逐机组
    实际值（协会逐机组表目前仅发布至该期），数据日期列填 2025-06
  · 权益容量 = 单机容量 × 上市公司持股比例；持股比例仅在有公开披露时填写

用法：
    <venv>/bin/python src/build_nuclear_units.py
"""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from paths import DATA  # noqa: E402

from openpyxl import Workbook                      # noqa: E402
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side  # noqa: E402

SRC = DATA / "geo_power_bases.json"
OUT = DATA / "_archive" / "build_nuclear_units_旧版核电.xlsx"
UNITS_JSON = DATA / "_archive" / "legacy_nuclear_units.json"   # 供看板「06 电力地理分布」注入（基地汇总 + 行业统计 + 投产时间轴）

HDR = ["核电基地", "核电项目", "机组号", "省份", "控股集团", "运营主体", "上市公司", "上市公司关系",
       "持股比例", "状态", "商运日期", "预计商运日期", "堆型", "单机容量（MW）", "权益容量（MW）",
       "利用小时（h）", "发电量（亿kWh）", "数据日期"]

# (基地, 项目, 机组号, 省, 控股集团, 运营主体, 上市公司, 关系, 持股, 状态, 商运, 预计商运, 堆型, MW, 发电量, 利用小时)
U = []
def add(*a):
    U.append(a)

CN = "中国核电(601985)"
CG = "中国广核(003816)"
DR = "电投产融(000958)"
HN = "华能国际(600011)"

# ── 徐大堡（辽宁·中核）──
for no, st, ys in (("1号", "FCD", ""), ("2号", "FCD", ""), ("3号", "FCD", "2027"), ("4号", "FCD", "2028")):
    add("徐大堡核电厂", "徐大堡核电一期/二期", no, "辽宁", "中核集团", "中核辽宁核电有限公司",
        CN, "控股", "54%", st, "", ys, "VVER-1200" if no in ("3号", "4号") else "CAP1000",
        1200 if no in ("3号", "4号") else 1291, "", "")

# ── 红沿河（辽宁·中广核/国家电投）──
HY = [("1号", "2013-06", 38.06, 3402.27), ("2号", "2014-05", 45.88, 4100.70), ("3号", "2015-08", 44.57, 3984.17),
      ("4号", "2016-09", 36.92, 3299.68), ("5号", "2021-07", 42.22, 3774.00), ("6号", "2022-05", 48.54, 4338.87)]
for no, dt, gen, hr in HY:
    add("红沿河核电厂", "红沿河核电", no, "辽宁", "中广核·国家电投", "辽宁红沿河核电有限公司",
        CG + "；" + DR, "参股；参股", "45%；45%", "商运", dt, "", "CPR1000（M310改进）", 1118.79, gen, hr)

# ── 石岛湾（山东·华能/国家电投）──
add("石岛湾核电厂", "石岛湾高温气冷堆示范工程", "1号", "山东", "华能·国家电投", "华能山东石岛湾核电有限公司",
    HN, "参股（集团层面）", "", "商运", "2023-12", "", "HTR-PM 高温气冷堆", 211, 1.97, 934.29)
add("石岛湾核电厂", "国和一号（CAP1400）示范工程", "1号", "山东", "华能·国家电投", "国核示范电站有限责任公司",
    DR, "拟注入", "", "商运", "2024", "", "CAP1400（国和一号）", 1534, "", "")
for no, dt in (("1号", "2024-07"), ("2号", "2025-05")):
    add("石岛湾核电厂", "石岛湾核电扩建一期", no, "山东", "华能·国家电投", "华能石岛湾核电开发有限公司",
        HN, "参股", "22.5%", "FCD", "", "2029", "华龙一号", 1200, "", "")

# ── 海阳（山东·国家电投）──
for no, dt, gen, hr in (("1号", "2018-10", 51.98, 4148.17), ("2号", "2019-01", 50.86, 4059.00)):
    add("海阳核电厂", "海阳核电一期", no, "山东", "国家电投", "山东核电有限公司",
        DR + "；" + CN, "控股；参股", "65%；10%", "商运", dt, "", "AP1000", 1253, gen, hr)
for no in ("3号", "4号"):
    add("海阳核电厂", "海阳核电二期", no, "山东", "国家电投", "山东核电有限公司",
        DR + "；" + CN, "控股；参股", "65%；10%", "FCD", "", "2027", "CAP1000", 1200, "", "")

# ── 田湾（江苏·中核）──
TW = [("1号", "VVER-1000", 1060, "2007-05", 45.04, 4248.67), ("2号", "VVER-1000", 1060, "2007-08", 41.75, 3938.82),
      ("3号", "VVER-1000", 1126, "2018-02", 40.63, 3608.34), ("4号", "VVER-1000", 1126, "2018-12", 38.24, 3396.53),
      ("5号", "M310改进型", 1118, "2020-09", 47.13, 4215.70), ("6号", "M310改进型", 1118, "2021-06", 39.39, 3522.98)]
for no, tp, mw, dt, gen, hr in TW:
    add("田湾核电厂", "田湾核电", no, "江苏", "中核集团", "江苏核电有限公司",
        CN, "控股", "50%", "商运", dt, "", tp, mw, gen, hr)
add("田湾核电厂", "田湾核电 7、8号", "7号", "江苏", "中核集团", "江苏核电有限公司", CN, "控股", "50%", "FCD", "", "", "VVER-1200", 1200, "", "")
add("田湾核电厂", "田湾核电 7、8号", "8号", "江苏", "中核集团", "江苏核电有限公司", CN, "控股", "50%", "建造许可证", "", "", "VVER-1200", 1200, "", "")

# ── 秦山（浙江·中核）──
QS = [("秦山核电一期", "1号", "秦山核电有限公司", "CNP300", 350, "1994-04", 14.28, 4078.64),
      ("秦山核电二期", "1号", "核电秦山联营有限公司", "CNP650", 670, "2002-04", 29.13, 4347.53),
      ("秦山核电二期", "2号", "核电秦山联营有限公司", "CNP650", 670, "2004-05", 20.70, 3090.06),
      ("秦山核电二期", "3号", "核电秦山联营有限公司", "CNP650", 670, "2010-10", 29.07, 4339.11),
      ("秦山核电二期", "4号", "核电秦山联营有限公司", "CNP650", 670, "2011-12", 28.19, 4208.06),
      ("秦山核电三期", "1号", "秦山第三核电有限公司", "CANDU-6 重水堆", 728, "2002-12", 27.80, 3818.25),
      ("秦山核电三期", "2号", "秦山第三核电有限公司", "CANDU-6 重水堆", 728, "2003-07", 30.99, 4257.28),
      ("方家山核电", "1号", "秦山核电有限公司", "M310改进型", 1089, "2014-12", 37.59, 3452.16),
      ("方家山核电", "2号", "秦山核电有限公司", "M310改进型", 1089, "2015-02", 47.09, 4324.38)]
# 中国核电 2025 年报释义：秦山一核 72% / 秦山二核（核电秦山联营）50% / 秦山三核 51%；方家山属秦山一核
QSP = {"秦山核电有限公司": "72%", "核电秦山联营有限公司": "50%", "秦山第三核电有限公司": "51%"}
for proj, no, op, tp, mw, dt, gen, hr in QS:
    add("秦山核电基地", proj, no, "浙江", "中核集团", op, CN, "控股", QSP[op], "商运", dt, "", tp, mw, gen, hr)

# ── 三门（浙江·中核）── 中国核电 2025 年报释义：三门核电为本公司直接持股 56% 的控股子公司
for no, dt, gen, hr in (("1号", "2018-09", 52.53, 4202.78), ("2号", "2018-11", 44.19, 3535.09)):
    add("三门核电厂", "三门核电一期", no, "浙江", "中核集团", "三门核电有限公司",
        CN, "控股", "56%", "商运", dt, "", "AP1000", 1250, gen, hr)
for no in ("3号", "4号"):
    add("三门核电厂", "三门核电二期", no, "浙江", "中核集团", "三门核电有限公司",
        CN, "控股", "56%", "FCD", "", "", "CAP1000", 1200, "", "")

# ── 三澳（浙江·中广核）── 苍南核电 51.4%（1、2 号）；苍南第二核电 51%（3、4 号）
for no, st in (("1号", "FCD"), ("2号", "建造许可证")):
    add("三澳核电厂", "三澳核电一期", no, "浙江", "中广核", "中广核苍南核电有限公司", CG, "控股", "51.4%", st, "", "2026", "华龙一号", 1212, "", "")
for no in ("3号", "4号"):
    add("三澳核电厂", "三澳核电二/三期", no, "浙江", "中广核", "中广核苍南第二核电有限公司", CG, "控股", "51%", "建造许可证", "", "", "华龙一号", 1212, "", "")

# ── 宁德（福建·中广核）──
ND = [("1号", "2013-04", 44.07, 4046.39), ("2号", "2014-05", 44.25, 4063.25), ("3号", "2015-06", 36.73, 3372.47),
      ("4号", "2016-07", 40.85, 3751.11)]
for no, dt, gen, hr in ND:
    add("宁德核电厂", "宁德核电", no, "福建", "中广核", "福建宁德核电有限公司",
        CG, "参股", "46%", "商运", dt, "", "CPR1000", 1089, gen, hr)
add("宁德核电厂", "宁德核电 5、6号", "5号", "福建", "中广核", "福建宁德第二核电有限公司", CG, "控股", "51%", "FCD", "", "", "华龙一号", 1200, "", "")
add("宁德核电厂", "宁德核电 5、6号", "6号", "福建", "中广核", "福建宁德第二核电有限公司", CG, "控股", "51%", "建造许可证", "", "", "华龙一号", 1200, "", "")

# ── 福清（福建·中核）──
FQ = [("1号", 1089, "2014-11", 47.39, 4351.37, "M310/CPR1000"), ("2号", 1089, "2015-10", 44.77, 4111.45, "M310/CPR1000"),
      ("3号", 1089, "2016-10", 42.83, 3932.51, "M310/CPR1000"), ("4号", 1089, "2017-09", 47.13, 4327.68, "M310/CPR1000"),
      ("5号", 1161, "2021-01", 49.33, 4249.34, "华龙一号（全球首堆）"), ("6号", 1161, "2022-03", 46.64, 4017.65, "华龙一号")]
for no, mw, dt, gen, hr, tp in FQ:
    add("福清核电厂", "福清核电", no, "福建", "中核集团", "福建福清核电有限公司",
        CN, "控股", "51%", "商运", dt, "", tp, mw, gen, hr)

# ── 漳州（福建·中核）──
add("漳州核电厂", "漳州核电一期", "1号", "福建", "中核集团", "中核国电漳州能源有限公司", CN, "控股", "51%", "商运", "2025-01", "", "华龙一号", 1212, 51.01, 4208.53)
add("漳州核电厂", "漳州核电一期", "2号", "福建", "中核集团", "中核国电漳州能源有限公司", CN, "控股", "51%", "商运", "2025", "", "华龙一号", 1212, "", "")
for no in ("3号", "4号"):
    add("漳州核电厂", "漳州核电二期", no, "福建", "中核集团", "中核国电漳州能源有限公司", CN, "控股", "51%", "FCD", "", "", "华龙一号", 1212, "", "")

# ── 太平岭（广东·中广核）── 惠州核电 82%（1、2 号）；惠州第二核电 100%（3、4 号）；惠州第三核电 100%（5、6 号）
for no, op, pct, st, mw, tp in (("1号", "中广核惠州核电有限公司", "82%", "FCD", 1212, "华龙一号"),
                                ("2号", "中广核惠州核电有限公司", "82%", "FCD", 1212, "华龙一号"),
                                ("3号", "中广核惠州第二核电有限公司", "100%", "FCD", 1212, "华龙一号"),
                                ("4号", "中广核惠州第二核电有限公司", "100%", "建造许可证", 1212, "华龙一号"),
                                ("5号", "中广核惠州第三核电有限公司", "100%", "核准", 1217, "华龙一号 2.0"),
                                ("6号", "中广核惠州第三核电有限公司", "100%", "核准", 1217, "华龙一号 2.0")):
    add("太平岭核电厂", "太平岭核电一/二/三期", no, "广东", "中广核", op,
        CG, "控股", pct, st, "", "2026" if no == "1号" else "", tp, mw, "", "")

# ── 陆丰（广东·中广核）──
for no in ("5号", "6号"):
    add("陆丰核电厂", "陆丰核电", no, "广东", "中广核", "中广核陆丰核电有限公司", CG, "控股", "100%", "FCD", "", "", "华龙一号", 1212, "", "")

# ── 大亚湾·岭澳（广东·中广核）──
DY = [("大亚湾核电厂", "1号", "M310", 984, "1994-02", 44.35, 4507.22), ("大亚湾核电厂", "2号", "M310", 1026, "1994-05", 37.56, 3660.53),
      ("岭澳核电厂一期", "1号", "M310改进型", 990, "2002-07", 36.30, 3666.50), ("岭澳核电厂一期", "2号", "M310改进型", 990, "2003-01", 42.51, 4294.10),
      ("岭澳核电厂二期", "3号", "M310改进型", 1086, "2010-09", 39.62, 3648.40), ("岭澳核电厂二期", "4号", "M310改进型", 1086, "2011-08", 44.14, 4064.87)]
# 核电合营公司（大亚湾）75%；岭澳核电 100%；岭东核电（岭澳二期）100%——2025 信用评级报告「直接+间接口径」
DYOP = {"大亚湾核电厂": ("广东核电合营有限公司", "75%"),
        "岭澳核电厂一期": ("岭澳核电有限公司", "100%"),
        "岭澳核电厂二期": ("岭东核电有限公司", "100%")}
for proj, no, tp, mw, dt, gen, hr in DY:
    op, pct = DYOP[proj]
    add("大亚湾·岭澳核电厂", proj, no, "广东", "中广核", op, CG, "控股", pct, "商运", dt, "", tp, mw, gen, hr)

# ── 台山（广东·中广核）──
for no, dt, gen, hr in (("1号", "2018-12", 41.54, 2373.77), ("2号", "2019-09", 68.24, 3899.59)):
    add("台山核电厂", "台山核电一期", no, "广东", "中广核", "台山核电合营有限公司",
        CG, "控股", "51%", "商运", dt, "", "EPR", 1750, gen, hr)

# ── 阳江（广东·中广核）──
YJ = [("1号", "2014-03", 45.81, 4218.12), ("2号", "2015-06", 37.22, 3427.63), ("3号", "2016-01", 46.37, 4269.51),
      ("4号", "2017-03", 45.11, 4153.59), ("5号", "2018-07", 40.07, 3689.37), ("6号", "2019-07", 46.79, 4308.21)]
for no, dt, gen, hr in YJ:
    add("阳江核电厂", "阳江核电", no, "广东", "中广核", "阳江核电有限公司",
        CG, "控股", "59%", "商运", dt, "", "CPR1000/ACPR1000+", 1086, gen, hr)

# ── 防城港（广西·中广核）──
FCG = [("1号", "CPR1000", 1086, "2015-10", 44.15, 4065.61), ("2号", "CPR1000", 1086, "2016-07", 39.44, 3631.61),
       ("3号", "华龙一号", 1188, "2023-03", 50.05, 4213.23), ("4号", "华龙一号", 1188, "2024-05", 31.74, 2672.03)]
for no, tp, mw, dt, gen, hr in FCG:
    add("防城港核电厂", "防城港核电", no, "广西", "中广核", "广西防城港核电有限公司",
        CG, "控股", "61%", "商运", dt, "", tp, mw, gen, hr)

# ── 昌江（海南）──
for no, dt, gen, hr in (("1号", "2015-12", 25.09, 3859.43), ("2号", "2016-08", 25.01, 3847.48)):
    add("昌江核电厂", "昌江核电一期", no, "海南", "中核集团", "海南核电有限公司", CN, "控股", "51%", "商运", dt, "", "CNP650", 650, gen, hr)
add("昌江核电厂", "昌江核电二期", "3号", "海南", "华能·中核", "华能海南昌江核电有限公司", CN, "参股", "49%", "商运", "2026-09", "", "华龙一号", 1200, "", "")
add("昌江核电厂", "昌江核电二期", "4号", "海南", "华能·中核", "华能海南昌江核电有限公司", CN, "参股", "49%", "FCD", "", "2027-08", "华龙一号", 1200, "", "")
add("昌江核电厂", "玲龙一号示范工程", "1号", "海南", "中核集团", "海南核电有限公司", CN, "控股", "51%", "FCD", "", "2026", "ACP100 小型堆", 125, "", "")

# ── 金七门（浙江·中核）──
for no, st, tp, mw in (("1号", "FCD", "华龙一号", 1200), ("2号", "建造许可证", "华龙一号", 1200),
                       ("3号", "核准", "华龙一号 2.0", 1200), ("4号", "核准", "华龙一号 2.0", 1200)):
    add("浙江金七门核电厂", "金七门核电一期/二期", no, "浙江", "中核集团", "中核浙能能源有限公司", CN, "控股", "51%", st, "", "", tp, mw, "", "")

# ── 廉江（广东·国家电投）──
for no, dt in (("1号", "2023-09"), ("2号", "2024-04")):
    add("广东廉江核电厂", "廉江核电一期", no, "广东", "国家电投", "国电投湛江核电有限公司", DR, "控股（集团层面）", "", "FCD", "", "2028", "CAP1000", 1250, "", "")

# ── 白龙（广西·国家电投）──
add("广西白龙核电厂", "白龙核电一期", "1号", "广西", "国家电投", "中电投广西核电有限公司", DR, "控股（集团层面）", "", "FCD", "", "2030", "CAP1000", 1250, "", "")
add("广西白龙核电厂", "白龙核电一期", "2号", "广西", "国家电投", "中电投广西核电有限公司", DR, "控股（集团层面）", "", "建造许可证", "", "", "CAP1000", 1250, "", "")

# ── 招远（山东·中广核）──
for no, dt in (("1号", "2025-11-18"), ("2号", "2026-09-05")):
    add("山东招远核电厂", "招远核电一期", no, "山东", "中广核", "山东招远核电有限公司", CG, "控股", "100%", "FCD", "", "", "华龙一号（配冷却塔）", 1212, "", "")

# ── 徐圩（江苏·中核）──
add("江苏徐圩核能供热发电厂", "徐圩核能供热发电一期", "1号", "江苏", "中核集团", "中核苏能核电有限公司", CN, "控股", "51%", "FCD", "", "", "华龙一号", 1200, "", "")

# ── 庄河（辽宁·中核）──
for no in ("1号", "2号"):
    add("辽宁庄河核电厂", "庄河核电一期", no, "辽宁", "中核集团", "中核大唐庄河核电有限公司", CN, "控股", "51%", "核准", "", "", "华龙一号", 1200, "", "")

# ── 莱阳（山东·国家电投）── 电投产融 2026-08-01 公告：单机额定功率 1543MW，业主公司尚在筹设
for no in ("1号", "2号"):
    add("山东莱阳核电厂", "莱阳核电一期", no, "山东", "国家电投", "国电投莱阳核能有限公司（业主公司筹设中）",
        DR, "控股（集团层面）", "", "核准", "", "", "国和一号", 1543, "", "")


def equity(mw, pct):
    """权益容量 = 单机容量 × 上市公司持股比例（多个取分号分隔）。"""
    if not pct:
        return ""
    out = []
    for s in pct.split("；"):
        v = s.replace("%", "").strip()
        try:
            out.append(round(float(mw) * float(v) / 100.0, 1))
        except ValueError:
            out.append("")
    return "；".join(str(x) for x in out)


NOTES = [
    ("表结构", "机组级明细（1 行 = 1 台机组），共 {n} 行 × 18 字段；原基地级汇总保留在「基地汇总」sheet。"),
    ("数据时点", "状态判定与运行数据时点统一为 2025-12-31；昌江 3 号按 2026-09-17 实际商运单列。"),
    ("发电量/利用小时", "中国核能行业协会《2025 年 1–6 月全国核电运行情况》逐机组实际值——协会逐机组表目前仅发布至该期，故数据日期列填 2025-06（半年值，非全年）。2025 年全年行业口径：运行机组 59 台 / 62518.74 MWe，发电量 4670.19 亿kWh，利用小时 7858.07h，平均能力因子 93.11%。"),
    ("状态四档", "商运 = 已投入商业运行；FCD = 已浇筑核岛第一罐混凝土（主体工程开工）；建造许可证 = 已取得建造许可证、尚未 FCD；核准 = 已获国务院核准、尚未取得建造许可证。"),
    ("持股比例口径", "统一为「上市平台对项目公司的直接+间接持股」，不含通过参股平台再穿透的经济权益比例（故与 ESG 报告的穿透权益口径略有差异，如阳江 59% vs 61.72%）。"
                   "中核系取《中国核能电力股份有限公司 2025 年年度报告》「释义」章：秦山一核 72%、秦山二核（核电秦山联营）50%、秦山三核 51%、江苏核电(田湾)50%、三门 56%、"
                   "福清 51%、海南核电(昌江一期/玲龙一号)51%、漳州 51%、中核辽宁(徐大堡)54%、中核浙能(金七门)51%、中核苏能(徐圩)51%、中核大唐庄河 51%、"
                   "华能海南昌江(昌江二期)49%（参股）、山东核电(海阳)10%（参股）。"
                   "中广核系取《2025 年度中国广核电力股份有限公司信用评级报告》主要子公司表（直接+间接口径）：广东核电合营(大亚湾)75%、岭澳核电 100%、岭东核电(岭澳二期)100%、"
                   "阳江核电 59%（直接 34% + 通过广东核电投资 25%）、宁德核电 46%、防城港核电 61%、台山核电 51%；"
                   "其余取工商登记与公司公告：苍南核电(三澳 1、2 号)51.4%、苍南第二核电(三澳 3、4 号)51%、宁德第二核电(宁德 5、6 号)51%、"
                   "惠州核电(太平岭 1、2 号)82%、惠州第二核电(3、4 号)100%、惠州第三核电(5、6 号)100%、陆丰核电 100%、招远核电 100%、"
                   "红沿河 45%(中广核)/45%(国电投核能)、海阳 65%(国电投核能)。"),
    ("权益容量", "= 单机容量 × 上市公司持股比例；多个上市平台以分号分隔一一对应。持股比例留空者权益容量同留空。"
                "留空集中在：国家电投系新项目（廉江/白龙/莱阳，业主公司股权为集团层面、尚未注入上市平台）与华能系石岛湾（集团层面为主）。"),
    ("与基地汇总表关系", "「基地汇总」sheet 由本机组表实时聚合生成，两者严格自洽；不存在独立口径。"
                    "本表按 2025-12-31 判定：三澳 1 号、太平岭 1、2 号尚未商运（列 FCD），故商运 60 台 / 在建 45 台；"
                    "昌江 3 号按 2026-09 实际商运单列，故商运口径含该台。"),
    ("容量校验", "本表 59 台 2025 年底在运机组容量合计 62219.7 MWe，与协会口径 62518.74 MWe 相差约 0.5%（部分机组单机容量披露口径不同）；加计昌江 3 号（2026-09 商运）后在运 60 台 / 63419.7 MWe。"),
    ("未收录", "福建霞浦（示范快堆）状态未获权威源交叉确认，未录入；仅进入环评/场址审查的项目及内陆储备厂址不进入本表。"),
    ("遗留待核", "① 在建机组「预计商运日期」多数为公开报道口径，部分未披露留空 ② VVER-1200（徐大堡 3、4 号 / 田湾 7、8 号）单机容量各源 1200–1275MW 不一，暂按 1200MW "
              "③ 国家电投系新项目（廉江/白龙/莱阳）业主公司股权结构为集团层面，上市平台持股待注入后披露 ④ 华能系石岛湾三个项目（高温气冷堆/CAP1400 示范/扩建一期）"
              "股东多为集团层面，华能国际所持权益待年报核实 ⑤ 金七门 3、4 号业主公司公告写作「中核(象山)核能有限公司」，本表沿用 1、2 号口径「中核浙能能源有限公司」"
              "⑥ 海阳 3–6 号：电投核能半年报表述为 4 台在建，本表按已核准/已 FCD 计 2 台"),
]


def main():
    thin = Side(style="thin", color="D9D9D9")
    bd = Border(left=thin, right=thin, top=thin, bottom=thin)
    hfill = PatternFill("solid", fgColor="1F3864")
    hfont = Font(name="PingFang SC", size=10.5, bold=True, color="FFFFFF")
    bfont = Font(name="PingFang SC", size=10)

    wb = Workbook()
    ws = wb.active
    ws.title = "核电厂清单"
    ws.append(HDR)
    for c in range(1, len(HDR) + 1):
        cell = ws.cell(row=1, column=c)
        cell.fill, cell.font, cell.border = hfill, hfont, bd
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    ws.row_dimensions[1].height = 34

    for i, (base, proj, no, prov, grp, op, lst, rel, pct, st, dt, edt, tp, mw, gen, hr) in enumerate(U, start=2):
        ws.append([base, proj, no, prov, grp, op, lst, rel, pct, st, dt, edt, tp, mw,
                   equity(mw, pct), hr or "", gen or "", "2025-06" if (gen or hr) else ""])
        for c in range(1, len(HDR) + 1):
            cell = ws.cell(row=i, column=c)
            cell.font, cell.border = bfont, bd
            cell.alignment = Alignment(vertical="center",
                                       horizontal="center" if c in (3, 4, 9, 10, 11, 12, 14, 15, 16, 17, 18) else "left",
                                       wrap_text=(c in (2, 6, 7, 13)))
        if mw:
            ws.cell(row=i, column=14).number_format = "#,##0"
        ws.row_dimensions[i].height = 24

    n = len(U)
    widths = [16, 20, 8, 7, 14, 24, 24, 16, 11, 12, 11, 12, 22, 12, 13, 12, 12, 10]
    for c, w in zip(range(1, len(HDR) + 1), widths):
        ws.column_dimensions[ws.cell(row=1, column=c).column_letter].width = w
    ws.freeze_panes = "D2"
    ws.auto_filter.ref = "A1:R%d" % (n + 1)

    # ── 基地汇总（由机组表聚合生成，保证与明细严格自洽）──
    agg = {}
    order = []
    for base, proj, no, prov, grp, op, lst, rel, pct, st, dt, edt, tp, mw, gen, hr in U:
        if base not in agg:
            agg[base] = {"prov": prov, "grp": grp, "lst": lst.split("；")[0],
                         "op": 0, "uc": 0, "cap_op": 0.0, "cap_uc": 0.0, "tech": [], "st": set()}
            order.append(base)
        a = agg[base]
        if st == "商运":
            a["op"] += 1
            a["cap_op"] += mw
        else:
            a["uc"] += 1
            a["cap_uc"] += mw
            a["st"].add(st)
        if tp not in a["tech"]:
            a["tech"].append(tp)

    H3 = ["核电基地", "省份", "控股集团", "上市平台", "机组（商运/在建/总数）",
          "在运容量（MW）", "在建容量（MW）", "合计容量（MW）", "主要堆型"]
    w3 = wb.create_sheet("基地汇总")
    w3.append(H3)
    for c in range(1, len(H3) + 1):
        cell = w3.cell(row=1, column=c)
        cell.fill, cell.font, cell.border = hfill, hfont, bd
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    w3.row_dimensions[1].height = 30
    for i, base in enumerate(order, start=2):
        a = agg[base]
        w3.append([base, a["prov"], a["grp"], a["lst"],
                   "%d/%d/%d" % (a["op"], a["uc"], a["op"] + a["uc"]),
                   round(a["cap_op"], 1), round(a["cap_uc"], 1), round(a["cap_op"] + a["cap_uc"], 1),
                   "、".join(a["tech"])])
        for c in range(1, len(H3) + 1):
            cell = w3.cell(row=i, column=c)
            cell.font, cell.border = bfont, bd
            cell.alignment = Alignment(vertical="center", wrap_text=(c == 9),
                                       horizontal="center" if c in (2, 5, 6, 7, 8) else "left")
        for c in (6, 7, 8):
            w3.cell(row=i, column=c).number_format = "#,##0"
    tr = len(order) + 2
    w3.append(["合计", "%d 个基地" % len(order), "中广核/中核/国家电投/华能", "3 家主要上市平台",
               "%d/%d/%d" % (sum(a["op"] for a in agg.values()), sum(a["uc"] for a in agg.values()), n),
               round(sum(a["cap_op"] for a in agg.values()), 1),
               round(sum(a["cap_uc"] for a in agg.values()), 1),
               round(sum(a["cap_op"] + a["cap_uc"] for a in agg.values()), 1), "——"])
    for c in range(1, len(H3) + 1):
        cell = w3.cell(row=tr, column=c)
        cell.font = Font(name="PingFang SC", size=10, bold=True)
        cell.fill = PatternFill("solid", fgColor="F2F2F2")
        cell.border = bd
        cell.alignment = Alignment(vertical="center", horizontal="center" if c in (2, 5, 6, 7, 8) else "left")
    for col, w in zip("ABCDEFGHI", [18, 7, 14, 24, 18, 14, 14, 14, 40]):
        w3.column_dimensions[col].width = w
    w3.freeze_panes = "A2"

    # ── 上市平台权益汇总（按持股比例折算，投资视角）──
    EQ = {}
    for base, proj, no, prov, grp, op, lst, rel, pct, st, dt, edt, tp, mw, gen, hr in U:
        if not pct:
            continue
        lsts, vals = lst.split("；"), pct.split("；")
        for i, name in enumerate(lsts):
            if i >= len(vals):
                break
            try:
                r = float(vals[i].replace("%", "").strip()) / 100.0
            except ValueError:
                continue
            d = EQ.setdefault(name, {"bases": set(), "op": 0.0, "uc": 0.0, "gen": 0.0})
            d["bases"].add(base)
            if st == "商运":
                d["op"] += mw * r
                if gen:
                    d["gen"] += float(gen) * r
            else:
                d["uc"] += mw * r

    NOTE4 = {
        CN: "中核集团核电上市平台；持股取 2025 年报「释义」章直接持股比例",
        CG: "中广核集团核电上市平台；持股取 2025 年信用评级报告（直接+间接口径）",
        DR: "国家电投核电资产整合平台（电投核能拟注入）；廉江/白龙/莱阳业主股权仍在集团层面，未计入",
        HN: "华能集团以火电为主的上市平台；核电权益主要经集团层面持有",
    }
    H4 = ["上市平台", "涉及核电基地", "权益在运容量（MW）", "权益在建容量（MW）",
          "权益合计容量（MW）", "权益发电量（亿kWh·2025H1）", "说明"]
    w4 = wb.create_sheet("上市平台权益汇总")
    w4.append(H4)
    for c in range(1, len(H4) + 1):
        cell = w4.cell(row=1, column=c)
        cell.fill, cell.font, cell.border = hfill, hfont, bd
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    w4.row_dimensions[1].height = 30
    for i, name in enumerate(sorted(EQ, key=lambda k: -(EQ[k]["op"] + EQ[k]["uc"])), start=2):
        d = EQ[name]
        w4.append([name, "%d 个" % len(d["bases"]), round(d["op"], 1), round(d["uc"], 1),
                   round(d["op"] + d["uc"], 1), round(d["gen"], 2), NOTE4.get(name, "")])
        for c in range(1, len(H4) + 1):
            cell = w4.cell(row=i, column=c)
            cell.font, cell.border = bfont, bd
            cell.alignment = Alignment(vertical="center", wrap_text=(c == 7),
                                       horizontal="center" if c in (2, 3, 4, 5, 6) else "left")
        for c in (3, 4, 5):
            w4.cell(row=i, column=c).number_format = "#,##0"
    for col, w in zip("ABCDEFG", [22, 13, 17, 17, 17, 22, 52]):
        w4.column_dimensions[col].width = w
    w4.freeze_panes = "A2"

    # 口径与数据源
    w2 = wb.create_sheet("口径与数据源")
    w2.append(["项", "内容"])
    for c in (1, 2):
        cell = w2.cell(row=1, column=c)
        cell.fill, cell.font = hfill, hfont
        cell.alignment = Alignment(horizontal="center", vertical="center")
    for k, v in NOTES:
        w2.append([k, v.replace("{n}", str(n))])
    w2.column_dimensions["A"].width = 20
    w2.column_dimensions["B"].width = 120
    for i in range(2, len(NOTES) + 2):
        w2.cell(row=i, column=1).font = Font(name="PingFang SC", size=10.5, bold=True)
        w2.cell(row=i, column=1).alignment = Alignment(vertical="top")
        w2.cell(row=i, column=2).font = Font(name="PingFang SC", size=10.5)
        w2.cell(row=i, column=2).alignment = Alignment(vertical="top", wrap_text=True)
        w2.row_dimensions[i].height = 52
    w2.freeze_panes = "A2"

    # ── 导出看板数据（与 xlsx 同源）──
    GRP_SHORT = {"中核集团": "中核", "中广核": "中广核", "国家电投": "国家电投", "华能": "华能"}
    bases = []
    for base in order:
        a = agg[base]
        bases.append({
            "name": base, "prov": a["prov"], "group": a["grp"],
            "groupShort": GRP_SHORT.get(a["grp"].split("·")[0], a["grp"].split("·")[0]),
            "listed": a["lst"], "op": a["op"], "uc": a["uc"], "total": a["op"] + a["uc"],
            "capOp": round(a["cap_op"] / 1000, 2), "capUc": round(a["cap_uc"] / 1000, 2),
            "capAll": round((a["cap_op"] + a["cap_uc"]) / 1000, 2),
            "tech": "、".join(a["tech"]),
        })
    bases.sort(key=lambda b: -b["capAll"])

    tl = {}
    for base, proj, no, prov, grp, op, lst, rel, pct, st, dt, edt, tp, mw, gen, hr in U:
        if st == "商运" or not edt:
            continue
        try:
            y = int(str(edt)[:4])
        except ValueError:
            continue
        short = base.replace("核能供热发电厂", "").replace("核电厂", "").replace("核电基地", "")
        tl.setdefault(y, []).append(short + " " + no)
    timeline = [{"y": y, "n": len(v), "items": sorted(v)} for y, v in sorted(tl.items())]

    payload = {
        "stats": {
            "opUnits": sum(b["op"] for b in bases),
            "opCapGW": round(sum(b["capOp"] for b in bases), 1),
            "ucUnits": sum(b["uc"] for b in bases),
            "ucCapGW": round(sum(b["capUc"] for b in bases), 1),
            "genYear": "2025", "genY": 4670.2, "hours": 7858,
            "src": "台数/容量为本表口径；发电量与利用小时为中国核能行业协会 2025 年全年行业口径",
        },
        "bases": bases,
        "timeline": timeline,
    }
    UNITS_JSON.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
                          encoding="utf-8")

    # 煤电基地 sheet：与 geo_power_bases.json 同源，避免重跑覆盖用户在 06 文件中的表
    gcoal = json.loads(SRC.read_text(encoding="utf-8"))
    coal_sites = [x for x in gcoal.get("sites", []) if x.get("cat") == "coal"]
    w5 = wb.create_sheet("煤电基地")
    coal_hdr = ["煤电基地", "省份/区域", "纬度", "经度", "基地类别", "西电东送·北通道起点", "来源与口径"]
    for j, h in enumerate(coal_hdr, 1):
        c = w5.cell(row=1, column=j, value=h)
        c.font = Font(bold=True)
        c.fill = PatternFill("solid", fgColor="EDEFF2")
        c.alignment = Alignment(horizontal="center")
    coal_prov = {"锡林郭勒": "内蒙古", "鄂尔多斯": "内蒙古", "晋北": "山西", "晋中": "山西",
                 "晋东": "山西", "陕北": "陕西", "哈密": "新疆", "准东": "新疆", "宁东": "宁夏"}
    north_pts = set()
    for cor in gcoal.get("corridors", []):
        if "北通道" in (cor.get("name") or ""):
            for path in cor.get("paths", []):
                if path:
                    north_pts.add((path[0][0], path[0][1]))
    for i, st in enumerate(coal_sites, 2):
        nm = st["name"]
        vals = [nm, coal_prov.get(nm.replace("煤电基地", ""), "—"), st["lat"], st["lng"],
                "国家级千万千瓦级煤电基地",
                "是" if (st["lat"], st["lng"]) in north_pts else "否",
                "国家能源局《可再生能源发展规划》·国务院/新华社「西电东送」报道；坐标为规划基地质心近似值"]
        for j, v in enumerate(vals, 1):
            w5.cell(row=i, column=j, value=v)
    for col, width in {"A": 22, "B": 12, "C": 9, "D": 9, "E": 26, "F": 22, "G": 60}.items():
        w5.column_dimensions[col].width = width
    w5.freeze_panes = "A2"
    print(f"[nuclear-units] 煤电基地 {len(coal_sites)} 个 → sheet「煤电基地」")

    wb.save(OUT)
    op_n = sum(1 for x in U if x[9] == "商运")
    print(f"[nuclear-units] {n} 台机组（商运 {op_n} / 在建 {n - op_n}）→ {OUT.name} "
          f"({len(OUT.read_bytes()) / 1024:.1f} KB)")
    g = json.loads(SRC.read_text(encoding="utf-8"))
    print(f"[nuclear-units] 基地数 {len(g['nuclear']['plants'])}（源 json）· 本表 {len(set(x[0] for x in U))} 个")


if __name__ == "__main__":
    main()
