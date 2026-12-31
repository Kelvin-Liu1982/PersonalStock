# -*- coding: utf-8 -*-
"""读取 build_tracker.py 产出的 _data_js.txt，合成 PC 版经营与业绩看板。"""
import os
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)  # 项目根 = src/ 的上一级
DATA_JS = open(os.path.join(ROOT, "output", "_data_js.txt"), encoding="utf-8").read()
OUT = os.path.join(ROOT, "output", "cosco-dashboard.html")
os.makedirs(os.path.join(ROOT, "output"), exist_ok=True)


TEMPLATE = open(os.path.join(HERE, "dashboard_desktop.html"), encoding="utf-8").read()

analysis_js = open(os.path.join(HERE, "quarterly_dashboard.js"), encoding="utf-8").read()
financial_js = open(os.path.join(HERE, "financial_dashboard.js"), encoding="utf-8").read()
fleet_js = open(os.path.join(HERE, "fleet_cost_dashboard.js"), encoding="utf-8").read()
port_js = open(os.path.join(HERE, "port_industry_dashboard.js"), encoding="utf-8").read()
overview_js = open(os.path.join(HERE, "overview_dashboard.js"), encoding="utf-8").read()
period_js = open(os.path.join(HERE, "report_period.js"), encoding="utf-8").read()
forecast_js = open(os.path.join(HERE, "forecast_dashboard.js"), encoding="utf-8").read()
drivers_js = open(os.path.join(HERE, "forecast_drivers.js"), encoding="utf-8").read()
forecast_js = forecast_js.replace("__FORECAST_DRIVERS__", drivers_js)
html = TEMPLATE.replace("__FORECAST_JS__", forecast_js).replace("__PERIOD_JS__", period_js).replace("__OVERVIEW_JS__", overview_js).replace("__PORT_INDUSTRY_JS__", port_js).replace("__FLEET_COST_JS__", fleet_js).replace("__FINANCIAL_JS__", financial_js).replace("__ANALYSIS_JS__", analysis_js).replace("__DATA_JS__", DATA_JS)
with open(OUT, "w", encoding="utf-8") as f:
    f.write(html)
print("WROTE", OUT, "bytes=", len(html))
