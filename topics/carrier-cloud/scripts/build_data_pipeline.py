# -*- coding: utf-8 -*-
"""
中国三大运营商云与智算业务 · P0 数据治理与口径核验管道
============================================================
单一数据源原则 (Single Source of Truth)：
  - 唯一财务主口径：三家香港上市公司合并报表 (HKFRS / IFRS, 单位：人民币百万元)
      * 中国电信 (0728.HK)
      * 中国移动 (0941.HK)
      * 中国联通 (0762.HK)   ← 严格排除 A 股 600050.SH 红筹持股差异污染
  - 严格数据层级标注 (data_tier)：
      DISCLOSED   = 港交所/公司官方财报或公告直接披露
      THIRD_PARTY = IDC 等权威第三方研究机构发布
      ESTIMATED   = 基于披露增速/比例推算或行业估算
      ILLUSTRATIVE= 历史原型主观示意值（已物理隔离至 Quarantine 表，禁止与实测混用）
      MISSING     = 官方未披露

输出产物：
  1. data/carrier_cloud_hkex_master.xlsx   带 Excel 公式、校验灯、样式与血缘说明的主数据工作簿
  2. data/carrier_cloud_hkex.json          供 P2 React/Vite + ECharts 工作台直接消费的结构化 JSON
  3. data/validation_report.json           自动化勾稽校验结果日志
"""
from __future__ import annotations

import json
import os
from datetime import datetime
from typing import Any, Dict, List

import openpyxl
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
XLSX_OUT = os.path.join(DATA_DIR, "carrier_cloud_hkex_master.xlsx")
JSON_OUT = os.path.join(DATA_DIR, "carrier_cloud_hkex.json")
VAL_OUT = os.path.join(DATA_DIR, "validation_report.json")

# =====================================================================
# 1. 元信息与运营商注册表
# =====================================================================
META = {
    "title": "三大运营商云与智算业务 · 港股单一数据源",
    "version": "P1-v1.0",
    "generatedAt": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    "accountingStandard": "IFRS / HKFRS（香港上市公司合并报表）",
    "currency": "RMB",
    "financialUnit": "百万元人民币 (RMB Million)",
    "displayUnitHint": "前端展示可 ÷100 换算为亿元",
    "carriers": [
        {"key": "telecom", "name": "中国电信", "cloudName": "天翼云", "ticker": "0728.HK", "color": "#1A6FD4"},
        {"key": "mobile", "name": "中国移动", "cloudName": "移动云/算力服务", "ticker": "0941.HK", "color": "#16A36A"},
        {"key": "unicom", "name": "中国联通", "cloudName": "联通云", "ticker": "0762.HK", "color": "#E0241B"},
    ],
    "dataTiers": {
        "DISCLOSED": {"label": "法定披露", "desc": "港交所公告 / 年报 / 中报直接披露"},
        "THIRD_PARTY": {"label": "第三方机构", "desc": "IDC 等权威市场跟踪报告"},
        "ESTIMATED": {"label": "估算/倒算", "desc": "据官方增速、占比或 H2=FY-H1 推算"},
        "ILLUSTRATIVE": {"label": "主观示意(已隔离)", "desc": "无公开实测锚点，不得作为结论依据"},
        "MISSING": {"label": "未披露", "desc": "公司财报未单列披露"},
    },
}

# =====================================================================
# 2. 港股合并财务报表主数据 (RMB 百万元) —— 2024FY / 2025FY / 2026H1
# =====================================================================
FINANCIALS_HK: List[Dict[str, Any]] = [
    # ---------- 中国电信 0728.HK ----------
    {
        "carrier": "telecom", "ticker": "0728.HK", "period": "2024FY", "periodType": "FY",
        "operatingRevenue": 529417, "serviceRevenue": 482033,
        "profitAttributable": 33012, "ebitda": 140847, "depreciationAmort": 101044,
        "capex": 93500, "operatingCashFlow": 145049, "fcfReported": 22176,
        "fcfDefNote": "电信FCF=EBITDA-CapEx-所得税-使用权资产折旧(不含土地使用权)",
        "arGross": 53587, "arAllowance": 10720, "arNet": 42867,
        "contractAssets": None, "leasePayment": 15428, "leaseScopeNote": "租赁负债本金偿付",
        "totalAssets": 866625, "totalLiabilities": 410073, "totalEquity": 456552,
        "equityAttr": 452390, "nci": 4162,
        "dpsCurrency": "RMB", "dpsValue": 0.2598, "payoutRatioPct": 72.0,
        "cloudOrComputeRev": 113900, "cloudRevLabel": "天翼云收入", "cloudRevYoYPct": 17.1,
        "daScopeNote": "总折旧及摊销(含PP&E/无形/ROU)",
        "tier": "DISCLOSED", "source": "中国电信(0728.HK) 2024年报",
    },
    {
        "carrier": "telecom", "ticker": "0728.HK", "period": "2025FY", "periodType": "FY",
        "operatingRevenue": 529559, "serviceRevenue": 485400,
        "profitAttributable": 33185, "ebitda": 143900, "depreciationAmort": 104198,
        "capex": 80400, "operatingCashFlow": 125069, "fcfReported": 44700,
        "fcfDefNote": "2025年报披露FCF=447亿(OCF-CapEx=44,669M高度一致)",
        "arGross": 67878, "arAllowance": 14732, "arNet": 53146,
        "contractAssets": 4123, "leasePayment": 16792, "leaseScopeNote": "租赁负债本金偿付",
        "totalAssets": 870644, "totalLiabilities": 402384, "totalEquity": 468260,
        "equityAttr": 461122, "nci": 7138,
        "dpsCurrency": "RMB", "dpsValue": 0.2720, "payoutRatioPct": 75.0,
        "cloudOrComputeRev": 120700, "cloudRevLabel": "天翼云收入", "cloudRevYoYPct": 6.0,
        "daScopeNote": "总折旧及摊销(含PP&E/无形/ROU)",
        "tier": "DISCLOSED", "source": "中国电信(0728.HK) 2025年报",
    },
    {
        "carrier": "telecom", "ticker": "0728.HK", "period": "2026H1", "periodType": "H1",
        "operatingRevenue": 259010, "serviceRevenue": 244100,
        "profitAttributable": 19588, "ebitda": 74400, "depreciationAmort": 51378,
        "capex": 32400, "operatingCashFlow": 61375, "fcfReported": 28900,
        "fcfDefNote": "OCF 61,375 - CapEx 32,400 = 28,975M，与披露289亿吻合",
        "arGross": 92591, "arAllowance": 20797, "arNet": 71794,
        "contractAssets": 4433, "leasePayment": 3915, "leaseScopeNote": "租赁负债本金偿付(25H1为6,955M)",
        "totalAssets": 884719, "totalLiabilities": 405316, "totalEquity": 479403,
        "equityAttr": 471883, "nci": 7520,
        "dpsCurrency": "RMB", "dpsValue": 0.1606, "payoutRatioPct": 75.0,
        "cloudOrComputeRev": 61800, "cloudRevLabel": "天翼云收入(另智能收入311亿,+7.1%)", "cloudRevYoYPct": 7.8,
        "daScopeNote": "总折旧及摊销(含PP&E/无形/ROU)",
        "tier": "DISCLOSED", "source": "中国电信(0728.HK) 2026中报(IFRS)",
    },
    # ---------- 中国移动 0941.HK ----------
    {
        "carrier": "mobile", "ticker": "0941.HK", "period": "2024FY", "periodType": "FY",
        "operatingRevenue": 1040800, "serviceRevenue": 889500,
        "profitAttributable": 138400, "ebitda": 333700, "depreciationAmort": 191101,
        "capex": 164000, "operatingCashFlow": 315741, "fcfReported": 151700,
        "fcfDefNote": "移动FCF=OCF-CapEx(315,741-164,000=151,741M)",
        "arGross": None, "arAllowance": None, "arNet": 75741,
        "contractAssets": None, "leasePayment": 29037, "leaseScopeNote": "租赁负债本息偿付(含利息)",
        "totalAssets": 2108127, "totalLiabilities": 711588, "totalEquity": 1396539,
        "equityAttr": 1392032, "nci": 4507,
        "dpsCurrency": "HKD", "dpsValue": 5.09, "payoutRatioPct": 73.0,
        "cloudOrComputeRev": 100400, "cloudRevLabel": "移动云(旧口径,2025起停用)", "cloudRevYoYPct": 20.4,
        "daScopeNote": "总折旧及摊销(2024起5G设备年限7→10年减折旧约190.7亿)",
        "tier": "DISCLOSED", "source": "中国移动(0941.HK) 2024年报",
    },
    {
        "carrier": "mobile", "ticker": "0941.HK", "period": "2025FY", "periodType": "FY",
        "operatingRevenue": 1050200, "serviceRevenue": 895500,
        "profitAttributable": 137095, "ebitda": 338900, "depreciationAmort": 189999,
        "capex": 150900, "operatingCashFlow": 232919, "fcfReported": 82000,
        "fcfDefNote": "移动FCF=OCF-CapEx(232,919-150,900=82,019M)",
        "arGross": None, "arAllowance": None, "arNet": 99762,
        "contractAssets": None, "leasePayment": 33798, "leaseScopeNote": "租赁负债本息偿付(含利息)",
        "totalAssets": 2128182, "totalLiabilities": 695331, "totalEquity": 1432851,
        "equityAttr": 1428475, "nci": 4376,
        "dpsCurrency": "HKD", "dpsValue": 5.27, "payoutRatioPct": 75.0,
        "cloudOrComputeRev": 89800, "cloudRevLabel": "算力服务(新口径:移动云+IDC,不可直比2024)", "cloudRevYoYPct": 11.1,
        "daScopeNote": "总折旧及摊销",
        "tier": "DISCLOSED", "source": "中国移动(0941.HK) 2025年报",
    },
    {
        "carrier": "mobile", "ticker": "0941.HK", "period": "2026H1", "periodType": "H1",
        "operatingRevenue": 538000, "serviceRevenue": 452700,
        "profitAttributable": 78934, "ebitda": 173600, "depreciationAmort": 95370,
        "capex": 61000, "operatingCashFlow": 114854, "fcfReported": 53900,
        "fcfDefNote": "移动FCF=OCF-CapEx(114,854-61,000=53,854M)",
        "arGross": None, "arAllowance": None, "arNet": 122239,
        "contractAssets": None, "leasePayment": None, "leaseScopeNote": "26H1单列值暂未检索到(注:26_9M为21,950M,25H1为18,034M)",
        "totalAssets": 2156804, "totalLiabilities": 695551, "totalEquity": 1461253,
        "equityAttr": 1456843, "nci": 4410,
        "dpsCurrency": "HKD", "dpsValue": 2.9003, "payoutRatioPct": None,
        "cloudOrComputeRev": None, "cloudRevLabel": "未单列(算力+智能占主营22.6%)", "cloudRevYoYPct": None,
        "daScopeNote": "总折旧及摊销(已从PP&E 69,688M修正为中报综合收益表全口径95,370M)",
        "tier": "DISCLOSED", "source": "中国移动(0941.HK) 2026中报",
    },
    # ---------- 中国联通 0762.HK ----------
    {
        "carrier": "unicom", "ticker": "0762.HK", "period": "2024FY", "periodType": "FY",
        "operatingRevenue": 389590, "serviceRevenue": 346411,
        "profitAttributable": 20610, "ebitda": 99420, "depreciationAmort": 83390,
        "capex": 61370, "operatingCashFlow": 89400, "fcfReported": 28030,
        "fcfDefNote": "联通FCF=OCF-CapEx(89,400-61,370=28,030M)",
        "arGross": 77547, "arAllowance": 23817, "arNet": 53730,
        "contractAssets": None, "leasePayment": 12887, "leaseScopeNote": "租赁负债本金偿付",
        "totalAssets": 671237, "totalLiabilities": 307667, "totalEquity": 363570,
        "equityAttr": None, "nci": None,
        "dpsCurrency": "RMB", "dpsValue": 0.4043, "payoutRatioPct": 60.0,
        "cloudOrComputeRev": 68600, "cloudRevLabel": "联通云收入", "cloudRevYoYPct": 34.5,
        "daScopeNote": "总折旧及摊销",
        "tier": "DISCLOSED", "source": "中国联通(0762.HK) 2024年报(serviceRevenue据EBITDA率28.7%反推标注)",
    },
    {
        "carrier": "unicom", "ticker": "0762.HK", "period": "2025FY", "periodType": "FY",
        "operatingRevenue": 392220, "serviceRevenue": 347740,
        "profitAttributable": 20816, "ebitda": 99420, "depreciationAmort": 80831,
        "capex": 54150, "operatingCashFlow": 90175, "fcfReported": 36000,
        "fcfDefNote": "联通FCF=OCF-CapEx(90,175-54,150=36,025M)",
        "arGross": 93979, "arAllowance": 27985, "arNet": 65994,
        "contractAssets": 1096, "leasePayment": 13384, "leaseScopeNote": "租赁负债本金偿付",
        "totalAssets": 669618, "totalLiabilities": 298751, "totalEquity": 370867,
        "equityAttr": 368282, "nci": 2585,
        "dpsCurrency": "RMB", "dpsValue": 0.4170, "payoutRatioPct": 61.3,
        "cloudOrComputeRev": 72167, "cloudRevLabel": "联通云收入(估算:2024×1.052)", "cloudRevYoYPct": 5.2,
        "daScopeNote": "总折旧及摊销",
        "tier": "DISCLOSED", "source": "中国联通(0762.HK) 2025年报(联通云绝对额为估算)",
    },
    {
        "carrier": "unicom", "ticker": "0762.HK", "period": "2026H1", "periodType": "H1",
        "operatingRevenue": 201364, "serviceRevenue": 177960,
        "profitAttributable": 9468, "ebitda": 47420, "depreciationAmort": 40010,
        "capex": 24080, "operatingCashFlow": 32940, "fcfReported": 8860,
        "fcfDefNote": "联通FCF=OCF-CapEx(32,940-24,080=8,860M)",
        "arGross": 115131, "arAllowance": 34716, "arNet": 80415,
        "contractAssets": 1340, "leasePayment": 6163, "leaseScopeNote": "租赁负债本金偿付(25H1为6,533M)",
        "totalAssets": 676089, "totalLiabilities": 300292, "totalEquity": 375797,
        "equityAttr": 373186, "nci": 2611,
        "dpsCurrency": "RMB", "dpsValue": 0.0, "payoutRatioPct": 0.0,
        "cloudOrComputeRev": None, "cloudRevLabel": "未单列(算力收入419亿,+13%)", "cloudRevYoYPct": None,
        "daScopeNote": "总折旧及摊销(-0.8% YoY)",
        "tier": "DISCLOSED", "source": "中国联通(0762.HK) 2026中报(暂停中期派息)",
    },
]

