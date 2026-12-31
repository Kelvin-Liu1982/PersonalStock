"""一次性拆分脚本：主表 → 按核心维度拆分的多文件数据源。

拆分结果（即当前唯一事实来源）：
    data/00_总览.xlsx                 元信息 / 顶栏 / HERO / 数据源
    data/01_供需格局与装机容量.xlsx      _维度信息 / _指标现值 / 每个指标一个 sheet
    data/02_政策与监管环境.xlsx
    ...（维度序号与名称取自主表「维度」sheet）

每个「数据 sheet」表示一个指标，采用长表（年份/月份为行，数值为列）：
    第 1 行：指标 | 单位 | 口径 | 频率        ← 元数据表头
    第 2 行：<名称> | <单位> | <口径> | <频率>  ← 元数据值
    第 3 行：（空行）
    第 4 行：年份 | 数值     （月度序列为「月份」，其他为「期次」）
    第 5 行起：2020 | 7.51 、2021 | 8.31 …

build_html.py 通过「首列为 年份/月份/期次 的那一行」定位数据表头，其下逐行读取。

用法：
    <venv>/bin/python src/split_data.py [主表路径]
默认取 data/_archive/electricity_dashboard.xlsx（归档主表），也可用参数指定。
"""
import re
import sys
from pathlib import Path

from openpyxl import Workbook, load_workbook

sys.path.insert(0, str(Path(__file__).resolve().parent))
from paths import DATA, XLSX

META_COLS = ["指标", "单位", "口径", "频率"]
_INVALID = r'[]:*?/\\'


def _rows(ws, skip=1):
    for i, row in enumerate(ws.iter_rows(values_only=True)):
        if i < skip:
            continue
        yield row


def _num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def sheet_name(raw, used):
    """Excel 工作表名：去掉非法字符、限长 31、去重。"""
    name = re.sub(r'[\[\]\:\*\?\/\\]', '', str(raw or "")).strip() or "sheet"
    name = name[:31]
    base, i = name, 2
    while name in used:
        suf = "_%d" % i
        name = base[:31 - len(suf)] + suf
        i += 1
    used.add(name)
    return name


def freq_of(labels):
    """由期次标签推断频率：年度 / 月度 / 期次。"""
    ls = [str(x) for x in labels if x is not None]
    if not ls:
        return "期次"
    if all(re.fullmatch(r'\d{4}(H[12])?', x) for x in ls):
        return "年度"
    if all(re.fullmatch(r'\d{1,2}月', x) for x in ls):
        return "月度"
    return "期次"


def period_header(labels):
    """期次列的表头名：年度→年份，月度→月份，其他→期次。"""
    f = freq_of(labels)
    return {"年度": "年份", "月度": "月份"}.get(f, "期次")


def _long_sheet(wb, name, used, ind_name, unit, caliber, labels, values):
    """写一个长表数据 sheet：元数据两行 + 空行 + 期次/数值 逐行（年份为行）。"""
    ws = wb.create_sheet(sheet_name(name, used))
    ws.append(META_COLS)
    ws.append([ind_name, unit, caliber, freq_of(labels)])
    ws.append([])
    ws.append([period_header(labels), "数值"])
    for lbl, v in zip(labels, values):
        ws.append([lbl, v])


def _kv_sheet(wb, name, used, header, rows):
    ws = wb.create_sheet(sheet_name(name, used))
    ws.append(header)
    for r in rows:
        ws.append(list(r))
    return ws


def _source():
    """主表来源：命令行参数 > data/_archive/ 归档主表 > data/ 根主表。"""
    if len(sys.argv) > 1:
        p = Path(sys.argv[1])
        if not p.exists():
            raise SystemExit(f"[split] 指定的主表不存在：{p}")
        return p
    archived = DATA / "_archive" / XLSX.name
    return archived if archived.exists() else XLSX


