# -*- coding: utf-8 -*-
"""WEO 2026 石油专题 dashboard 构建脚本。

单向流：data/weo2026.json（唯一事实源） + src/weo2026_template.html → output/weo2026_dashboard.html
图表全部为数据驱动 SVG（模板内 JS 渲染），无硬编码坐标/文字。
"""
import json
import os
import sys

from src import paths

DATA = os.path.join(paths.WORKSPACE, "data", "weo2026.json")
TPL = os.path.join(os.path.dirname(os.path.abspath(__file__)), "weo2026_template.html")
OUT = os.path.join(paths.OUTPUT_DIR, "weo2026_dashboard.html")
MARK = "/*WEO_DATA*/{}"


def main():
    with open(DATA, encoding="utf-8") as f:
        data = json.load(f)
    with open(TPL, encoding="utf-8") as f:
        tpl = f.read()
    if MARK not in tpl:
        raise SystemExit("模板缺少数据注入标记 " + MARK)
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    html = tpl.replace(MARK, payload, 1)
    os.makedirs(paths.OUTPUT_DIR, exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(html)
    print(f"WEO2026 dashboard written, bytes: {len(html.encode('utf-8'))} -> {OUT}")

    # 结构自检
    assert html.count("<svg") == 0, "模板应无静态 svg，全部由 JS 渲染"
    assert "const D=" in html and '"demand_path"' in html, "数据未注入"
    print("结构自检通过：无静态 SVG，数据已注入")


if __name__ == "__main__":
    main()