# =====================================================================
# 3. 港交所 2026 前三季度未经审计核心公告数据 (RMB 百万元) —— 独立存放防混用
# =====================================================================
HKEX_2026_9M: List[Dict[str, Any]] = [
    {
        "carrier": "telecom", "ticker": "0728.HK", "period": "2026_9M",
        "operatingRevenue": 380099, "revYoYPct": -3.59,
        "serviceRevenue": None, "profitAttributable": 26207, "profitYoYPct": -14.84,
        "ebitda": 108000, "ebitdaYoYPct": None, "operatingCashFlow": 97717,
        "q3RevReported": 121089, "q3ProfitReported": 6620,
        "aiCloudNote": "智能收入462亿元(占主营12.9%)；未单列云收入",
        "source": "0728.HK 2026年首三季公告(2026-10-22)", "tier": "DISCLOSED",
    },
    {
        "carrier": "mobile", "ticker": "0941.HK", "period": "2026_9M",
        "operatingRevenue": 780295, "revYoYPct": -1.8,
        "serviceRevenue": 657700, "profitAttributable": 106198, "profitYoYPct": -7.9,
        "ebitda": 247500, "ebitdaYoYPct": -6.7, "operatingCashFlow": 185290,
        "q3RevReported": 242300, "q3ProfitReported": 27300,
        "aiCloudNote": "其他业务收入1,226亿(+9.9%)；未单列云/算力绝对额",
        "source": "0941.HK 2026年首三季公告(2026-10-20)", "tier": "DISCLOSED",
    },
    {
        "carrier": "unicom", "ticker": "0762.HK", "period": "2026_9M",
        "operatingRevenue": 294650, "revYoYPct": 0.6,
        "serviceRevenue": 260890, "profitAttributable": 13280, "profitYoYPct": -33.6,
        "ebitda": None, "ebitdaYoYPct": None, "operatingCashFlow": None,
        "q3RevReported": 93283, "q3ProfitReported": 3810,
        "aiCloudNote": "算力收入增速约+12.2%(另见业绩沟通口径)；未单列云收入",
        "source": "0762.HK 2026年首三季公告(2026-10-29) — 已修正原HTML误用A股58.03亿问题",
        "tier": "DISCLOSED",
    },
]

# =====================================================================
# 4. 移动应收账款账龄结构 (0941.HK 港股法定披露, RMB 百万元)
# =====================================================================
MOBILE_AR_AGING: List[Dict[str, Any]] = [
    {"period": "2024FY", "d0_30": 23330, "d31_60": 8036, "d61_90": 6220, "d91_365": 28818, "over_365": 9337, "tier": "DISCLOSED", "source": "0941.HK 2025年报附注"},
    {"period": "2025FY", "d0_30": 29343, "d31_60": 12266, "d61_90": 8007, "d91_365": 34077, "over_365": 16069, "tier": "DISCLOSED", "source": "0941.HK 2025年报附注"},
    {"period": "2026H1", "d0_30": 28649, "d31_60": 12675, "d61_90": 9771, "d91_365": 52185, "over_365": 18959, "tier": "DISCLOSED", "source": "0941.HK 2026中报附注"},
]

# =====================================================================
# 4.5 2023FY 周期基数 + 2025H1 同比基数 + 2026H1 营业利润瀑布桥 (RMB 百万元)
# =====================================================================
HISTORY_2023: List[Dict[str, Any]] = [
    {"carrier": "telecom", "ticker": "0728.HK", "period": "2023FY", "operatingRevenue": 513551, "profitAttributable": 30446, "ebitda": 136830, "depreciationAmort": 99702, "capex": 98800, "arGross": None, "arAllowance": None, "arNet": 32210, "source": "0728.HK 2023年报", "tier": "DISCLOSED"},
    {"carrier": "mobile", "ticker": "0941.HK", "period": "2023FY", "operatingRevenue": 1009301, "profitAttributable": 131800, "ebitda": 341500, "depreciationAmort": None, "capex": 180300, "arGross": None, "arAllowance": None, "arNet": 54881, "source": "0941.HK 2023年报(AR据2024年报比较数)", "tier": "DISCLOSED"},
    {"carrier": "unicom", "ticker": "0762.HK", "period": "2023FY", "operatingRevenue": 372597, "profitAttributable": 18726, "ebitda": 99228, "depreciationAmort": 84847, "capex": 73870, "arGross": 57349, "arAllowance": 18657, "arNet": 38692, "source": "0762.HK 2023年报", "tier": "DISCLOSED"},
]

H1_OP_BRIDGE: List[Dict[str, Any]] = [
    {
        "carrier": "telecom", "ticker": "0728.HK",
        "rev25H1": 271469, "rev26H1": 259010,
        "opEx25H1": 242920, "opEx26H1": 237492,
        "np25H1": 23017, "np26H1": 19588,
        "ebitda25H1": 80588, "ebitda26H1": 74400,
        "creditImpairment25H1": 5547, "creditImpairment26H1": 6444,
        "source": "0728.HK 2026中报未审计综合收益表(减值损失取自CAS附注)",
        "items": [
            {"key": "networkOps", "label": "网络运维及支撑", "v25": 78288, "v26": 77143},
            {"key": "da", "label": "折旧及摊销(D&A)", "v25": 52039, "v26": 51378},
            {"key": "personnel", "label": "人工及薪酬费用", "v25": 50438, "v26": 49389},
            {"key": "sga", "label": "销售/一般及管理", "v25": 32783, "v26": 32759},
            {"key": "otherOpEx", "label": "其他营业费用", "v25": 29372, "v26": 26823},
        ],
    },
    {
        "carrier": "mobile", "ticker": "0941.HK",
        "rev25H1": 543769, "rev26H1": 538000,
        "opEx25H1": 453224, "opEx26H1": 459779,
        "np25H1": 84235, "np26H1": 78934,
        "ebitda25H1": 185958, "ebitda26H1": 173600,
        "creditImpairment25H1": None, "creditImpairment26H1": None,
        "source": "0941.HK 2026中报未审计综合收益表(全口径D&A)",
        "items": [
            {"key": "networkOps", "label": "网络运维及支撑", "v25": 139882, "v26": 140617},
            {"key": "da", "label": "折旧及摊销(全口径)", "v25": 95413, "v26": 95370},
            {"key": "personnel", "label": "人工及福利费用", "v25": 77393, "v26": 75224},
            {"key": "cogs", "label": "商品销售成本(终端)", "v25": 74730, "v26": 84132},
            {"key": "sellOther", "label": "销售及其他营业费用", "v25": 65806, "v26": 64436},
        ],
    },
    {
        "carrier": "unicom", "ticker": "0762.HK",
        "rev25H1": 200202, "rev26H1": 201364,
        "opEx25H1": 186280, "opEx26H1": 193960,
        "np25H1": 14484, "np26H1": 9468,
        "ebitda25H1": 54240, "ebitda26H1": 47420,
        "creditImpairment25H1": None, "creditImpairment26H1": None,
        "source": "0762.HK 2026中报未审计综合收益表(注：G&A及其他含残差对齐总成本)",
        "items": [
            {"key": "da", "label": "折旧及摊销(D&A)", "v25": 40320, "v26": 40013},
            {"key": "personnel", "label": "人工及福利费用", "v25": 28609, "v26": 34140},
            {"key": "networkOps", "label": "网络运维及支撑", "v25": 31366, "v26": 32903},
            {"key": "cogs", "label": "通信产品销售成本", "v25": 21111, "v26": 22617},
            {"key": "selling", "label": "销售及营销费用", "v25": 18172, "v26": 18058},
            {"key": "interconn", "label": "网间结算支出", "v25": 5467, "v26": 5317},
            {"key": "gaOther", "label": "G&A及其他成本", "v25": 41235, "v26": 40912},
        ],
    },
]

