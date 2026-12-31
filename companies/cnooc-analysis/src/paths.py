"""集中路径定义。其余模块一律 import 本文件，不写死相对路径。

目录约定（对齐 electricity-analysis / gold-analysis / oil-analysis 三段式）：

  src/     全部代码（含 template.html 模板，模板是源，output 是产物）
  data/    Excel 数据仓（单一事实来源）
  output/  可发布单文件 HTML（由 src/build_html.py 生成）

单向流：手动/官方数据 → data/*.xlsx → build_html.py → output/index.html
改数据只改 xlsx，绝不手改 output/index.html。
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent          # cnooc-analysis/
SRC = ROOT / "src"
DATA = ROOT / "data"
OUTPUT = ROOT / "output"
DOCS = ROOT / "docs"
TOOLS = ROOT / "tools"

# 数据源（四个工作簿，职责不重叠）
XLSX_OVERVIEW = DATA / "00_总览.xlsx"          # 指标现值 + 年度/半年度产量序列 + 待补事项
XLSX_FIELDS = DATA / "01_油田台账.xlsx"        # 油田/项目级资产台账
XLSX_BRIDGE = DATA / "02_产量桥.xlsx"          # 产量增减归因（桥式分解）
XLSX_PROJECTS = DATA / "03_项目投产表.xlsx"    # 新项目投产节奏
XLSX_BRAZIL = DATA / "04_巴西反推.xlsx"        # ANP 分油田月产 → 权益产量反推（由 fetch_anp.py 生成）
XLSX_GUYANA = DATA / "05_圭亚那反推.xlsx"      # Stabroek 月度产量 → PSC 权益反推（由 build_guyana.py 生成）
XLSX_ENTITLE = DATA / "06_权益变更桥.xlsx"     # 04/05 → 权益/合同变更分项（由 build_entitlement_bridge.py 生成）

TEMPLATE = SRC / "template.html"               # 页面模板（唯一 HTML 源）
HTML = OUTPUT / "index.html"                   # 终稿（生成物，勿手改）

# 标记块：build_html.py 只替换标记之间内容，绝不碰 CSS/布局
MARK_START = "/*CNOOC_DATA_START*/"
MARK_END = "/*CNOOC_DATA_END*/"
