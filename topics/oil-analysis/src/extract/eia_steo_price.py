# -*- coding: utf-8 -*-
"""从本地 data/raw/eia_steo/ 的各期 STEO PDF 提取「Table 2. Energy Prices」的原油价格预测。

权威源 = 每期 PDF 数据表区的 **Table 2. Energy Prices** → Crude Oil (dollars per barrel) 段：
    West Texas Intermediate Spot Average
    Brent Spot Average
取该段的**季度列（2025Q1–2027Q4）+ 年度列（2025 / 2026 / 2027）**，每期 PDF 一行。

为什么要按 PDF 而不是 xlsx：`data/raw/eia_steo/oct26_base.xlsx` 只有**最新一期**，
而本脚本要的是**逐月期次矩阵**（2026-01 ~ 2026-10 共 10 期），只能从各期 PDF 的表 2 取。
xlsx 的 2tab 与 PDF 表 2 口径一致（10 月期 Brent 年均 84.00 vs PDF 83.74，差 ≤0.26），
两源可互校，但矩阵本身以 PDF 为准（PDF 才有历史期次）。

产出 data/processed/eia_steo_price.json：
    {vintages: [...], brent: {期次: {2025Q1..2027Q4, Y2025, Y2026, Y2027}},
     wti: {...}, source, meta}

注入 data/dataset/ 由 src/pipeline/build_dataset.py 的 _offline_outlook() 负责，
本模块不写域数据。

用法：
    python src/extract/eia_steo_price.py            # 提取并写出 processed json（同时打印 diff）
    python src/extract/eia_steo_price.py --quiet    # 只写文件不打印
"""
import argparse
import glob
import json
import os
import re
import sys

if __package__ in (None, ""):  # 直接 python 跑脚本时补 sys.path
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
import src.paths as paths  # noqa: E402
from src.common.deps import require_pymupdf  # noqa: E402

fitz = require_pymupdf()  # 缺依赖时按约定打印指引并以退出码 3 退出

RAW_DIR = os.path.join(paths.DATA_RAW, "eia_steo")
OUT_JSON = os.path.join(paths.DATA_PROCESSED, "eia_steo_price.json")

# 表 2 的两条原油价格行（顺序即表内顺序）
SERIES = [
    ("West Texas Intermediate Spot Average", "wti"),
    ("Brent Spot Average", "brent"),
]
def columns(year):
    years = [str(n) for n in range(year-1,year+2)]
    return [f"{y}Q{q}" for y in years for q in range(1,5)], years


# steo_jan26.pdf → 2026-01
FILE_VINTAGE = re.compile(r"^steo_([a-z]{3})(\d{2})\.pdf$", re.IGNORECASE)
MONTHS = {"jan": "01", "feb": "02", "mar": "03", "apr": "04", "may": "05", "jun": "06",
          "jul": "07", "aug": "08", "sep": "09", "oct": "10", "nov": "11", "dec": "12"}
NUM_RE = re.compile(r"\d+(?:\.\d+)?")


def _extract_series(doc,title,year):
    """Require a matching Table 2 header and complete row. Never borrow next-row prices."""
    quarters, years = columns(year)
    for page in doc:
        text = page.get_text()
        if title not in text or not re.search(r"Table\s+2\b",text,re.I):
            continue
        header,tail = text.split(title,1)
        labels=re.findall(r"\b20\d{2}\b",header)
        if not any(labels[i:i+3]==years for i in range(len(labels))):
            continue
        values=[]
        for line in tail.splitlines():
            if re.search("[A-Za-z]",line):
                break
            if re.search(r"[-–—]",line):
                return None
            values.extend(float(t) for t in NUM_RE.findall(line.replace(",","")))
            if len(values)>=15:
                break
        if len(values)==15 and all(x>0 for x in values):
            return dict(zip(quarters+["Y"+y for y in years],values))
    return None


def extract_all(quiet=False):
    files = sorted(glob.glob(os.path.join(RAW_DIR, "steo_*.pdf")))
    if not files:
        print("[steo_price] %s 下没有 steo_*.pdf" % RAW_DIR)
        return None
    vintages, brent, wti = [], {}, {}
    for f in files:
        m = FILE_VINTAGE.match(os.path.basename(f))
        if not m:
            continue
        vint = "20%s-%s" % (m.group(2), MONTHS[m.group(1).lower()])
        doc = fitz.open(f)
        rec = {}
        for title, tag in SERIES:
            rec[tag] = _extract_series(doc,title,int(vint[:4]))
        doc.close()
        if rec["brent"] is None or rec["wti"] is None:
            raise ValueError("STEO Table 2 年度栏需人工核对 "+vint)
        vintages.append(vint)
        brent[vint] = rec["brent"]
        wti[vint] = rec["wti"]
    if not vintages:
        return None
    if os.path.exists(OUT_JSON):
        with open(OUT_JSON,encoding="utf8") as fh:
            old=json.load(fh)
        brent={**old["brent"],**brent}
        wti={**old["wti"],**wti}
    order = sorted(brent)
    if set(wti)!=set(brent):
        raise ValueError("STEO 期次不一致")
    return {
        "vintages": order,
        "brent": {k: brent[k] for k in order},
        "wti": {k: wti[k] for k in order},
        "source": ("数据：取自 EIA《STEO》「Table 2. Energy Prices」Crude Oil (dollars per barrel) 段的 "
                   "Brent Spot Average / West Texas Intermediate Spot Average 行。"),
        "meta": {
            "extractedFrom": "%d 期 STEO PDF（%s ~ %s）" % (len(order), order[0], order[-1]),
            "frequency": "月度发布（比 IMF WEO 的季度更细）",
            "latest": order[-1],
            "quarterKeys": columns(int(order[-1][:4]))[0],
            "口径": ("EIA = Brent 现货（单一品种）；IMF WEO = Brent+Dubai+WTI 三品种简单平均。"
                     "两者差 1~14 美元，横向对照时不可直接混线，只能比修订路径。"),
            "note": ("⚠️ 2025Q1–2026Q2 在多数期次里已是历史值（各期 PDF 的 Historical 边界不同），"
                     "把它当'预测'读会高估机构的先见之明；只有 forecast 段才是真预测。"),
        },
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--quiet", action="store_true")
    args = ap.parse_args()

    data = extract_all(quiet=args.quiet)
    if not data:
        sys.exit(1)

    os.makedirs(paths.DATA_PROCESSED, exist_ok=True)
    with open(OUT_JSON, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, indent=1)

    if args.quiet:
        return
    v = data["vintages"]
    print("[steo_price] 期次 %d 个：%s ~ %s" % (len(v), v[0], v[-1]))
    print("[steo_price] 最近一期年度栏", {k:x for k,x in data["brent"][v[-1]].items() if k.startswith("Y")})
    print("[steo_price] 已写出 %s" % OUT_JSON)


if __name__ == "__main__":
    main()