# =====================================================================
# 5. 云/算力收入长序列 (2021–2025, 亿元 RMB)
# =====================================================================
CLOUD_TRAJECTORY: List[Dict[str, Any]] = [
    {"year": 2021, "telecom": 279, "telecomTier": "DISCLOSED", "mobile": 242, "mobileScope": "移动云(旧口径)", "mobileTier": "DISCLOSED", "unicom": 163, "unicomTier": "DISCLOSED", "note": "年报披露"},
    {"year": 2022, "telecom": 579, "telecomTier": "DISCLOSED", "mobile": 503, "mobileScope": "移动云(旧口径)", "mobileTier": "DISCLOSED", "unicom": 361, "unicomTier": "DISCLOSED", "note": "年报披露"},
    {"year": 2023, "telecom": 972, "telecomTier": "DISCLOSED", "mobile": 833, "mobileScope": "移动云(旧口径)", "mobileTier": "DISCLOSED", "unicom": 510, "unicomTier": "DISCLOSED", "note": "年报披露"},
    {"year": 2024, "telecom": 1139, "telecomTier": "DISCLOSED", "mobile": 1004, "mobileScope": "移动云(旧口径)", "mobileTier": "DISCLOSED", "unicom": 686, "unicomTier": "DISCLOSED", "note": "年报披露"},
    {"year": 2025, "telecom": 1207, "telecomTier": "DISCLOSED", "mobile": 898, "mobileScope": "算力服务(新口径:移动云+IDC)", "mobileTier": "DISCLOSED", "unicom": 721.7, "unicomTier": "ESTIMATED", "note": "移动2025口径断裂不可直算同比；联通2025仅披露增速+5.2%"},
]

# =====================================================================
# 6. 智算规模 (EFLOPS, FP16) —— 严格拆自有 vs 接入，拒绝将未拆分项冒充自有
# =====================================================================
AI_COMPUTE: List[Dict[str, Any]] = [
    {"carrier": "mobile", "period": "2025H1", "selfOwned": 33.3, "partnerOrAccess": 28.0, "total": 61.3, "splitDisclosed": True, "tier": "DISCLOSED", "note": "总61.3，其中自建33.3，差额28.0为接入/合作（已修复原HTML全计入自有Bug）"},
    {"carrier": "mobile", "period": "2025FY", "selfOwned": None, "partnerOrAccess": None, "total": 92.5, "splitDisclosed": False, "tier": "DISCLOSED", "note": "仅披露总规模，未拆分自有/接入"},
    {"carrier": "mobile", "period": "2026H1", "selfOwned": None, "partnerOrAccess": None, "total": 112.7, "splitDisclosed": False, "tier": "DISCLOSED", "note": "仅披露总规模，未拆分自有/接入"},
    {"carrier": "telecom", "period": "2025H1", "selfOwned": 43.0, "partnerOrAccess": None, "total": 43.0, "splitDisclosed": True, "tier": "DISCLOSED", "note": "仅披露自有智算口径，与移动/联通总口径不可直接横比"},
    {"carrier": "telecom", "period": "2025FY", "selfOwned": 46.0, "partnerOrAccess": 45.0, "total": 91.0, "splitDisclosed": True, "tier": "DISCLOSED", "note": "自有46 + 接入45"},
    {"carrier": "telecom", "period": "2026H1", "selfOwned": 70.8, "partnerOrAccess": 48.0, "total": 118.8, "splitDisclosed": True, "tier": "DISCLOSED", "note": "自有70.8 + 接入48"},
    {"carrier": "unicom", "period": "2025H1", "selfOwned": None, "partnerOrAccess": None, "total": 30.0, "splitDisclosed": False, "tier": "DISCLOSED", "note": "仅披露总规模"},
    {"carrier": "unicom", "period": "2025FY", "selfOwned": None, "partnerOrAccess": None, "total": 45.0, "splitDisclosed": False, "tier": "DISCLOSED", "note": "仅披露总规模"},
    {"carrier": "unicom", "period": "2026H1", "selfOwned": None, "partnerOrAccess": None, "total": 45.0, "splitDisclosed": False, "tier": "DISCLOSED", "note": "公告称超45 EFLOPS"},
]

# =====================================================================
# 7. CapEx 与算力投资结构 (亿元 RMB) —— 年度 + 半年度，区分实际/规划/下限
# =====================================================================
CAPEX_DATA: List[Dict[str, Any]] = [
    # 全年实际与 2026 规划
    {"carrier": "telecom", "period": "2025FY", "periodType": "FY", "totalCapex": 804.0, "aiCapex": 202.0, "aiBoundType": "EXACT", "tier": "DISCLOSED", "note": "2025年报实际"},
    {"carrier": "telecom", "period": "2026P", "periodType": "PLAN", "totalCapex": 730.0, "aiCapex": 255.0, "aiBoundType": "EXACT", "tier": "DISCLOSED", "note": "2026年度指引"},
    {"carrier": "mobile", "period": "2025FY", "periodType": "FY", "totalCapex": 1509.0, "aiCapex": 233.0, "aiBoundType": "APPROX", "tier": "ESTIMATED", "note": "2025年报总CapEx 1509；算力约233"},
    {"carrier": "mobile", "period": "2026P", "periodType": "PLAN", "totalCapex": 1366.0, "aiCapex": 378.0, "aiBoundType": "EXACT", "tier": "DISCLOSED", "note": "2026年度指引"},
    {"carrier": "unicom", "period": "2025FY", "periodType": "FY", "totalCapex": 541.5, "aiCapex": None, "aiBoundType": "MISSING", "tier": "DISCLOSED", "note": "2025年报实际541.5亿；算力未单列"},
    {"carrier": "unicom", "period": "2026P", "periodType": "PLAN", "totalCapex": 500.0, "aiCapex": 175.0, "aiBoundType": "LOWER_BOUND", "tier": "DISCLOSED", "note": "仅披露算力占比>35%(即>175亿)，加总须标≥808亿"},
    # 半年序列
    {"carrier": "telecom", "period": "2025H1", "periodType": "H1", "totalCapex": 342.0, "aiCapex": 79.0, "aiBoundType": "APPROX", "tier": "ESTIMATED", "note": "据2026H1反推"},
    {"carrier": "telecom", "period": "2025H2", "periodType": "H2", "totalCapex": 462.0, "aiCapex": 123.0, "aiBoundType": "APPROX", "tier": "ESTIMATED", "note": "倒算: FY-H1"},
    {"carrier": "telecom", "period": "2026H1", "periodType": "H1", "totalCapex": 324.0, "aiCapex": 153.9, "aiBoundType": "APPROX", "tier": "ESTIMATED", "note": "总CapEx 324披露；媒体披露算力占比47.5%→324×0.475=153.9亿(修正原155/324=47.8%冲突)"},
    {"carrier": "mobile", "period": "2025H1", "periodType": "H1", "totalCapex": 584.0, "aiCapex": 91.0, "aiBoundType": "EXACT", "tier": "DISCLOSED", "note": "2025中报"},
    {"carrier": "mobile", "period": "2025H2", "periodType": "H2", "totalCapex": 925.0, "aiCapex": 142.0, "aiBoundType": "APPROX", "tier": "ESTIMATED", "note": "倒算: FY-H1"},
    {"carrier": "mobile", "period": "2026H1", "periodType": "H1", "totalCapex": 610.0, "aiCapex": 156.0, "aiBoundType": "EXACT", "tier": "DISCLOSED", "note": "2026中报(已修复原Excel 07表误填645.9代理值);另智能网37亿"},
    {"carrier": "unicom", "period": "2025H1", "periodType": "H1", "totalCapex": 202.0, "aiCapex": None, "aiBoundType": "MISSING", "tier": "DISCLOSED", "note": "算力未披露"},
    {"carrier": "unicom", "period": "2025H2", "periodType": "H2", "totalCapex": 339.5, "aiCapex": None, "aiBoundType": "MISSING", "tier": "ESTIMATED", "note": "倒算: 541.5-202.0"},
    {"carrier": "unicom", "period": "2026H1", "periodType": "H1", "totalCapex": 240.8, "aiCapex": 89.1, "aiBoundType": "APPROX", "tier": "ESTIMATED", "note": "总CapEx 240.8披露；算力占比37%→89.1亿"},
]