def main():
    src = _source()
    if not src.exists():
        raise SystemExit(f"[split] 主表不存在：{src}"
                         f"（可用 `python src/split_data.py <路径>` 指定）")
    print(f"[split] 来源主表：{src}")
    wb = load_workbook(src, data_only=True)

    # ── 读主表 ─────────────────────────────────────────
    meta = {}
    for r in _rows(wb["元信息"]):
        if r[0] is not None:
            meta[str(r[0])] = r[1]

    ticker = [list(r) for r in _rows(wb["顶栏"]) if r[0] is not None]

    hero_labels, hero_pts = [], []
    for r in _rows(wb["HERO"]):
        if r[0] is None:
            continue
        hero_labels.append(str(r[0]))
        hero_pts.append(_num(r[1]))

    notes = [list(r) for r in _rows(wb["数据源"]) if r[0] is not None]

    dims_meta = {}
    for r in _rows(wb["维度"]):
        if r[0] is None:
            continue
        n = int(r[0])
        dims_meta[n] = {"n": n, "t": r[1], "focus": r[2]}

    # 维度图表：序号, 图表名, 单位, 口径, 期次, 数值
    charts = {}
    order = {}
    for r in _rows(wb["维度图表"]):
        if r[0] is None:
            continue
        n = int(r[0])
        key = (n, str(r[1]))
        if key not in charts:
            charts[key] = {"name": str(r[1]), "unit": r[2] or "",
                           "caliber": r[3] or "", "labels": [], "pts": []}
            order.setdefault(n, []).append(key)
        charts[key]["labels"].append(str(r[4]))
        charts[key]["pts"].append(_num(r[5]))

    dim_rows = {}
    for r in _rows(wb["维度指标"]):
        if r[0] is None:
            continue
        dim_rows.setdefault(int(r[0]), []).append([r[1], r[2], int(r[3] or 0)])

    # ── 写 00_总览.xlsx ────────────────────────────────
    out = Workbook()
    out.remove(out.active)
    used = set()

    _kv_sheet(out, "元信息", used, ["键", "值"],
              [[k, v] for k, v in meta.items()])

    ws = out.create_sheet(sheet_name("顶栏", used))
    ws.append(["指标", "数值", "单位", "变动", "方向", "数据源", "观测日"])
    for r in ticker:
        ws.append(r)

    hero_name = str(meta.get("hero_title", "全社会用电量")).split("（")[0]
    _long_sheet(out, "HERO", used, hero_name, "万亿kWh", "官方",
                hero_labels, hero_pts)

    _kv_sheet(out, "数据源", used, ["字段", "口径与来源"], notes)

    f0 = DATA / "00_总览.xlsx"
    out.save(f0)
    print(f"[split] {f0.name}  sheets={out.sheetnames}")

    # ── 写每个维度文件 ─────────────────────────────────
    total_sheets = 0
    for n in sorted(dims_meta):
        d = dims_meta[n]
        wb2 = Workbook()
        wb2.remove(wb2.active)
        used2 = set()

        _kv_sheet(wb2, "_维度信息", used2, ["字段", "值"], [
            ["序号", n],
            ["维度名称", d["t"]],
            ["分析重点", d["focus"]],
        ])

        _kv_sheet(wb2, "_指标现值", used2, ["指标", "现值", "最高频"],
                  dim_rows.get(n, []))

        for key in order.get(n, []):
            c = charts[key]
            _long_sheet(wb2, c["name"], used2, c["name"], c["unit"],
                        c["caliber"], c["labels"], c["pts"])

        fn = DATA / ("%02d_%s.xlsx" % (n, d["t"]))
        wb2.save(fn)
        total_sheets += len(wb2.sheetnames)
        print(f"[split] {fn.name}  sheets={len(wb2.sheetnames)}  "
              f"数据指标={len(order.get(n, []))}")

    print(f"[split] 完成：7 个文件，共 {total_sheets + len(out.sheetnames)} 个 sheet")


if __name__ == "__main__":
    main()
