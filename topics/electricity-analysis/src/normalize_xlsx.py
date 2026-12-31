"""把 xlsx「原样重写」为 openpyxl 标准文件，可选删除指定列。

用途一（修文件）：页面编辑器写出的 xlsx 可能含 openpyxl 无法解析的样式节点
（空 ``<fill/>``），``load_workbook`` 直接抛 TypeError。本脚本用 ``xlsx_read`` 的
健壮通道读出全部单元格值，再用 openpyxl 重新落盘，得到干净可读的文件。
代价：仅保留值，单元格格式/数字格式会被重置（本项目的 xlsx 本就无复杂格式）。

用途二（删列）：``--drop "表名:列1,列2"`` 按数据表头名删除列（可重复传入）。
表头行 = 首列为 年份 / 月份 / 期次 的那一行。

用法：
    <venv>/bin/python src/normalize_xlsx.py <xlsx路径> [--drop "表名:列1,列2"] ...
备份：写盘前自动把原文件复制到 <原名>.bak-<时间戳>.xlsx
"""
import shutil
import sys
from datetime import datetime
from pathlib import Path

from openpyxl import Workbook

sys.path.insert(0, str(Path(__file__).resolve().parent))
from xlsx_read import read_workbook  # noqa: E402

PERIOD_HEADERS = ("期次", "年份", "月份")


def parse_args(argv):
    if not argv:
        raise SystemExit("用法：normalize_xlsx.py <xlsx路径> [--drop \"表名:列1,列2\"] ...")
    path = Path(argv[0])
    drops = {}
    i = 1
    while i < len(argv):
        if argv[i] == "--drop" and i + 1 < len(argv):
            spec = argv[i + 1]
            sheet, _, cols = spec.partition(":")
            drops.setdefault(sheet, set()).update(
                c.strip() for c in cols.replace("，", ",").split(",") if c.strip())
            i += 2
        else:
            raise SystemExit(f"无法识别的参数：{argv[i]}")
    return path, drops


def drop_columns(rows, cols):
    """按表头名删列；返回 (新rows, 实际删掉的列名)。"""
    head_idx = None
    for i, r in enumerate(rows):
        if r and str(r[0] or "").strip() in PERIOD_HEADERS:
            head_idx = i
            break
    if head_idx is None:
        return rows, []
    header = [str(x or "").strip() for x in rows[head_idx]]
    kill = [j for j, h in enumerate(header) if h in cols and j > 0]
    if not kill:
        return rows, []
    keep = [j for j in range(len(header)) if j not in kill]
    out = [[(r[j] if j < len(r) else None) for j in keep] for r in rows]
    return out, [header[j] for j in kill]


def main():
    path, drops = parse_args(sys.argv[1:])
    if not path.exists():
        raise SystemExit(f"[norm] 文件不存在：{path}")

    sheets, source = read_workbook(path)
    print(f"[norm] 读取 {path.name}（通道={source}）：{len(sheets)} 个 sheet")

    for sheet, cols in drops.items():
        if sheet not in sheets:
            raise SystemExit(f"[norm] 找不到 sheet：{sheet}（现有 {list(sheets)}）")
        before = len(sheets[sheet][0]) if sheets[sheet] else 0
        sheets[sheet], killed = drop_columns(sheets[sheet], cols)
        after = len(sheets[sheet][0]) if sheets[sheet] else 0
        print(f"[norm] {sheet}：删除列 {killed}（列数 {before} → {after}）")

    # 备份名以 _ 开头：build_html 的 glob 是 [0-9][0-9]_*.xlsx，
    # 若备份叫 01_xxx.bak.xlsx 会被当成维度文件重复读入。
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    bak = path.with_name(f"_bak-{path.stem}-{stamp}{path.suffix}")
    shutil.copy2(path, bak)
    print(f"[norm] 已备份 → {bak.name}")

    wb = Workbook()
    wb.remove(wb.active)
    for name, rows in sheets.items():
        ws = wb.create_sheet(name)
        for r in rows:
            ws.append(list(r))
    wb.save(path)
    print(f"[norm] 已重写 {path.name}：{len(sheets)} 个 sheet")


if __name__ == "__main__":
    main()
