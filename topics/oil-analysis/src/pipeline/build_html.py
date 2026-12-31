# -*- coding: utf-8 -*-
"""把 data/dataset/*.json 渲染成单文件仪表盘 output/crude_oil_dashboard.html。

数据层：data/dataset/ 按域分文件（src/dataio.py 负责合并/拆分）。
构建时按原始观测日计算综合风险。
Chart.js 走本地 vendor（assets/vendor/ 复制而来），避免依赖 CDN。

运行：在仓库根目录执行 `python -m src.pipeline.build_html`

前端模板不再内联在本文件里，而是拆到 src/pipeline/templates/：

    dashboard.html   HTML 骨架（含 __CSS__ / __JS__ 两个占位符）
    dashboard.css    样式
    dashboard.js     脚本（含 __DATA__ / __CONST__ / __WEEKLY_IDS__）

占位符用**裸标识符**（如 ``const SNAPSHOT = __DATA__;``）而不是被注释包裹的形式，
这样 dashboard.js 本身就是合法 JS，可以直接 `node --check` / eslint，
不必先替换再校验。构建时的组装顺序见 ``build()``。
"""
import json
import os
import shutil
from pathlib import Path
import subprocess

from src import config, dataio
from src.paths import (CHART_VENDOR, CHART_VENDOR_SRC,
                       DASHBOARD_HTML, DASHBOARD_HTML_TPL, DASHBOARD_JS_TPL,
                       ECHARTS_VENDOR, ECHARTS_VENDOR_SRC, OUTPUT_DIR,
                       VENDOR_DIR)
from src.fetch.supply.eia_weekly import EIA_SERIES

# 本地内置 Chart.js（避免依赖 jsdelivr CDN，国内浏览器常因墙无法加载）
CHART_CDN = ("https://cdn.jsdelivr.net/npm/chart.js@4.5.1/dist/chart.umd.min.js",
             "https://unpkg.com/chart.js@4.5.1/dist/chart.umd.min.js")


ECHARTS_CDN = ("https://cdn.jsdelivr.net/npm/echarts@5.5.1/dist/echarts.min.js",
               "https://unpkg.com/echarts@5.5.1/dist/echarts.min.js")


def _ensure_vendor(target, source, urls, min_bytes):
    """优先使用本地资源，缺失时按各图表库原有的顺序和大小阈值下载。"""
    if os.path.exists(target):
        return
    os.makedirs(VENDOR_DIR, exist_ok=True)
    if os.path.exists(source):
        shutil.copyfile(source, target)
        return
    for url in urls:
        result = subprocess.run(["curl", "-sSL", url, "-o", target])
        if result.returncode == 0 and os.path.getsize(target) > min_bytes:
            break


def _read_asset(path):
    """读取一个模板文件（UTF-8）。"""
    with open(path, encoding="utf-8") as handle:
        return handle.read()


def _inject(text, name, content):
    marker = f"/* __{name.upper()}__ */"
    if text.count(marker) != 1:
        raise ValueError(f"脚本标记缺失或重复 {marker}")
    return text.replace(marker, content)


def _dashboard_script():
    """保留模块的词法作用域。各维度信号在所属模块内注入。"""
    def module(name):
        return _read_asset(Path(DASHBOARD_JS_TPL).with_name(name + ".js"))

    research = module("research")
    research = _inject(research, "production", module("production") + "\n" + module("supply_signals"))
    research = _inject(research, "demand", module("demand_signals") + "\n" + module("demand"))
    for name in ("capacity", "geo", "macro", "other"):
        signals = name + "_signals"
        research = _inject(research, name, _inject(module(name), signals, module(signals)))
    for name in ("corr_stats", "correlation", "forecast_data", "forecast_signals", "forecast",
                 "overview_data", "overview", "risk_details", "overview_signals", "analysis"):
        research = _inject(research, name, module(name))

    script = _inject(_read_asset(DASHBOARD_JS_TPL), "judgments", module("judgments"))
    script = _inject(script, "manual", module("manual"))
    return _inject(script, "research", research)


