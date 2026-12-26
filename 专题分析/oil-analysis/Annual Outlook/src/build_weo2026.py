# -*- coding: utf-8 -*-
"""WEO 2026 石油专题 dashboard 构建脚本（自包含于 Annual Outlook/）。

单向流：
    Annual Outlook/data/weo2026.json（唯一事实源）
  + Annual Outlook/src/weo2026_template.html
  → Annual Outlook/output/weo2026_dashboard.html

图表全部为数据驱动 SVG（模板内 JS 渲染），无硬编码坐标/文字。

用法（在任意位置均可）：
    python "Annual Outlook/src/build_weo2026.py"

⚠️ 2026-12-06 起本目录已从 oil-analysis 根迁出、独立自包含：
    不再依赖外层 ``src.paths``（WORKSPACE/OUTPUT_DIR），全部按本文件所在目录定位，
    因此整个 ``Annual Outlook/`` 可单独拷贝/发布而不牵连主项目管线。
"""
import json
import os

# 本文件位于 <Annual Outlook>/src/build_weo2026.py → 上一级即本目录根
_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(_ROOT, "data", "weo2026.json")
TPL = os.path.join(_ROOT, "src", "weo2026_template.html")
OUT_DIR = os.path.join(_ROOT, "output")
OUT = os.path.join(OUT_DIR, "weo2026_dashboard.html")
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
    os.makedirs(OUT_DIR, exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(html)
    print(f"WEO2026 dashboard written, bytes: {len(html.encode('utf-8'))} -> {OUT}")

    # 结构自检
    assert html.count("<svg") == 0, "模板应无静态 svg，全部由 JS 渲染"
    assert "const D=" in html and '"demand_path"' in html, "数据未注入"
    print("结构自检通过：无静态 SVG，数据已注入")


if __name__ == "__main__":
    main()
