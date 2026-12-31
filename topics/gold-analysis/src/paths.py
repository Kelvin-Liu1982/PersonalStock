# -*- coding: utf-8 -*-
"""全项目唯一的路径定义。

历史上脚本各自写 ``HERE = dirname(__file__)``，一旦移动脚本就会错位。
这里集中定义，所有模块统一从本文件取路径（与 oil-analysis 保持同一约定）。

目录语义：
    data/       Excel 数据仓（gold_data.xlsx）—— fetch 落盘 + build 的唯一输入
    src/        数据脚本及黄金专题样式
    output/     gold-terminal.html 同时是模板和成品，构建时按标记原位更新。
"""
import os

WORKSPACE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# ---- 数据仓 ----
DATA_DIR = os.path.join(WORKSPACE, "data")
DATA_XLSX = os.path.join(DATA_DIR, "gold_data.xlsx")

# ---- 代码 ----
SRC_DIR = os.path.join(WORKSPACE, "src")

# ---- 发布产物 ----
OUTPUT_DIR = os.path.join(WORKSPACE, "output")
TERMINAL_HTML = os.path.join(OUTPUT_DIR, "gold-terminal.html")
