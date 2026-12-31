"""健壮读取 xlsx：openpyxl 优先，样式异常时回退到原始 XML 解析（只取单元格值）。

背景（2026-09-15）：页面编辑器 / 在线表格工具写出的 xlsx 可能含 openpyxl 无法解析的
样式节点（如空 ``<fill/>``），``load_workbook`` 直接抛
``TypeError: expected <class 'openpyxl.styles.fills.Fill'>``。
构建只需要单元格值，故回退到 zip + ElementTree 直读 sheet XML。

对外只暴露 ``read_workbook(path)``：

    sheets, source = read_workbook(path)
    # sheets: {sheet_name: [[v, ...], ...]}，v 为 str / float / None
    # source: "openpyxl" 或 "raw-xml"（便于日志排查）

注：回退通道不做日期/数字格式的还原（本项目数据均为纯数值与文本，无需）。
"""
import re
import zipfile
from xml.etree import ElementTree as ET

from openpyxl import load_workbook

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
RNS = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"


def _col_idx(ref):
    """单元格引用 'C7' → 列序号 2（0 基）。"""
    m = re.match(r"([A-Z]+)", ref or "")
    if not m:
        return 0
    n = 0
    for ch in m.group(1):
        n = n * 26 + (ord(ch) - 64)
    return n - 1


def _cell_value(c, shared):
    t = c.get("t")
    v = c.find(NS + "v")
    isel = c.find(NS + "is")
    if t == "s" and v is not None:
        try:
            return shared[int(v.text)]
        except (ValueError, IndexError):
            return None
    if t == "inlineStr" and isel is not None:
        return "".join(x.text or "" for x in isel.iter(NS + "t"))
    if v is None:
        return None
    if t in (None, "n"):
        try:
            f = float(v.text)
            return int(f) if f.is_integer() else f
        except (TypeError, ValueError):
            return v.text
    return v.text


def _raw_rows(zf, sheet_path, shared):
    root = ET.fromstring(zf.read(sheet_path))
    rows = []
    for row in root.iter(NS + "row"):
        cells, maxi = {}, -1
        for c in row.findall(NS + "c"):
            i = _col_idx(c.get("r"))
            cells[i] = _cell_value(c, shared)
            if i > maxi:
                maxi = i
        rows.append([cells.get(i) for i in range(maxi + 1)] if maxi >= 0 else [])
    return rows


def _read_raw(path):
    zf = zipfile.ZipFile(path)
    names = zf.namelist()

    shared = []
    if "xl/sharedStrings.xml" in names:
        sroot = ET.fromstring(zf.read("xl/sharedStrings.xml"))
        for si in sroot.findall(NS + "si"):
            shared.append("".join(t.text or "" for t in si.iter(NS + "t")))

    wbx = ET.fromstring(zf.read("xl/workbook.xml"))
    rid2t = {}
    if "xl/_rels/workbook.xml.rels" in names:
        rels = ET.fromstring(zf.read("xl/_rels/workbook.xml.rels"))
        rid2t = {r.get("Id"): r.get("Target") for r in rels}

    out = {}
    for sh in wbx.iter(NS + "sheet"):
        name = sh.get("name")
        tgt = rid2t.get(sh.get(RNS), "")
        tgt = tgt.lstrip("/")
        if not tgt.startswith("xl/"):
            tgt = "xl/" + tgt
        if tgt not in names:                      # 兼容 Target 带 "xl/worksheets/"
            cand = "xl/worksheets/" + tgt.rsplit("/", 1)[-1]
            tgt = cand if cand in names else tgt
        out[name] = _raw_rows(zf, tgt, shared)
    return out


def read_workbook(path):
    """返回 (sheets, source)。sheets 为 {表名: 行列表}，行是值的 list。"""
    try:
        wb = load_workbook(path, data_only=True)
        sheets = {n: [list(r) for r in wb[n].iter_rows(values_only=True)]
                  for n in wb.sheetnames}
        wb.close()
        return sheets, "openpyxl"
    except Exception:
        return _read_raw(str(path)), "raw-xml"