# =====================================================================
# 8. IDC 市场份额 —— 每组严格单一统计时点与口径，修复 99%/100.2% 及备注名次错
# =====================================================================
MARKET_SHARE: List[Dict[str, Any]] = [
    # 公有云 IaaS 2024
    {"segment": "public_iaas", "segmentLabel": "公有云 IaaS", "period": "2024", "vendor": "阿里云", "sharePct": 26.1, "isCarrier": False, "tier": "THIRD_PARTY", "source": "IDC 中国公有云服务市场跟踪", "note": ""},
    {"segment": "public_iaas", "segmentLabel": "公有云 IaaS", "period": "2024", "vendor": "华为云", "sharePct": 13.2, "isCarrier": False, "tier": "THIRD_PARTY", "source": "IDC 中国公有云服务市场跟踪", "note": ""},
    {"segment": "public_iaas", "segmentLabel": "公有云 IaaS", "period": "2024", "vendor": "天翼云", "sharePct": 13.1, "isCarrier": True, "tier": "THIRD_PARTY", "source": "IDC 中国公有云服务市场跟踪", "note": "全行业第3 / 运营商第1"},
    {"segment": "public_iaas", "segmentLabel": "公有云 IaaS", "period": "2024", "vendor": "移动云", "sharePct": 9.3, "isCarrier": True, "tier": "THIRD_PARTY", "source": "IDC 中国公有云服务市场跟踪", "note": "全行业第4 / 运营商第2"},
    {"segment": "public_iaas", "segmentLabel": "公有云 IaaS", "period": "2024", "vendor": "腾讯云", "sharePct": 8.1, "isCarrier": False, "tier": "THIRD_PARTY", "source": "IDC 中国公有云服务市场跟踪", "note": ""},
    {"segment": "public_iaas", "segmentLabel": "公有云 IaaS", "period": "2024", "vendor": "其他", "sharePct": 30.2, "isCarrier": False, "tier": "THIRD_PARTY", "source": "IDC 中国公有云服务市场跟踪", "note": ""},
    # 公有云 IaaS 2025
    {"segment": "public_iaas", "segmentLabel": "公有云 IaaS", "period": "2025", "vendor": "阿里云", "sharePct": 27.9, "isCarrier": False, "tier": "THIRD_PARTY", "source": "IDC 中国公有云服务市场(2025H2)跟踪", "note": "全行业第1"},
    {"segment": "public_iaas", "segmentLabel": "公有云 IaaS", "period": "2025", "vendor": "天翼云", "sharePct": 12.1, "isCarrier": True, "tier": "THIRD_PARTY", "source": "IDC 中国公有云服务市场(2025H2)跟踪", "note": "全行业第2 / 运营商第1（已修正原Excel误标“运营商中第三”）"},
    {"segment": "public_iaas", "segmentLabel": "公有云 IaaS", "period": "2025", "vendor": "移动云", "sharePct": 10.1, "isCarrier": True, "tier": "THIRD_PARTY", "source": "IDC 中国公有云服务市场(2025H2)跟踪", "note": "全行业第3 / 反超华为云"},
    {"segment": "public_iaas", "segmentLabel": "公有云 IaaS", "period": "2025", "vendor": "华为云", "sharePct": 9.5, "isCarrier": False, "tier": "THIRD_PARTY", "source": "IDC 中国公有云服务市场(2025H2)跟踪", "note": "全行业第4"},
    {"segment": "public_iaas", "segmentLabel": "公有云 IaaS", "period": "2025", "vendor": "腾讯云", "sharePct": 8.0, "isCarrier": False, "tier": "THIRD_PARTY", "source": "IDC 中国公有云服务市场(2025H2)跟踪", "note": "全行业第5"},
    {"segment": "public_iaas", "segmentLabel": "公有云 IaaS", "period": "2025", "vendor": "其他", "sharePct": 32.4, "isCarrier": False, "tier": "THIRD_PARTY", "source": "IDC 中国公有云服务市场(2025H2)跟踪", "note": ""},
    # 政务公有云 2024 (市场规模 172.4 亿元)
    {"segment": "gov_public", "segmentLabel": "政务公有云(To G)", "period": "2024", "vendor": "天翼云", "sharePct": 26.1, "isCarrier": True, "tier": "THIRD_PARTY", "source": "IDC《中国政务云市场份额，2024：政务公有云》", "note": "第1(连续4年)"},
    {"segment": "gov_public", "segmentLabel": "政务公有云(To G)", "period": "2024", "vendor": "华为云", "sharePct": 17.3, "isCarrier": False, "tier": "THIRD_PARTY", "source": "IDC《中国政务云市场份额，2024：政务公有云》", "note": "第2"},
    {"segment": "gov_public", "segmentLabel": "政务公有云(To G)", "period": "2024", "vendor": "移动云", "sharePct": 12.8, "isCarrier": True, "tier": "THIRD_PARTY", "source": "IDC《中国政务云市场份额，2024：政务公有云》", "note": "第3（已修复D3表误写“移动未单列披露”）"},
    {"segment": "gov_public", "segmentLabel": "政务公有云(To G)", "period": "2024", "vendor": "其他", "sharePct": 43.8, "isCarrier": False, "tier": "THIRD_PARTY", "source": "IDC《中国政务云市场份额，2024：政务公有云》", "note": "含联通云等"},
    # 专属云 2024H2 (已修复原HTML“运营商包揽前三”旧文案错)
    {"segment": "dedicated", "segmentLabel": "专属云/私有云(To B)", "period": "2024H2", "vendor": "天翼云", "sharePct": 23.0, "isCarrier": True, "tier": "THIRD_PARTY", "source": "IDC《中国专属云服务市场(2024H2)跟踪》", "note": "第1"},
    {"segment": "dedicated", "segmentLabel": "专属云/私有云(To B)", "period": "2024H2", "vendor": "移动云", "sharePct": 12.6, "isCarrier": True, "tier": "THIRD_PARTY", "source": "IDC《中国专属云服务市场(2024H2)跟踪》", "note": "第2"},
    {"segment": "dedicated", "segmentLabel": "专属云/私有云(To B)", "period": "2024H2", "vendor": "京东云", "sharePct": 11.1, "isCarrier": False, "tier": "THIRD_PARTY", "source": "IDC《中国专属云服务市场(2024H2)跟踪》", "note": "第3"},
    {"segment": "dedicated", "segmentLabel": "专属云/私有云(To B)", "period": "2024H2", "vendor": "浪潮云", "sharePct": 9.3, "isCarrier": False, "tier": "THIRD_PARTY", "source": "IDC《中国专属云服务市场(2024H2)跟踪》", "note": "第4"},
    {"segment": "dedicated", "segmentLabel": "专属云/私有云(To B)", "period": "2024H2", "vendor": "联通云", "sharePct": 8.9, "isCarrier": True, "tier": "THIRD_PARTY", "source": "IDC《中国专属云服务市场(2024H2)跟踪》", "note": "第5（修正原“包揽前三”旧文案）"},
    {"segment": "dedicated", "segmentLabel": "专属云/私有云(To B)", "period": "2024H2", "vendor": "其他", "sharePct": 35.1, "isCarrier": False, "tier": "THIRD_PARTY", "source": "IDC《中国专属云服务市场(2024H2)跟踪》", "note": ""},
    # 公有云 IaaS+PaaS (估算参考，统一标记为 2024_EST，禁止将天翼2025实测混入2024饼图!)
    {"segment": "public_iaas_paas_est", "segmentLabel": "公有云 IaaS+PaaS(估算)", "period": "2024_EST", "vendor": "阿里云", "sharePct": 25.8, "isCarrier": False, "tier": "ESTIMATED", "source": "加权估算参考", "note": "非IDC统一披露"},
    {"segment": "public_iaas_paas_est", "segmentLabel": "公有云 IaaS+PaaS(估算)", "period": "2024_EST", "vendor": "华为云", "sharePct": 12.7, "isCarrier": False, "tier": "ESTIMATED", "source": "加权估算参考", "note": ""},
    {"segment": "public_iaas_paas_est", "segmentLabel": "公有云 IaaS+PaaS(估算)", "period": "2024_EST", "vendor": "天翼云", "sharePct": 11.7, "isCarrier": True, "tier": "ESTIMATED", "source": "2024加权估算(另2025全年IDC公开天翼云实测11.3%)", "note": "已消除2024/2025混拼饼图Bug"},
    {"segment": "public_iaas_paas_est", "segmentLabel": "公有云 IaaS+PaaS(估算)", "period": "2024_EST", "vendor": "腾讯云", "sharePct": 9.0, "isCarrier": False, "tier": "ESTIMATED", "source": "加权估算参考", "note": ""},
    {"segment": "public_iaas_paas_est", "segmentLabel": "公有云 IaaS+PaaS(估算)", "period": "2024_EST", "vendor": "移动云", "sharePct": 7.9, "isCarrier": True, "tier": "ESTIMATED", "source": "加权估算参考", "note": ""},
    {"segment": "public_iaas_paas_est", "segmentLabel": "公有云 IaaS+PaaS(估算)", "period": "2024_EST", "vendor": "AWS", "sharePct": 2.5, "isCarrier": False, "tier": "ESTIMATED", "source": "加权估算参考", "note": ""},
    {"segment": "public_iaas_paas_est", "segmentLabel": "公有云 IaaS+PaaS(估算)", "period": "2024_EST", "vendor": "其他", "sharePct": 30.4, "isCarrier": False, "tier": "ESTIMATED", "source": "残差项(修正原100.2%至100.0%)", "note": "100%校验"},
]

# =====================================================================
# 8.5 外部云厂商财务对标 (阿里云 / 华为云 / 腾讯云)
# =====================================================================
EXTERNAL_CLOUD_PEERS: List[Dict[str, Any]] = [
    # 阿里云 (Cloud Intelligence Group, BABA / 9988.HK, 财年截至3月31日)
    {
        "vendor": "阿里云", "vendorKey": "ali", "ticker": "9988.HK / BABA", "color": "#FF7A00",
        "period": "FY2024", "fiscalNote": "财年截至2024-03-31",
        "revenueM": 106374, "revYoYPct": 2.8, "revenueScope": "云智能集团总收入",
        "profitMetricM": 6121, "profitLabel": "Adjusted EBITA", "marginPct": 5.8,
        "aiHighlight": "AI产品收入启动三位数增长", "capexNote": "集团级持续扩容AI底座",
        "tier": "DISCLOSED", "source": "阿里巴巴 FY2024 年报",
    },
    {
        "vendor": "阿里云", "vendorKey": "ali", "ticker": "9988.HK / BABA", "color": "#FF7A00",
        "period": "FY2025", "fiscalNote": "财年截至2025-03-31",
        "revenueM": 118028, "revYoYPct": 11.0, "revenueScope": "云智能集团总收入",
        "profitMetricM": 10556, "profitLabel": "Adjusted EBITA", "marginPct": 8.9,
        "aiHighlight": "AI相关收入连续7季三位数增长", "capexNote": "承诺三年AI+云投入超3,800亿元",
        "tier": "DISCLOSED", "source": "阿里巴巴 FY2025 年报",
    },
    {
        "vendor": "阿里云", "vendorKey": "ali", "ticker": "9988.HK / BABA", "color": "#FF7A00",
        "period": "FY2026", "fiscalNote": "财年截至2026-03-31",
        "revenueM": 158132, "revYoYPct": 34.0, "revenueScope": "云智能集团总收入",
        "profitMetricM": 14265, "profitLabel": "Adjusted EBITA", "marginPct": 9.0,
        "aiHighlight": "AI+公有云双轮驱动，收入加速至+34%", "capexNote": "预计超原定三年3,800亿目标",
        "tier": "DISCLOSED", "source": "阿里巴巴 FY2026 业绩公告",
    },
    # 华为云 (非上市，年报披露含跨分部总额 vs 纯对外收入)
    {
        "vendor": "华为云", "vendorKey": "hua", "ticker": "未上市", "color": "#C8102E",
        "period": "2024FY", "fiscalNote": "自然年2024",
        "revenueM": 68801, "externalRevenueM": 33325, "revYoYPct": 24.4,
        "revenueScope": "含跨分部总收入(纯对外重述口径333.25亿)",
        "profitMetricM": None, "profitLabel": "未披露", "marginPct": None,
        "aiHighlight": "昇腾AI云服务6倍增长，海外公有云+50%", "capexNote": "未单列云CapEx",
        "tier": "DISCLOSED", "source": "华为2024/2025年报(对外口径按2025可比基数)",
    },
    {
        "vendor": "华为云", "vendorKey": "hua", "ticker": "未上市", "color": "#C8102E",
        "period": "2025FY", "fiscalNote": "自然年2025",
        "revenueM": 72075, "externalRevenueM": 32161, "revYoYPct": 4.8,
        "revenueScope": "含跨分部总收入(纯对外321.61亿,-3.5% YoY)",
        "profitMetricM": None, "profitLabel": "未披露", "marginPct": None,
        "aiHighlight": "跨分部交易占比达55.4%，提示运营商云同样存在内部交易检视必要性", "capexNote": "未单列云CapEx",
        "tier": "DISCLOSED", "source": "华为2025年报",
    },
    # 腾讯云 (0700.HK 金融科技及企业服务分部，未单列纯云收入绝对额)
    {
        "vendor": "腾讯云/FBS", "vendorKey": "tencent", "ticker": "0700.HK", "color": "#2CA0FF",
        "period": "2024FY", "fiscalNote": "自然年2024",
        "revenueM": 212000, "revYoYPct": 4.0,
        "revenueScope": "FBS分部总收入(含金融科技+企业服务/云，未单列纯云)",
        "profitMetricM": None, "profitLabel": "分部毛利改善", "marginPct": None,
        "aiHighlight": "压缩低毛利集成，聚焦高毛利自研PaaS/SaaS", "capexNote": "AI GPU持续加码",
        "tier": "DISCLOSED", "source": "腾讯控股(0700.HK) 2024年报",
    },
    {
        "vendor": "腾讯云/FBS", "vendorKey": "tencent", "ticker": "0700.HK", "color": "#2CA0FF",
        "period": "2025FY", "fiscalNote": "自然年2025",
        "revenueM": 229400, "revYoYPct": 8.0,
        "revenueScope": "FBS分部总收入(其中企业服务/云全年近+20%，Q4 +22%)",
        "profitMetricM": None, "profitLabel": "首次全年规模化盈利", "marginPct": None,
        "aiHighlight": "腾讯云2025首次实现全年规模化盈利，AI Infra/Token需求拉动", "capexNote": "未单列纯云CapEx",
        "tier": "DISCLOSED", "source": "腾讯控股(0700.HK) 2025年报",
    },
]

