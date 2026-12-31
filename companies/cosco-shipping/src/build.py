# -*- coding: utf-8 -*-
"""
一键重建中远海控追踪看板（方向C + 趋势增强）。

用法:
    python src/build.py
    # 或先建虚拟环境: python -m venv .venv && .venv/bin/pip install -r requirements.txt

步骤:
    1) build_financials.py  生成 output/中远海控_东财历史对照.xlsx（不覆盖财报核心数据）
                           （联网抓取东方财富业绩报表；失败则回退到本地 财报原始数据_缓存.json）
    2) build_buyback.py     生成 output/中远海控_回购历史对照.xlsx（不覆盖回购明细）
    3) build_tracker.py     读取本地工作簿及公告底稿，生成页面数据，写入 _data_js.txt
    4) render_html.py       读取 _data_js.txt，合成单文件 HTML（cosco-dashboard.html）

说明: 步骤 1) 依赖网络与 财报原始数据_缓存.json；若只想用已提交的 source-data/ 重生成看板，
      可直接运行 build_tracker.py + render_html.py（跳过 1)/2)）。
依赖: openpyxl（见 requirements.txt）
"""
import sys, subprocess, os

HERE = os.path.dirname(os.path.abspath(__file__))
# 使用当前 Python 解释器；如需隔离依赖请自建 venv 并安装 requirements.txt
PY = sys.executable

# 全部脚本均位于本仓库（数据源生成 + 看板构建）
for script in ("build_financials.py", "build_buyback.py", "build_tracker.py", "render_html.py"):
    path = os.path.join(HERE, script)
    print(f"\n=== running {script} ===")
    subprocess.run([PY, path], check=True)

print("\n=== DONE: cosco-dashboard.html 已更新 ===")