def _score_const():
    """页面分析和展示使用的阈值。"""
    return {
        "scoreWindow": 252, "scoreMinPeriods": 60, "jumpWindow": 20,
        "ovxHigh": 45, "ovxMid": 35, "spreadHigh": 7, "spareLow": 2,
        "jumpThreshold": config.JUMP_THRESHOLD,
        "alertRet": config.ALERT_RET_THRESHOLD,
        "alertRetHigh": config.ALERT_RET_HIGH,
        "alertVol": config.ALERT_VOL_THRESHOLD,
        "alertDxy": config.ALERT_DXY_THRESHOLD,
        "volWindow": config.VOL_WINDOW,
        "volMinPeriods": config.VOL_MIN_PERIODS,
        "annualizePeriods": config.ANNUALIZE_PERIODS,
        "dxyChgWindow": config.DXY_CHG_WINDOW,
        "galPerBbl": config.GAL_PER_BBL,
    }


def build(data=None, *, analysis=None):
    """渲染出单文件仪表盘的 HTML 字符串（只读数据 + 拼字符串，不写盘）。

    所有副作用（vendor 准备、评分回填）都收在本函数内，不再放在模块顶层——
    这样 ``import build_html`` 不会触发任何文件写入或网络下载。
    """
    if data is None:
        data = dataio.load_data()
    from src.pipeline.build_dataset import derive_market
    derive_market(data)

    _ensure_vendor(CHART_VENDOR, CHART_VENDOR_SRC, CHART_CDN, 1000)
    _ensure_vendor(ECHARTS_VENDOR, ECHARTS_VENDOR_SRC, ECHARTS_CDN, 100000)

    # 组装顺序有讲究：先把 CSS / JS 两个大块填进骨架（它们内部还带着
    # __DATA__ / __CONST__ 等占位符），再逐个替换这些占位符。
    html = _read_asset(DASHBOARD_HTML_TPL)
    from src.pipeline import topic_ui
    html = html.replace("__OIL_PATH__", topic_ui.breadcrumb())
    html = html.replace("__CSS__", topic_ui.styles())
    html = html.replace("__JS__", _dashboard_script())

    html = html.replace("__CONST__", json.dumps(_score_const(), ensure_ascii=False))
    html = html.replace("__WEEKLY_IDS__", json.dumps(EIA_SERIES))

    if analysis is not None:
        code="const SNAPSHOT = "+html.split("const SNAPSHOT = ",1)[1].split("/* ---------- init ---------- */",1)[0]
        report_path=Path(OUTPUT_DIR)/"oil_analysis.json"
        try:
            previous=json.loads(report_path.read_text(encoding="utf8"))
        except (FileNotFoundError,ValueError):
            previous={}
        result=subprocess.run(["node",str(Path(__file__).with_name("analyze.cjs"))],
            input=json.dumps(dict(code=code,data=data,previous=previous),allow_nan=False),text=True,
            stdout=subprocess.PIPE,check=True,timeout=90)
        analysis.update(json.loads(result.stdout))
    return html.replace("__DATA__",json.dumps(data,ensure_ascii=False,allow_nan=False).replace("<","\\u003c"),1)


def main():
    from src.pipeline import governance
    data = dataio.load_data()
    stamp = governance.now()
    try:
        analysis={}
        html = build(data,analysis=analysis)
        governance.publish(data, "html", {"reused":analysis["reused"]}, stamp, html,analysis["report"])
        print("分析复用",analysis["reused"])
        print("dashboard written, bytes:", Path(DASHBOARD_HTML).stat().st_size, "->", DASHBOARD_HTML)
    except Exception as exc:
        governance.failure("html",{},exc)
        raise


if __name__ == "__main__":
    main()