# =====================================================================
# 8.6 国内纯批发/超大规模 AIDC 标杆 (按审查意见移除跨界软件噪音标的东方国信)
# =====================================================================
AIDC_PEERS: List[Dict[str, Any]] = [
    {
        "vendor": "万国数据", "vendorKey": "gds", "ticker": "9698.HK / GDS", "color": "#6366f1",
        "model": "第三方批发IDC龙头", "period": "2025FY",
        "revenueM": 11432, "revYoYPct": 10.8,
        "adjEbitdaM": 5404, "ebitdaMarginPct": 47.3,
        "daM": 3292, "capexM": 4611, "arM": 2467, "arScope": "NET",
        "netProfitM": 959, "recurringNote": "2025FY扭亏为盈(净利9.59亿)",
        "utilizationLabel": "75.5% (面积计; 26Q2升至79.2%)",
        "capacityLabel": "运营68.5万㎡(26Q2)",
        "h1_2026Note": "26Q2单季营收30.88亿(+6.5%)，Adj. EBITDA 14.06亿(45.5%)，上架率79.2%",
        "scopeNote": "合并口径(含部分海外协同)；D&A与CapEx按2025年报/20-F口径",
        "tier": "DISCLOSED", "source": "万国数据(9698.HK) 2025年报/20-F及26Q2业绩",
    },
    {
        "vendor": "世纪互联", "vendorKey": "vnet", "ticker": "VNET", "color": "#0ea5e9",
        "model": "东数西算基地型AIDC", "period": "2025FY",
        "revenueM": 9950, "revYoYPct": 20.5,
        "adjEbitdaM": 2980, "ebitdaMarginPct": 29.9,
        "daM": 2130, "capexM": 8240, "arM": 2220, "arScope": "NET",
        "netProfitM": None, "recurringNote": "重投入扩张期，EBITDA同比+22.6%",
        "utilizationLabel": "批发签约95.3% / 零售64.0%",
        "capacityLabel": "批发889MW + 零售4.99万架",
        "h1_2026Note": "重点重投乌兰察布等西部枢纽，与三大运营商直面竞争",
        "scopeNote": "20-F合并口径；CapEx大部分投向批发型AIDC",
        "tier": "DISCLOSED", "source": "世纪互联(VNET) 2025年报/20-F",
    },
    {
        "vendor": "润泽科技", "vendorKey": "range", "ticker": "300442.SZ", "color": "#10b981",
        "model": "高功率液冷AIDC标杆", "period": "2025FY",
        "revenueM": 5674, "revYoYPct": 30.0,
        "adjEbitdaM": None, "ebitdaMarginPct": None,
        "daM": 1323, "capexM": 12150, "arM": 1731, "arScope": "NET",
        "netProfitM": 5050, "recurringNote": "扣非净利18.99亿(+5.1%，扣非率33.5%)；归母50.5亿含REITs处置收益",
        "utilizationLabel": "成熟>90% / 新交付>80%",
        "capacityLabel": "AIDC占比44.2%(26H1达53.3%)",
        "h1_2026Note": "26H1营收37.46亿(+50.1%)，AIDC 19.95亿(+126.2%)正式过半，扣非净利12.06亿(+37.3%)，AR 19.22亿",
        "scopeNote": "A股年报口径；D&A 13.23亿为IDC/AIDC业务合计折旧摊销",
        "tier": "DISCLOSED", "source": "润泽科技(300442.SZ) 2025年报及2026中报",
    },
]

# =====================================================================
# 8.7 方法论升级新增：H1去季节性AR/租赁对比 + 2026H1需求侧实证 + 折旧变更与税改台账
# =====================================================================
H1_WORKING_CAPITAL: List[Dict[str, Any]] = [
    {
        "carrier": "telecom", "ticker": "0728.HK",
        "ar25H1": 45557, "ar26H1": 71794,
        "contract25H1": 4028, "contract26H1": 4433,
        "rev25H1": 271469, "rev26H1": 259010,
        "lease25H1": 6955, "lease26H1": 3915,
        "tier": "DISCLOSED", "source": "0728.HK 2025/2026中报",
    },
    {
        "carrier": "mobile", "ticker": "0941.HK",
        "ar25H1": 84300, "ar26H1": 122239,
        "contract25H1": None, "contract26H1": None,
        "rev25H1": 543769, "rev26H1": 538000,
        "lease25H1": 18034, "lease26H1": None,
        "tier": "DISCLOSED", "source": "0941.HK 2025/2026中报(注:26H1租赁单列待补)",
    },
    {
        "carrier": "unicom", "ticker": "0762.HK",
        "ar25H1": 72636, "ar26H1": 80415,
        "contract25H1": None, "contract26H1": 1340,
        "rev25H1": 200202, "rev26H1": 201364,
        "lease25H1": 6533, "lease26H1": 6163,
        "tier": "DISCLOSED", "source": "0762.HK 2025/2026中报(含非流动+流动合同资产)",
    },
]

CLOUD_H1_SIGNALS: List[Dict[str, str]] = [
    {"carrier": "telecom", "metric": "天翼云 618亿 (+7.8%) · 智能收入 311亿 (+7.1%)", "aiDetail": "智算收入 +95.0%、AIDC +9.3%；息壤纳管 118 EFLOPS", "vatNote": "剔除增值税率6%→9%影响后主营基本稳定，净利保持正增"},
    {"carrier": "mobile", "metric": "算力服务 529亿 (+14.0%) · 智能服务 493亿 (+0.9%)", "aiDetail": "智算服务 53亿 (+130.1%)、AIDC +486.1%、IDC 190亿；合计占主营 22.6%", "vatNote": "剔除税改及一次性因素后，26H1营收与归母净利同口径正增"},
    {"carrier": "unicom", "metric": "算力收入 419亿 (+13.0%) · 智算中心 +11%", "aiDetail": "标准机架 >115万架、利用率 >74%；星罗累计词元调用 1.9万亿", "vatNote": "未披露纯税改剥离口径；叠加人工+19.3%致26H1归母净利-34.6%，全年降幅预期收窄"},
]

DEPRECIATION_POLICY_LOG: List[Dict[str, str]] = [
    {"date": "2024FY", "carrier": "mobile", "change": "部分5G无线及传输设备折旧年限由 7 年延长至 10 年", "impact": "2024全年减少折旧摊销约 190.7 亿元"},
    {"date": "2026-11", "carrier": "mobile", "change": "部分动力配套设备及房屋建筑物折旧年限适当延长", "impact": "预计减少 2026 全年折旧约 12 亿元"},
    {"date": "行业基准", "carrier": "telecom", "change": "资产分层特征：GPU/智算服务器通常 3–5 年 vs 通信网 7–10 年 vs 机房土建/液冷 10–20 年", "impact": "智算CapEx占比升至26%–48%，折旧加权年限正在缩短"},
]

# =====================================================================
# 9. 主观/示意旧数据物理隔离区 (Quarantine) —— 禁止与财报数据等权混用
# =====================================================================
QUARANTINED_LEGACY: List[Dict[str, Any]] = [
    {"item": "云网融合五维雷达评分", "reason": "主观打分，且电信在确定性网络/异构纳管证据栏为空却打88/90分", "status": "QUARANTINED", "action": "P2 仅作为定性附录或替换为实测指标"},
    {"item": "垂直行业渗透率热力图(6行×3列)", "reason": "无IDC交叉实测数据，原表为示意值", "status": "QUARANTINED", "action": "替换为IDC已披露行业云规模(医疗云132.2亿/金融云380.1亿)"},
    {"item": "IaaS/PaaS/SaaS 收入结构占比", "reason": "原Excel移动云68+24+20=112%，且三家年报均未按三层披露收入", "status": "QUARANTINED", "action": "若需展示，仅标注为行业示意区间"},
    {"item": "核心AI研发团队人数 / 生态资本投资 / 战投事件数", "reason": "年报未单列，原值为示意估算", "status": "QUARANTINED", "action": "需补充企查查/发布会精确溯源后方可解禁"},
    {"item": "省公司云 vs 传统通信 KPI 权重(45/55等)", "reason": "无公开制度口径与统计时点", "status": "QUARANTINED", "action": "移至定性治理附录，标明无实证"},
]

# =====================================================================
# 10. 组织与战略实证时间线 + 口径修复对账日志
# =====================================================================
TIMELINE: List[Dict[str, Any]] = [
    {"year": 2019, "carrier": "mobile", "event": "移动云品牌升级起步(苏州云能力中心)", "tier": "DISCLOSED"},
    {"year": 2021, "carrier": "telecom", "event": "天翼云科技有限公司独立法人化", "tier": "DISCLOSED"},
    {"year": 2021, "carrier": "unicom", "event": "联通数字科技有限公司(联通数科)成立", "tier": "DISCLOSED"},
    {"year": 2024, "carrier": "mobile", "event": "移动云收入迈过千亿门槛(1,004亿)", "tier": "DISCLOSED"},
    {"year": 2025, "carrier": "unicom", "event": "联通数科焕新，新任董事长到任深化改革(4月)", "tier": "DISCLOSED"},
    {"year": 2025, "carrier": "telecom", "event": "战略升级为“云改数转智惠”(6月)", "tier": "DISCLOSED"},
    {"year": 2025, "carrier": "mobile", "event": "总部架构调整，新设数智化部(8月)", "tier": "DISCLOSED"},
    {"year": 2026, "carrier": "unicom", "event": "0762.HK 暂停 2026 中期股息派发(8月)", "tier": "DISCLOSED"},
]

RECONCILIATION_LOG: List[Dict[str, str]] = [
    {"id": "FIX-01", "severity": "CRITICAL", "target": "07_2026H1中报 · 联通资产负债表", "before": "总资产669,620 / 负债300,290 / 权益375,797 (差额-6,467M)", "after": "总资产676,089 / 负债300,292 / 权益375,797 (差额0)", "evidence": "0762.HK 2026中报"},
    {"id": "FIX-02", "severity": "CRITICAL", "target": "2026_9M · 联通归母净利润", "before": "HTML误用A股(600050) 58.03亿，与H1港股94.68亿冲突(隐含Q3=-36.65亿)", "after": "统一采用港股(0762.HK) 132.80亿(隐含Q3=38.12亿≈披露38.1亿)", "evidence": "0762.HK 2026首三季公告"},
    {"id": "FIX-03", "severity": "CRITICAL", "target": "04_收入结构_D4 · 移动云加总", "before": "68% + 24% + 20% = 112%", "after": "隔离至Quarantine区，禁止无披露示意值污染主表", "evidence": "数学校验"},
    {"id": "FIX-04", "severity": "CRITICAL", "target": "02_市场份额_D2 · 份额加总", "before": "IaaS+PaaS=100.2%，政务云(整体)=99.0%", "after": "IaaS+PaaS修正残差至100.0%，并统一单一时点；政务公有云=100.0%", "evidence": "IDC报告与残差校验"},
    {"id": "FIX-05", "severity": "MAJOR", "target": "2026H1 · 电信营收与OCF口径", "before": "营收2,605亿(A股/CAS口径) / OCF 603.75亿", "after": "港股IFRS营收2,590.1亿(隐含Q3=1,210.89亿精确吻合) / OCF 613.75亿", "evidence": "0728.HK 2026中报"},
    {"id": "FIX-06", "severity": "MAJOR", "target": "2026H1 · 移动CapEx", "before": "Excel 07表用投资现金流出净额代理645.9亿 vs HTML 610亿", "after": "统一为法定披露CapEx 610.0亿(OCF 1,148.54-610=538.54≈FCF 539亿)", "evidence": "0941.HK 2026中报"},
    {"id": "FIX-07", "severity": "MAJOR", "target": "专属云2024H2与政务公有云2024文案", "before": "文案写“运营商包揽前三”/“移动政务公有云未单列”", "after": "专属云修正为第1天翼/第2移动/第3京东/第4浪潮/第5联通；政务公有云移动12.8%第3", "evidence": "IDC 2024报告"},
    {"id": "FIX-08", "severity": "MAJOR", "target": "公有云IaaS 2025备注 & IaaS+PaaS混拼", "before": "天翼12.1%误标“运营商中第三”；2024饼图混入天翼2025实测11.3%", "after": "天翼修正为全行业第2/运营商第1；IaaS+PaaS恢复纯2024估算并在备注注明2025实测11.3%", "evidence": "IDC 2025H2报告"},
    {"id": "FIX-09", "severity": "MAJOR", "target": "智算规模2025H1移动拆分 & 电信2026H1算力CapEx", "before": "移动61.3全计自有；电信155/324=47.8%与文案47.5%不符", "after": "移动拆自有33.3+合作28.0；电信按47.5%测算值为153.9亿", "evidence": "公司中报披露与口径还原"},
    {"id": "FIX-10", "severity": "MINOR", "target": "历史gen_xls.py失步 & 联通2026P算力下限", "before": "gen_xls.py缺07表；联通>175亿直接按精确值计入808亿", "after": "新建openpyxl自动化管道+强断言校验；联通标注LOWER_BOUND(合计≥808亿)", "evidence": "工程治理"},
]

