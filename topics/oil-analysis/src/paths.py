# -*- coding: utf-8 -*-
"""全项目唯一的路径定义。

历史上每个脚本各写一份 ``HERE = dirname(__file__)`` / ``ROOT = dirname(dirname(HERE))``，
一旦移动脚本就会错位。这里集中定义，所有模块统一从本文件取路径。

目录语义：
    data/raw/        抓取到的原始文件（OPEC MOMR PDF、Baker Hughes Excel）—— 不可再生，需保留
    data/processed/  各抓取器解析原始数据后的中间产物 —— 可由 data/raw 完全重算
    data/dataset/    合并后的域数据，按主题分文件 —— build_html 的唯一输入
    assets/vendor/   第三方前端库原件（Chart.js / ECharts），构建时复制到 output/vendor/
    output/          可直接发布的站点（单文件 HTML + 本地 vendor）—— 全部可重建
"""
import os

WORKSPACE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# ---- 原始数据 ----
DATA_RAW = os.path.join(WORKSPACE, "data", "raw")
DATA_RAW_OPEC = os.path.join(DATA_RAW, "opec_momr")
DATA_RAW_OPEC_WOO = os.path.join(DATA_RAW, "opec_woo")
DATA_RAW_IEA_OIL = os.path.join(DATA_RAW, "iea_oil")
DATA_RAW_EIA_AEO = os.path.join(DATA_RAW, "eia_aeo")
DATA_RAW_STEO = os.path.join(DATA_RAW, "eia_steo")   # 短期能源展望，表 3a/3d 世界产量
DATA_RAW_RIG = os.path.join(DATA_RAW, "rig_count")

# ---- 抓取产物 ----
DATA_PROCESSED = os.path.join(WORKSPACE, "data", "processed")

# ---- 域数据（渲染输入）----
DATASET_DIR = os.path.join(WORKSPACE, "data", "dataset")

# ---- 静态原件 ----
ASSETS_DIR = os.path.join(WORKSPACE, "assets")
ASSETS_VENDOR = os.path.join(ASSETS_DIR, "vendor")
CHART_VENDOR_SRC = os.path.join(ASSETS_VENDOR, "chart.umd.min.js")
ECHARTS_VENDOR_SRC = os.path.join(ASSETS_VENDOR, "echarts.min.js")

# ---- 发布产物 ----
OUTPUT_DIR = os.path.join(WORKSPACE, "output")
VENDOR_DIR = os.path.join(OUTPUT_DIR, "vendor")
DASHBOARD_HTML = os.path.join(OUTPUT_DIR, "crude_oil_dashboard.html")


# ---- node 兜底 ----
# 评分引擎（src/score/engine.py 调 engine.js）与 HTML 渲染（build_html.py 调
# analyze.cjs）都以 ``subprocess.run(["node", …])`` 按 PATH 找 node。普通终端
# 与 launchd 环境既没有 WorkBuddy 注入的 PATH，也没有 homebrew node，实测会
# FileNotFoundError（2026-12-31 的 build「分析」/ html「看板」两次失败即此）。
# 这里只在系统里确实找不到 node 时，回退到 WorkBuddy 托管 node；用户自装的
# node（homebrew / nvm 等）优先级不变。
def ensure_node():
    import shutil
    if shutil.which("node"):
        return
    import glob
    home = os.path.expanduser("~")
    patterns = (
        os.path.join(home, ".workbuddy", "binaries", "node", "versions", "current", "bin"),
        os.path.join(home, ".workbuddy", "binaries", "node", "versions", "*", "bin"),
        os.path.join(home, ".workbuddy", "binaries", "node", "platforms", "*", "versions", "current", "bin"),
        os.path.join(home, ".workbuddy", "binaries", "node", "platforms", "*", "versions", "*", "bin"),
    )
    for pat in patterns:
        for d in sorted(glob.glob(pat), reverse=True):
            if os.path.exists(os.path.join(d, "node")):
                os.environ["PATH"] = d + os.pathsep + os.environ.get("PATH", "")
                return
CHART_VENDOR = os.path.join(VENDOR_DIR, "chart.umd.min.js")
ECHARTS_VENDOR = os.path.join(VENDOR_DIR, "echarts.min.js")

# ---- 前端模板（dashboard 的骨架 / 样式 / 脚本，构建时组装成单文件产物）----
# 拆成三个文件后，JS 可被 node --check / eslint 直接校验，CSS 与 HTML 也可独立编辑，
# 不再塞在一个 Python 原始字符串里（那样 JS 没有任何语法检查手段）。
TEMPLATES_DIR = os.path.join(WORKSPACE, "src", "pipeline", "templates")
DASHBOARD_HTML_TPL = os.path.join(TEMPLATES_DIR, "dashboard.html")
DASHBOARD_CSS_TPL = os.path.join(TEMPLATES_DIR, "dashboard.css")
DASHBOARD_JS_TPL = os.path.join(TEMPLATES_DIR, "dashboard.js")
