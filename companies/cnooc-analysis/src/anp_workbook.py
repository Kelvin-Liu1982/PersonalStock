"""04 工作簿的增量更新和安全落盘。"""
import re
import shutil
from datetime import datetime
from pathlib import Path
from tempfile import NamedTemporaryFile

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter


def sheet(wb, title, header, widths, freeze="A2"):
    if title not in wb.sheetnames:
        ws = wb.create_sheet(title)
        ws.append(header)
        for cell, width in zip(ws[1], widths):
            cell.font = Font(bold=True, size=10)
            cell.fill = PatternFill("solid", fgColor="EDF1F5")
            cell.alignment = Alignment(vertical="center")
            ws.column_dimensions[get_column_letter(cell.column)].width = width
        ws.freeze_panes = freeze
    ws = wb[title]
    names = [c.value for c in ws[1]]
    if any(names.count(key) != 1 for key in header):
        raise ValueError(f"{title} 表头缺失或重复，取消更新")
    return ws, [names.index(key) + 1 for key in header]


def merge(target, rows, *, keep_existing=False):
    """按月份或参数名合并。已有行只写指定列，其他列和工作表不动。"""
    ws, columns = target
    monthly = ws.cell(1, columns[0]).value == "月份"
    index = {}
    for i in range(2, ws.max_row + 1):
        key = ws.cell(i, columns[0]).value
        if key is None and all(c.value is None for c in ws[i]):
            continue
        if key is None or key in index:
            raise ValueError(f"{ws.title} 第 {i} 行键为空或重复")
        index[key] = i
    if monthly:
        for key in list(index) + [r[0] for r in rows]:
            if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", str(key)):
                raise ValueError(f"{ws.title} 月份异常：{key}")
        if list(index) != sorted(index):
            raise ValueError(f"{ws.title} 月份未按升序排列")
    seen = set()
    for row in rows:
        key = row[0]
        if key in seen or len(row) != len(columns):
            raise ValueError(f"{ws.title} 输入重复或列数错误：{key}")
        seen.add(key)
        if key in index:
            i = index[key]
            if keep_existing:
                if any(ws.cell(i, c).value != v for c, v in zip(columns, row)):
                    print(f"保留已有记录：{ws.title} {key}（与输入不同）")
                continue
        else:
            i = ws.max_row + 1
            if monthly:
                later = [pos for month, pos in index.items() if month > key]
                if later:
                    i = min(later)
                    ws.insert_rows(i)
                    index = {k: pos + (pos >= i) for k, pos in index.items()}
                ws.cell(i, columns[0]).number_format = "@"
            index[key] = i
        for c, v in zip(columns, row):
            ws.cell(i, c).value = None if v == "" else v
    return index


def _values(wb):
    return {ws.title: list(ws.values) for ws in wb}


def update(path, edit, *, create=False):
    """编辑失败、保存失败、复读不一致或原文件被其他程序修改时不替换。"""
    original = path.read_bytes() if path.exists() else None
    if original is None and create:
        wb = Workbook()
        wb.remove(wb.active)
    else:
        wb = load_workbook(path)
    before = _values(wb)
    edit(wb)
    expected = _values(wb)
    if before == expected:
        print("内容无变化，未写入工作簿")
        return
    if any(name not in expected or len(expected[name]) < len(rows)
           for name, rows in before.items()):
        raise ValueError("工作表或历史行数减少，取消更新")
    with NamedTemporaryFile(dir=path.parent, suffix=".xlsx", delete=False) as f:
        tmp = Path(f.name)
    try:
        wb.save(tmp)
        check = load_workbook(tmp)
        try:
            if _values(check) != expected:
                raise ValueError("工作簿复读校验失败，取消更新")
        finally:
            check.close()
        if (path.read_bytes() if path.exists() else None) != original:
            raise RuntimeError("原工作簿已被修改，取消更新")
        if original is not None:
            backup = path.with_name(f"_bak-{datetime.now():%Y%m%d-%H%M%S-%f}-{path.name}")
            shutil.copy2(path, backup)
            shutil.copymode(path, tmp)
            print(f"已备份：{backup.name}")
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)