DATA_DICTIONARY: List[Dict[str, str]] = [
    {"module": "M1 财务主表", "key": "operatingRevenue", "label": "营业收入/经营收入", "unit": "百万元", "definition": "HKFRS/IFRS 合并经营总收入", "source": "港股年报/中报"},
    {"module": "M1 财务主表", "key": "serviceRevenue", "label": "主营/服务收入", "unit": "百万元", "definition": "剔除终端销售等其他业务后的通信及数字化服务收入", "source": "港股年报/中报"},
    {"module": "M1 财务主表", "key": "depreciationAmort", "label": "折旧及摊销(D&A)", "unit": "百万元", "definition": "注意移动2026H1仅披露PP&E固定资产折旧，已单列daScopeNote", "source": "港股财报附注"},
    {"module": "M1 财务主表", "key": "arNet", "label": "应收账款净额", "unit": "百万元", "definition": "扣除预期信用损失准备后的应收账款期末净值", "source": "港股资产负债表"},
    {"module": "M1 财务主表", "key": "fcfReported", "label": "自由现金流(披露)", "unit": "百万元", "definition": "移动/联通=OCF-CapEx；电信2024为EBITDA-CapEx-所得税-ROU折旧，已在Excel同时提供统一OCF-CapEx公式列", "source": "港股财报"},
    {"module": "M2 云与算力", "key": "cloudOrComputeRev", "label": "云/算力业务收入", "unit": "百万元", "definition": "电信=天翼云；联通=联通云；移动2024=移动云(旧)，2025=算力服务(新,含IDC)", "source": "港股年报/中报"},
    {"module": "M2 云与算力", "key": "aiCompute", "label": "智算规模", "unit": "EFLOPS(FP16)", "definition": "严格区分自有(selfOwned)与接入/合作(partnerOrAccess)", "source": "业绩会/年报"},
    {"module": "M2 云与算力", "key": "aiCapex", "label": "算力资本开支", "unit": "亿元", "definition": "区分EXACT/APPROX/LOWER_BOUND/MISSING", "source": "业绩指引/中报"},
    {"module": "M3 市场份额", "key": "sharePct", "label": "IDC细分份额", "unit": "%", "definition": "同一segment+period内合计必须=100.0%", "source": "IDC跟踪报告"},
    {"module": "M4 回报估值", "key": "dpsValue", "label": "每股股息(DPS)", "unit": "RMB或HKD", "definition": "移动以港元宣派，电信/联通以人民币宣派；前端须显式标注币种", "source": "港股公告"},
]

# =====================================================================
# 11. 自动化勾稽校验引擎 (Validation Engine)
# =====================================================================
def run_validations() -> Dict[str, Any]:
    checks = []

    def add_check(name: str, passed: bool, detail: str, severity: str = "ERROR"):
        checks.append({"name": name, "status": "PASS" if passed else "FAIL", "severity": severity, "detail": detail})

    # 1) 资产负债表勾稽 (A = L + E)
    for row in FINANCIALS_HK:
        diff = row["totalAssets"] - (row["totalLiabilities"] + row["totalEquity"])
        add_check(
            f"BS勾稽_{row['ticker']}_{row['period']}",
            abs(diff) <= 1,
            f"A={row['totalAssets']}, L+E={row['totalLiabilities']+row['totalEquity']}, diff={diff}M",
        )
        # 权益构成勾稽
        if row["equityAttr"] is not None and row["nci"] is not None:
            ediff = row["totalEquity"] - (row["equityAttr"] + row["nci"])
            add_check(
                f"权益拆分_{row['ticker']}_{row['period']}",
                abs(ediff) <= 1,
                f"Total={row['totalEquity']}, Attr+NCI={row['equityAttr']+row['nci']}, diff={ediff}M",
            )

    # 2) 港股 2026_9M vs 2026H1 逻辑一致性 (隐含 Q3 > 0 且接近公告 Q3)
    h1_map = {r["carrier"]: r for r in FINANCIALS_HK if r["period"] == "2026H1"}
    for r9 in HKEX_2026_9M:
        h1 = h1_map[r9["carrier"]]
        imp_q3_rev = r9["operatingRevenue"] - h1["operatingRevenue"]
        imp_q3_prof = r9["profitAttributable"] - h1["profitAttributable"]
        rev_gap = abs(imp_q3_rev - r9["q3RevReported"])
        prof_gap = abs(imp_q3_prof - r9["q3ProfitReported"])
        add_check(
            f"9M-H1营收对账_{r9['ticker']}",
            rev_gap <= 50,
            f"隐含Q3={imp_q3_rev}M vs 公告Q3={r9['q3RevReported']}M (差{rev_gap}M)",
        )
        add_check(
            f"9M-H1归母净利对账_{r9['ticker']}",
            imp_q3_prof > 0 and prof_gap <= 50,
            f"隐含Q3={imp_q3_prof}M vs 公告Q3={r9['q3ProfitReported']}M (差{prof_gap}M)",
        )

    # 3) 移动应收账款账龄合计 = 应收账款净额
    mob_ar = {r["period"]: r["arNet"] for r in FINANCIALS_HK if r["carrier"] == "mobile"}
    for a in MOBILE_AR_AGING:
        s = a["d0_30"] + a["d31_60"] + a["d61_90"] + a["d91_365"] + a["over_365"]
        target = mob_ar[a["period"]]
        add_check(
            f"移动AR账龄勾稽_{a['period']}",
            abs(s - target) <= 2,
            f"账龄合计={s}M vs 财报AR净额={target}M (差{s-target}M)",
        )

    # 4) 市场份额按 (segment, period) 加总 = 100.0%
    groups: Dict[tuple, float] = {}
    for m in MARKET_SHARE:
        k = (m["segment"], m["period"])
        groups[k] = groups.get(k, 0.0) + m["sharePct"]
    for (seg, per), total in groups.items():
        add_check(
            f"份额加总_{seg}_{per}",
            abs(total - 100.0) <= 0.1,
            f"合计={total:.1f}%",
        )

    # 5) 智算规模拆分检查
    for ai in AI_COMPUTE:
        if ai["splitDisclosed"] and ai["partnerOrAccess"] is not None:
            s = ai["selfOwned"] + ai["partnerOrAccess"]
            add_check(
                f"智算拆分_{ai['carrier']}_{ai['period']}",
                abs(s - ai["total"]) <= 0.1,
                f"自有{ai['selfOwned']}+合作{ai['partnerOrAccess']}={s:.1f} vs 总{ai['total']}",
            )

    # 6) 统一FCF校验提示 (OCF - CapEx vs 披露 FCF)
    for row in FINANCIALS_HK:
        calc_fcf = row["operatingCashFlow"] - row["capex"]
        diff = abs(calc_fcf - row["fcfReported"])
        add_check(
            f"FCF定义一致性_{row['ticker']}_{row['period']}",
            diff <= 200 or (row["carrier"] == "telecom" and row["period"] == "2024FY"),
            f"OCF-CapEx={calc_fcf}M vs 披露FCF={row['fcfReported']}M (差{calc_fcf-row['fcfReported']}M)"
            + (" [电信2024口径定义不同]" if row["carrier"] == "telecom" and row["period"] == "2024FY" else ""),
            severity="WARN",
        )

    # 7) 外部云对标 EBITA 利润率一致性校验
    for p in EXTERNAL_CLOUD_PEERS:
        if p.get("profitMetricM") is not None and p.get("marginPct") is not None:
            calc_m = round(p["profitMetricM"] / p["revenueM"] * 100, 1)
            add_check(
                f"外部对标利润率_{p['vendorKey']}_{p['period']}",
                abs(calc_m - p["marginPct"]) <= 0.2,
                f"计算Margin={calc_m}% vs 录入={p['marginPct']}%",
            )
        if p.get("externalRevenueM") is not None:
            add_check(
                f"华为云内外口径_{p['period']}",
                p["externalRevenueM"] <= p["revenueM"],
                f"对外{p['externalRevenueM']}M <= 含跨分部总额{p['revenueM']}M (内部占比{(1-p['externalRevenueM']/p['revenueM'])*100:.1f}%)",
            )

    # 8) 应收账款 Gross - Allowance = Net 勾稽校验
    for row in list(FINANCIALS_HK) + list(HISTORY_2023):
        if row.get("arGross") is not None and row.get("arAllowance") is not None:
            diff_ar = row["arGross"] - row["arAllowance"] - row["arNet"]
            add_check(
                f"AR坏账勾稽_{row['ticker']}_{row['period']}",
                abs(diff_ar) <= 1,
                f"Gross={row['arGross']} - Allow={row['arAllowance']} vs Net={row['arNet']} (diff={diff_ar}M)",
            )

    # 9) 2025H1 -> 2026H1 营业利润瀑布桥勾稽 (总成本 = 各明细之和, Δ营业利润精确闭合)
    for b in H1_OP_BRIDGE:
        sum25 = sum(it["v25"] for it in b["items"])
        sum26 = sum(it["v26"] for it in b["items"])
        add_check(
            f"OpEx明细加总_{b['ticker']}_25H1",
            sum25 == b["opEx25H1"],
            f"明细合计={sum25}M vs 财报总成本={b['opEx25H1']}M",
        )
        add_check(
            f"OpEx明细加总_{b['ticker']}_26H1",
            sum26 == b["opEx26H1"],
            f"明细合计={sum26}M vs 财报总成本={b['opEx26H1']}M",
        )
        op_diff = (b["rev26H1"] - b["opEx26H1"]) - (b["rev25H1"] - b["opEx25H1"])
        bridge_sum = (b["rev26H1"] - b["rev25H1"]) + sum(it["v25"] - it["v26"] for it in b["items"])
        add_check(
            f"利润桥闭合_{b['ticker']}",
            op_diff == bridge_sum,
            f"Δ营业利润={op_diff}M vs 桥项之和={bridge_sum}M",
        )

    # 10) 国内 AIDC 对标 EBITDA Margin 与 CapEx 合理性校验
    for a in AIDC_PEERS:
        if a["adjEbitdaM"] is not None and a["ebitdaMarginPct"] is not None:
            cm = round(a["adjEbitdaM"] / a["revenueM"] * 100, 1)
            add_check(
                f"AIDC_EBITDA率_{a['vendorKey']}",
                abs(cm - a["ebitdaMarginPct"]) <= 0.2,
                f"计算={cm}% vs 录入={a['ebitdaMarginPct']}%",
            )
        add_check(
            f"AIDC字段完整_{a['vendorKey']}",
            a["revenueM"] > 0 and a["capexM"] >= 0 and a["arM"] > 0,
            f"Rev={a['revenueM']}M, D&A={a['daM']}M ({a['daM']/a['revenueM']*100:.1f}%), CapEx={a['capexM']}M ({a['capexM']/a['revenueM']*100:.1f}%)",
        )

    # 11) H1 去季节性 AR / 租赁校验 + 真实 FCF <= 表观 FCF
    for hw in H1_WORKING_CAPITAL:
        add_check(
            f"H1同比AR完整_{hw['ticker']}",
            hw["ar25H1"] > 0 and hw["ar26H1"] > 0,
            f"25H1={hw['ar25H1']}M → 26H1={hw['ar26H1']}M ({(hw['ar26H1']/hw['ar25H1']-1)*100:+.1f}%)",
        )
    for row in FINANCIALS_HK:
        if row.get("leasePayment") is not None:
            add_check(
                f"IFRS16租赁非负_{row['ticker']}_{row['period']}",
                row["leasePayment"] >= 0,
                f"租赁偿付={row['leasePayment']}M, 真实FCF={row['operatingCashFlow']-row['capex']-row['leasePayment']}M",
            )

    passed = sum(1 for c in checks if c["status"] == "PASS")
    failed = sum(1 for c in checks if c["status"] == "FAIL")
    return {"total": len(checks), "passed": passed, "failed": failed, "checks": checks}


