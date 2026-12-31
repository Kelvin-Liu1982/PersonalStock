# -*- coding: utf-8 -*-
"""运行配置：API 凭据与时间窗常量。

凭据读取优先级：环境变量 ``EIA_KEY`` / ``FRED_KEY`` > 同目录 ``_keys_local.py``
（根 .gitignore 已排除，严禁入库）> 空。本地私有 key 请写入 _keys_local.py
或设置环境变量，切勿硬编码进本文件。凭据仅用于后端采集，导出页面不包含凭据。
"""
import os
import sys as _sys

_LOCAL = {}
try:
    _HERE = os.path.dirname(os.path.abspath(__file__))
    if _HERE not in _sys.path:
        _sys.path.insert(0, _HERE)
    from _keys_local import EIA_KEY as _LOCAL_EIA_KEY, FRED_KEY as _LOCAL_FRED_KEY
    _LOCAL = {"EIA_KEY": _LOCAL_EIA_KEY, "FRED_KEY": _LOCAL_FRED_KEY}
except ImportError:
    pass

EIA_KEY = os.environ.get("EIA_KEY") or _LOCAL.get("EIA_KEY", "")
FRED_KEY = os.environ.get("FRED_KEY") or _LOCAL.get("FRED_KEY", "")

# ---- 时间窗 ----
START_DATE = "2024-01-01"   # FRED / EIA 日度序列起点（2024 起，供裂解价差等派生序列回溯到 2024）
                            # 注：图表展示窗口默认由 build_html.py 的 RANGE(252≈1年) 控制，
                            #     拉长抓取起点只增加底层历史，不改变其它日度图的可见区间；
                            #     例外：宏观金融两张图配置 from:"2024-01" 全窗口展示。
STEO_START = "2010-01"      # EIA STEO 接口请求起点
SPARE_FROM = "2015-01"      # OPEC 剩余产能展示段起点（更早年份不呈现）
BRENT_MONTHLY_START = "2015-01-01"   # Brent 月均序列（FRED DCOILBRENTEU）请求起点
# ⚠️ 故意比 START_DATE 更早：Brent 月均只用于「OPEC 剩余产能」长周期图（x 轴 2015-01→2027-12）
#    上叠加的右轴价格线，必须同那段历史对齐。
#    ⚠️ 但它**绝不能并进 raw_prices 参与日度日期轴** —— src/fetch/prices.py::fetch_brent_monthly
#    单独返回，build_dataset 只把它写进 opec.json 的 brentMonthly，否则整屏日度图
#    的横轴会从 2024 一路拉到 2015（2026-10-07 加这条序列时的坑）。

# ---- 其它突发：跳变阈值 ----
JUMP_THRESHOLD = 2.5        # 单日涨跌超过该百分比记为一次跳变事件
ALERT_RET_THRESHOLD = 3.0   # 单日变动超过该值触发预警
ALERT_RET_HIGH = 5.0        # 单日变动超过该值升级为 high 级预警
ALERT_VOL_THRESHOLD = 45.0  # 20 日年化波动率超过该值触发地缘预警
ALERT_DXY_THRESHOLD = 2.0   # 美元指数 5 日变动超过该值触发宏观预警


# ---- 派生序列的口径参数----
DXY_CHG_WINDOW = 5              # 美元指数 N 日变动的窗口（交易日）
GAL_PER_BBL = 42                # 每桶折合加仑数，用于裂解价差 = 汽油价($/gal)×42 − WTI

# ---- 序列算子参数（供 src/common/series.py 与 src/fetch/shocks/events.py 使用）----
VOL_WINDOW = 20             # 已实现波动率的滚动窗口（交易日）
VOL_MIN_PERIODS = 5         # 滚动标准差的有效样本下限，不足置 None
ANNUALIZE_PERIODS = 252     # 年化用的年交易日数


# 构建时由 build_html.py 将页面分析所需的阈值写入 CONST。
