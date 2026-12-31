"""集中路径定义。其余模块一律 import 本文件，不写死相对路径。

目录约定（对齐 gold-analysis / oil-analysis 三段式）：
  src/     全部代码
  data/    Excel 数据仓（单一事实来源）
  output/  可发布单文件 HTML
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent          # electricity-analysis/
SRC = ROOT / "src"
DATA = ROOT / "data"
OUTPUT = ROOT / "output"

XLSX = DATA / "electricity_dashboard.xlsx"             # 单一数据源
GEO_JSON = DATA / "geo_power_bases.json"               # 地理分布数据源（电源基地/西电东送）
CHINA_JSON = DATA / "china_geo.json"                   # 静态中国底图（GeoJSON→SVG 路径，离线）
HTML = OUTPUT / "index.html"                            # 终稿（标记块注入）

# 标记块（build_html.py 只替换标记之间内容，绝不碰 CSS/布局）
MARK_START = "/*ELEC_DATA_START*/"
MARK_END = "/*ELEC_DATA_END*/"
GEO_MARK_START = "/*ELEC_GEO_START*/"
GEO_MARK_END = "/*ELEC_GEO_END*/"
MAP_MARK_START = "/*ELEC_MAP_START*/"
MAP_MARK_END = "/*ELEC_MAP_END*/"