# =====================================================================
# 12. Excel 主数据工作簿构建器 (openpyxl, 带真实公式与专业样式)
# =====================================================================
HEADER_FILL = PatternFill("solid", fgColor="1E3A5F")
HEADER_FONT = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
SUB_FILL = PatternFill("solid", fgColor="EEF4FC")
PASS_FILL = PatternFill("solid", fgColor="E6F4EA")
PASS_FONT = Font(name="Calibri", size=10, bold=True, color="137333")
WARN_FILL = PatternFill("solid", fgColor="FEF7E0")
WARN_FONT = Font(name="Calibri", size=10, bold=True, color="B06000")
FAIL_FILL = PatternFill("solid", fgColor="FCE8E6")
FAIL_FONT = Font(name="Calibri", size=10, bold=True, color="C5221F")
BODY_FONT = Font(name="Calibri", size=10, color="1E293B")
THIN_BORDER = Border(
    bottom=Side(style="thin", color="E2E8F0"),
    right=Side(style="thin", color="F1F5F9"),
)

def style_sheet(ws, widths: List[int], freeze: str = "A2"):
    ws.views.sheetView[0].showGridLines = True
    ws.freeze_panes = freeze
    for idx, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(idx)].width = w
    for cell in ws[1]:
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    ws.row_dimensions[1].height = 28
    for row in ws.iter_rows(min_row=2):
        for cell in row:
            if cell.font == Font() or cell.font.name != "Calibri":
                cell.font = BODY_FONT
            cell.border = THIN_BORDER
            cell.alignment = Alignment(vertical="center", wrap_text=True)

def build_excel(val_report: Dict[str, Any]):
    wb = openpyxl.Workbook()
    # --- 00_总览与校验灯 ---
    ws = wb.active
    ws.title = "00_总览与校验"
    ws.append(["板块", "项目", "值 / 结论", "说明"])
    ws.append(["口径", "唯一财务主口径", "香港上市公司合并报表 (HKFRS/IFRS)", "0728.HK / 0941.HK / 0762.HK；严禁混用A股600050"])
    ws.append(["口径", "货币与主表单位", "人民币百万元 (RMB Million)", "前端展示层按需 ÷100 转亿元"])
    ws.append(["版本", "生成时间 / 版本", f"{META['generatedAt']} / {META['version']}", "由 scripts/build_data_pipeline.py 自动生成"])
    ws.append(["校验", "自动化勾稽通过率", f"{val_report['passed']} / {val_report['total']}", f"失败项: {val_report['failed']}"])
    ws.append(["", "", "", ""])
    ws.append(["校验项", "状态", "级别", "明细"])
    for c in val_report["checks"]:
        ws.append([c["name"], c["status"], c["severity"], c["detail"]])
        r = ws.max_row
        st_cell = ws.cell(row=r, column=2)
        if c["status"] == "PASS":
            st_cell.fill, st_cell.font = PASS_FILL, PASS_FONT
        else:
            st_cell.fill, st_cell.font = FAIL_FILL, FAIL_FONT
    style_sheet(ws, [34, 16, 36, 56])

    # --- 01_港股三表核心_HKEX (含真实 Excel 公式!) ---
    ws = wb.create_sheet("01_港股三表核心_HKEX")
    headers = [
        "运营商", "代码", "期间", "营业收入(M)", "主营/服务收入(M)", "归母净利(M)",
        "EBITDA(M)", "EBITDA率(%)", "D&A折旧摊销(M)", "D&A占收比(%)",
        "CapEx(M)", "CapEx占收比(%)", "OCF经营现金流(M)", "统一FCF=OCF-CapEx(M)", "披露FCF(M)",
        "应收账款净额(M)", "AR占营收(%)", "总资产(M)", "总负债(M)", "总权益(M)",
        "BS校验差额(M)", "资产负债率(%)", "DPS股息", "币种", "派息率(%)",
        "云/算力收入(M)", "云占主营比(%)", "云口径说明", "D&A口径说明", "数据来源",
    ]
    ws.append(headers)
    for idx, row in enumerate(FINANCIALS_HK, start=2):
        ws.append([
            row["carrier"], row["ticker"], row["period"],
            row["operatingRevenue"], row["serviceRevenue"], row["profitAttributable"],
            row["ebitda"], f"=IF(E{idx}>0,ROUND(G{idx}/E{idx}*100,2),\"\")",
            row["depreciationAmort"], f"=IF(D{idx}>0,ROUND(I{idx}/D{idx}*100,2),\"\")",
            row["capex"], f"=IF(D{idx}>0,ROUND(K{idx}/D{idx}*100,2),\"\")",
            row["operatingCashFlow"], f"=M{idx}-K{idx}", row["fcfReported"],
            row["arNet"], f"=IF(D{idx}>0,ROUND(P{idx}/D{idx}*100,2),\"\")",
            row["totalAssets"], row["totalLiabilities"], row["totalEquity"],
            f"=R{idx}-(S{idx}+T{idx})", f"=IF(R{idx}>0,ROUND(S{idx}/R{idx}*100,2),\"\")",
            row["dpsValue"], row["dpsCurrency"], row["payoutRatioPct"],
            row["cloudOrComputeRev"], f"=IF(AND(ISNUMBER(Z{idx}),E{idx}>0),ROUND(Z{idx}/E{idx}*100,2),\"\")",
            row["cloudRevLabel"], row["daScopeNote"], row["source"],
        ])
        for col in [4, 5, 6, 7, 9, 11, 13, 14, 15, 16, 18, 19, 20, 21, 26]:
            ws.cell(row=idx, column=col).number_format = "#,##0"
        ws.cell(row=idx, column=23).number_format = "0.0000"
        # 高亮校验差额列
        chk = ws.cell(row=idx, column=21)
        chk.fill, chk.font = PASS_FILL, PASS_FONT
    style_sheet(ws, [10, 10, 9, 13, 15, 12, 12, 12, 14, 12, 12, 12, 15, 17, 12, 14, 11, 13, 13, 13, 12, 12, 9, 7, 9, 14, 12, 34, 34, 34], freeze="D2")

    # --- 02_2026前三季公告_HKEX ---
    ws = wb.create_sheet("02_2026前三季_HKEX")
    ws.append(["运营商", "代码", "1-9M营收(M)", "同比(%)", "1-9M归母净利(M)", "同比(%)", "EBITDA(M)", "OCF(M)", "公告Q3营收(M)", "公告Q3净利(M)", "云/算力披露", "数据来源"])
    for row in HKEX_2026_9M:
        ws.append([
            row["carrier"], row["ticker"], row["operatingRevenue"], row["revYoYPct"],
            row["profitAttributable"], row["profitYoYPct"], row["ebitda"], row["operatingCashFlow"],
            row["q3RevReported"], row["q3ProfitReported"], row["aiCloudNote"], row["source"],
        ])
    style_sheet(ws, [10, 10, 14, 9, 15, 9, 12, 13, 14, 14, 36, 40])

    # --- 03_移动AR账龄 ---
    ws = wb.create_sheet("03_移动AR账龄_0941")
    ws.append(["期间", "30天内(M)", "31-60天(M)", "61-90天(M)", "91天-1年(M)", "1年以上(M)", "公式合计(M)", "1年以上占比(%)", "数据来源"])
    for idx, r in enumerate(MOBILE_AR_AGING, start=2):
        ws.append([
            r["period"], r["d0_30"], r["d31_60"], r["d61_90"], r["d91_365"], r["over_365"],
            f"=SUM(B{idx}:F{idx})", f"=ROUND(F{idx}/G{idx}*100,2)", r["source"],
        ])
        for col in range(2, 8):
            ws.cell(row=idx, column=col).number_format = "#,##0"
    style_sheet(ws, [10, 13, 13, 13, 13, 13, 14, 14, 28])

    # --- 04_云收入长序列 ---
    ws = wb.create_sheet("04_云收入长序列")
    ws.append(["年份", "天翼云(亿)", "天翼YoY(%)", "移动(亿)", "移动YoY(%)", "移动口径", "联通云(亿)", "联通YoY(%)", "联通层级", "备注"])
    for idx, r in enumerate(CLOUD_TRAJECTORY, start=2):
        prev = idx - 1
        ws.append([
            r["year"], r["telecom"],
            "" if idx == 2 else f"=ROUND((B{idx}-B{prev})/B{prev}*100,1)",
            r["mobile"],
            "" if idx == 2 or r["year"] == 2025 else f"=ROUND((D{idx}-D{prev})/D{prev}*100,1)",
            r["mobileScope"], r["unicom"],
            "" if idx == 2 else f"=ROUND((G{idx}-G{prev})/G{prev}*100,1)",
            r["unicomTier"], r["note"],
        ])
    style_sheet(ws, [8, 12, 11, 11, 11, 28, 12, 11, 12, 42])

    # --- 05_智算规模 ---
    ws = wb.create_sheet("05_智算规模")
    ws.append(["运营商", "时点", "自有(EFLOPS)", "合作/接入(EFLOPS)", "总计(EFLOPS)", "拆分已披露", "层级", "备注"])
    for r in AI_COMPUTE:
        ws.append([r["carrier"], r["period"], r["selfOwned"], r["partnerOrAccess"], r["total"], "是" if r["splitDisclosed"] else "否", r["tier"], r["note"]])
    style_sheet(ws, [10, 10, 14, 16, 14, 12, 12, 48])

    # --- 06_CapEx算力投资 ---
    ws = wb.create_sheet("06_CapEx算力投资")
    ws.append(["运营商", "期间", "类型", "总CapEx(亿)", "算力投资(亿)", "边界属性", "算力占比(%)", "层级", "备注"])
    for idx, r in enumerate(CAPEX_DATA, start=2):
        ws.append([
            r["carrier"], r["period"], r["periodType"], r["totalCapex"], r["aiCapex"], r["aiBoundType"],
            f"=IF(ISNUMBER(E{idx}),ROUND(E{idx}/D{idx}*100,1),\"\")", r["tier"], r["note"],
        ])
    style_sheet(ws, [10, 10, 9, 13, 13, 14, 12, 12, 48])

    # --- 07_IDC市场份额 ---
    ws = wb.create_sheet("07_IDC市场份额")
    ws.append(["赛道key", "赛道名", "时点", "厂商", "份额(%)", "运营商系", "数据层级", "来源", "备注"])
    for r in MARKET_SHARE:
        ws.append([r["segment"], r["segmentLabel"], r["period"], r["vendor"], r["sharePct"], "是" if r["isCarrier"] else "否", r["tier"], r["source"], r["note"]])
    style_sheet(ws, [18, 22, 10, 12, 10, 10, 14, 38, 36])

    # --- 08_隔离区_示意数据 ---
    ws = wb.create_sheet("08_隔离区_非实测示意")
    ws.append(["原图表/指标", "隔离原因", "状态", "后续处理建议"])
    for q in QUARANTINED_LEGACY:
        ws.append([q["item"], q["reason"], q["status"], q["action"]])
    style_sheet(ws, [30, 50, 16, 46])

    # --- 09_P0修复对账日志 ---
    ws = wb.create_sheet("09_P0修复对账日志")
    ws.append(["编号", "严重度", "涉及对象", "修复前问题", "修复后标准", "核验证据"])
    for log in RECONCILIATION_LOG:
        ws.append([log["id"], log["severity"], log["target"], log["before"], log["after"], log["evidence"]])
    style_sheet(ws, [10, 12, 30, 44, 46, 26])

    # --- 10_口径字典 ---
    ws = wb.create_sheet("10_口径字典")
    ws.append(["模块", "字段key", "中文名称", "单位", "定义与口径说明", "来源"])
    for d in DATA_DICTIONARY:
        ws.append([d["module"], d["key"], d["label"], d["unit"], d["definition"], d["source"]])
    style_sheet(ws, [16, 20, 18, 14, 52, 20])

    # --- 11_外部云对标 ---
    ws = wb.create_sheet("11_外部云对标")
    ws.append(["厂商", "代码", "财期", "总/分部收入(M)", "纯对外收入(M)", "YoY(%)", "盈利指标(M)", "盈利指标名", "Margin(%)", "口径说明", "AI与战略要点", "来源"])
    for idx, p in enumerate(EXTERNAL_CLOUD_PEERS, start=2):
        ws.append([
            p["vendor"], p["ticker"], p["period"], p["revenueM"], p.get("externalRevenueM"),
            p["revYoYPct"], p.get("profitMetricM"), p["profitLabel"],
            f"=IF(ISNUMBER(G{idx}),ROUND(G{idx}/D{idx}*100,1),\"\")",
            p["revenueScope"], p["aiHighlight"], p["source"],
        ])
        ws.cell(row=idx, column=4).number_format = "#,##0"
        ws.cell(row=idx, column=5).number_format = "#,##0"
        ws.cell(row=idx, column=7).number_format = "#,##0"
    style_sheet(ws, [12, 16, 10, 16, 15, 9, 13, 18, 11, 36, 38, 28])

    # --- 12_2023周期基数 ---
    ws = wb.create_sheet("12_2023周期基数")
    ws.append(["运营商", "代码", "期间", "营业收入(M)", "归母净利(M)", "EBITDA(M)", "D&A(M)", "CapEx(M)", "AR原值(M)", "坏账准备(M)", "AR净额(M)", "来源"])
    for h in HISTORY_2023:
        ws.append([h["carrier"], h["ticker"], h["period"], h["operatingRevenue"], h["profitAttributable"], h["ebitda"], h["depreciationAmort"], h["capex"], h["arGross"], h["arAllowance"], h["arNet"], h["source"]])
    style_sheet(ws, [10, 10, 9, 13, 12, 12, 12, 12, 12, 12, 12, 34])

    # --- 13_2026H1利润桥 ---
    ws = wb.create_sheet("13_2026H1利润桥")
    ws.append(["运营商", "代码", "项目", "2025H1(M)", "2026H1(M)", "对营业利润影响(M)", "同比变动(%)"])
    for b in H1_OP_BRIDGE:
        r0 = ws.max_row + 1
        ws.append([b["carrier"], b["ticker"], "营业收入", b["rev25H1"], b["rev26H1"], f"=E{r0}-D{r0}", f"=ROUND((E{r0}-D{r0})/D{r0}*100,2)"])
        for it in b["items"]:
            ri = ws.max_row + 1
            ws.append([b["carrier"], b["ticker"], it["label"], it["v25"], it["v26"], f"=D{ri}-E{ri}", f"=ROUND((E{ri}-D{ri})/D{ri}*100,2)"])
        rt = ws.max_row + 1
        ws.append([b["carrier"], b["ticker"], "营业利润(=收入-成本)", b["rev25H1"] - b["opEx25H1"], b["rev26H1"] - b["opEx26H1"], f"=E{rt}-D{rt}", f"=ROUND((E{rt}-D{rt})/D{rt}*100,2)"])
    style_sheet(ws, [10, 10, 22, 13, 13, 18, 12])

    # --- 14_AR坏账准备 ---
    ws = wb.create_sheet("14_AR坏账准备")
    ws.append(["运营商", "代码", "期间", "应收账面余额(M)", "信用损失准备(M)", "应收净额(M)", "计提比例(%)", "校验差额(M)"])
    for row in list(HISTORY_2023) + list(FINANCIALS_HK):
        if row.get("arGross") is not None and row.get("arAllowance") is not None:
            ri = ws.max_row + 1
            ws.append([row["carrier"], row["ticker"], row["period"], row["arGross"], row["arAllowance"], row["arNet"], f"=ROUND(E{ri}/D{ri}*100,2)", f"=D{ri}-E{ri}-F{ri}"])
    style_sheet(ws, [10, 10, 9, 16, 16, 14, 12, 12])

    # --- 15_国内AIDC对标 ---
    ws = wb.create_sheet("15_国内AIDC对标")
    ws.append(["厂商", "代码", "模式", "财期", "收入(M)", "YoY(%)", "AdjEBITDA(M)", "EBITDA率(%)", "D&A(M)", "D&A/营收(%)", "CapEx(M)", "CapEx/营收(%)", "AR(M)", "AR口径", "DSO(天)", "上架/签约率", "2026H1动态", "口径说明"])
    for idx, a in enumerate(AIDC_PEERS, start=2):
        ws.append([
            a["vendor"], a["ticker"], a["model"], a["period"], a["revenueM"], a["revYoYPct"],
            a["adjEbitdaM"], f"=IF(ISNUMBER(G{idx}),ROUND(G{idx}/E{idx}*100,1),\"\")",
            a["daM"], f"=ROUND(I{idx}/E{idx}*100,1)",
            a["capexM"], f"=ROUND(K{idx}/E{idx}*100,1)",
            a["arM"], a["arScope"], f"=ROUND(M{idx}/E{idx}*365,1)",
            a["utilizationLabel"], a["h1_2026Note"], a["scopeNote"],
        ])
    style_sheet(ws, [11, 15, 22, 9, 11, 9, 13, 12, 10, 12, 11, 13, 10, 8, 10, 26, 40, 42])

    # --- 16_H1去季节性_广义AR与租赁 ---
    ws = wb.create_sheet("16_H1去季节性_广义AR与租赁")
    ws.append(["运营商", "代码", "25H1_AR(M)", "26H1_AR(M)", "AR同比(%)", "25H1合同资产(M)", "26H1合同资产(M)", "26H1广义AR(M)", "25H1租赁(M)", "26H1租赁(M)", "来源"])
    for idx, hw in enumerate(H1_WORKING_CAPITAL, start=2):
        ws.append([
            hw["carrier"], hw["ticker"], hw["ar25H1"], hw["ar26H1"],
            f"=ROUND((D{idx}-C{idx})/C{idx}*100,1)",
            hw["contract25H1"], hw["contract26H1"],
            f"=IF(ISNUMBER(G{idx}),D{idx}+G{idx},D{idx})",
            hw["lease25H1"], hw["lease26H1"], hw["source"],
        ])
    style_sheet(ws, [10, 10, 12, 12, 10, 14, 14, 14, 12, 12, 36])

    # --- 17_折旧政策与税改 ---
    ws = wb.create_sheet("17_折旧政策变更")
    ws.append(["时点", "运营商", "折旧会计政策变更/分层", "盈利影响"])
    for dp in DEPRECIATION_POLICY_LOG:
        ws.append([dp["date"], dp["carrier"], dp["change"], dp["impact"]])
    style_sheet(ws, [12, 10, 54, 40])

    os.makedirs(DATA_DIR, exist_ok=True)
    wb.save(XLSX_OUT)


def main():
    os.makedirs(DATA_DIR, exist_ok=True)
    val_report = run_validations()
    build_excel(val_report)

    payload = {
        "meta": META,
        "validationSummary": {"total": val_report["total"], "passed": val_report["passed"], "failed": val_report["failed"]},
        "auditChecks": val_report["checks"],
        "financialsHK": FINANCIALS_HK,
        "history2023": HISTORY_2023,
        "h1OpBridge": H1_OP_BRIDGE,
        "hkex2026_9M": HKEX_2026_9M,
        "mobileArAging": MOBILE_AR_AGING,
        "cloudTrajectory": CLOUD_TRAJECTORY,
        "aiCompute": AI_COMPUTE,
        "capex": CAPEX_DATA,
        "marketShare": MARKET_SHARE,
        "externalCloudPeers": EXTERNAL_CLOUD_PEERS,
        "aidcPeers": AIDC_PEERS,
        "h1WorkingCapital": H1_WORKING_CAPITAL,
        "cloudH1Signals": CLOUD_H1_SIGNALS,
        "depreciationPolicyLog": DEPRECIATION_POLICY_LOG,
        "timeline": TIMELINE,
        "quarantinedLegacy": QUARANTINED_LEGACY,
        "reconciliationLog": RECONCILIATION_LOG,
        "dataDictionary": DATA_DICTIONARY,
    }
    with open(JSON_OUT, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    with open(VAL_OUT, "w", encoding="utf-8") as f:
        json.dump(val_report, f, ensure_ascii=False, indent=2)

    print(f"OK Excel : {XLSX_OUT}")
    print(f"OK JSON  : {JSON_OUT}")
    print(f"OK Report: {VAL_OUT}")
    print(f"VALIDATION: {val_report['passed']}/{val_report['total']} PASSED (failed={val_report['failed']})")
    if val_report["failed"] > 0:
        for c in val_report["checks"]:
            if c["status"] == "FAIL":
                print("  FAIL:", c["name"], "-", c["detail"])


if __name__ == "__main__":
    main()
