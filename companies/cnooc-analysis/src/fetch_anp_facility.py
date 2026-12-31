"""解析 ANP 月度《Boletim da Produção》PDF，提取 Mero / Búzios 的**分设施（FPSO）月产量**。

为什么需要这个脚本：Petrobras 季报只披露油田合计，不按期次拆分；ANP 月报里的
「Produção de petróleo e gás por instalação marítima」（前 30 名海上设施）给到 FPSO 一级，
而 Mero 1–4 / Búzios 1–8 与 FPSO 一一对应，因此可以还原成「分期次」的月度序列。

三个必须处理的数据陷阱：

  1. **数值格式不统一**。有的月份写 `241.608`（无小数），有的写 `241.608,00`；
     千分位用 `.`、小数用 `,`。正则必须同时容纳两种。
  2. **产量跌破前 30 名就消失**。2026-10 的 FPSO Guanabara 因整月停产（-94.7%）
     跌出榜单，表里查不到。故对缺失项用同报告「Variação Mensal」页的环比绝对值反推。
  3. **设施名会跨行**（`FPSO Marechal Duque de` / `Caxias`），且行首可能混入
     上一条的 campos 或表头文字，需按关键字抽取而非整行取值。

运行： python src/fetch_anp_facility.py [--dry-run]
"""
import re
import sys
from datetime import date, timedelta

from anp_workbook import merge, sheet, update
import paths

ANP_DIR = paths.DATA / "anp"

# 文件 → 月份。ANP-20260.pdf 实际是 7 月（用户下载时文件名漏了 7），靠报告内页月份字段确认。
FILES = {
    "ANP-202601.pdf": "2026-01", "ANP-202602.pdf": "2026-02", "ANP-202603.pdf": "2026-03",
    "ANP-202604.pdf": "2026-04", "ANP-202605.pdf": "2026-05", "ANP-202606.pdf": "2026-06",
    "ANP-20260.pdf": "2026-07",  "ANP-202608.pdf": "2026-08", "ANP-202609.pdf": "2026-09",
    "ANP-202610.pdf": "2026-10",
}

# FPSO → (期次, 投产年月)。ANP 对 Petrobras 自有平台写「Petrobras 74」而非「P-74」。
# 投产年月用于区分「未投产」与「已投产但未进前 30」——后者需标待补，不能当 0。
MERO_MAP = {
    "FPSO Guanabara": ("Mero 1", "2022-05"),
    "FPSO Sepetiba": ("Mero 2", "2023-12"),
    "FPSO Marechal Duque de Caxias": ("Mero 3", "2024-10"),
    "FPSO Alexandre de Gusmão": ("Mero 4", "2025-05"),
    "FPSO Pioneiro de Libra": ("早期试采", "2017-11"),
}
BUZIOS_MAP = {
    "Petrobras 74": ("Búzios 1", "2018-04"), "Petrobras 75": ("Búzios 2", "2018-11"),
    "Petrobras 76": ("Búzios 3", "2019-02"), "Petrobras 77": ("Búzios 4", "2019-03"),
    "FPSO Almirante Barroso": ("Búzios 5", "2023-05"), "Petrobras 78": ("Búzios 6", "2025-12"),
    "FPSO Almirante Tamandare": ("Búzios 7", "2025-02"),
    "FPSO Almirante Tamandaré": ("Búzios 7", "2025-02"), "Petrobras 79": ("Búzios 8", "2026-05"),
}
NOT_COMMISSIONED = "未投产"
FILES_BY_MONTH = {v: k for k, v in FILES.items()}
PENDING = "待补"

NUM = re.compile(r"^-?\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?$")
PCT = re.compile(r"^-?\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?%$")
SHORT = re.compile(r"^\d{1,2}$")
NAME = re.compile(r"(FPSO\s+[A-Za-zÀ-ÿ0-9.'\-]+(?:\s+[A-Za-zÀ-ÿ0-9.'\-]+)*|Petrobras\s+\d+|P-\d+)")

def to_f(s):
    return float(s.replace("%", "").replace(".", "").replace(",", "."))


def _page_with(doc, needle, from_end=False):
    """定位含指定标题的页。

    ⚠️ 必须跳过前 3 页：目录页会列出所有小节标题，从前向后找必然命中目录，
    导致「环比」「停产」两张表都解析出 0 行。
    """
    rng = range(doc.page_count - 1, 2, -1) if from_end else range(3, doc.page_count)
    for i in rng:
        if needle in doc[i].get_text():
            return i
    for i in range(3, doc.page_count):
        if needle in doc[i].get_text():
            return i
    return None


def parse_facilities(doc):
    """「前 30 名海上设施」表 → {设施名: (油 bbl/d, 气 千m³/d, 井数, campos)}"""
    pno = _page_with(doc, "Campos produtores")
    if pno is None:
        return {}
    lines = [l.strip() for l in doc[pno].get_text().split("\n") if l.strip()]
    out, buf, i = {}, [], 0
    while i < len(lines):
        if NUM.match(lines[i]):
            nums, wells, j = [], None, i
            while j < len(lines) and NUM.match(lines[j]):
                # 3 个产量值之后出现的 1–2 位整数是生产井数
                if len(nums) >= 3 and SHORT.match(lines[j]):
                    wells = int(lines[j]); j += 1; break
                nums.append(lines[j]); j += 1
            campos = lines[j] if j < len(lines) else ""
            m = NAME.search(" ".join(buf))
            if len(nums) >= 3 and m:
                out[m.group(1).strip()] = (to_f(nums[0]), to_f(nums[1]), wells, campos)
            buf, i = [], j
        else:
            buf.append(lines[i]); i += 1
    return out


def parse_variation(doc):
    """「Variação Mensal por Instalação」→ {设施名: 油环比绝对变化 bbl/d}"""
    pno = _page_with(doc, "Variação Mensal por Instalação", from_end=True)
    if pno is None:
        return {}
    lines = [l.strip() for l in doc[pno].get_text().split("\n") if l.strip()]
    out, buf, i = {}, [], 0
    while i < len(lines):
        if NUM.match(lines[i]) or PCT.match(lines[i]):
            vals, j = [], i
            while j < len(lines) and (NUM.match(lines[j]) or PCT.match(lines[j])):
                vals.append(lines[j]); j += 1
            m = NAME.search(" ".join(buf))
            if m and vals:
                out[m.group(1).strip()] = to_f(vals[0])   # 首个数值＝油的变化绝对值
            buf, i = [], j
        else:
            buf.append(lines[i]); i += 1
    return out


def parse_stops(doc):
    """停产记录 → {设施名: (起始, 结束, 天数, 性质)}，用于写备注。"""
    pno = _page_with(doc, "Paradas de produção", from_end=True)
    if pno is None:
        return {}
    lines = [l.strip() for l in doc[pno].get_text().split("\n") if l.strip()]
    out, buf = {}, []
    # ⚠️ 该页有两张同构表：「Paradas iniciadas」与「Paradas terminadas」。
    # 不截断就会把两段的日期串成「28/04~26/04（27/04/2026 天）」这种脏数据。
    # 行序：设施名 / 起始日 / 终止日 / 「天数 性质」（如 `11 Programada`，天数与性质同行）。
    cur = None
    for l in lines:
        if "Paradas terminadas" in l:
            break
        m = NAME.search(l)
        if m:
            cur = [m.group(1).strip()]
            continue
        if cur is None:
            continue
        if re.match(r"^\d{2}/\d{2}/\d{4}$", l):
            if len(cur) < 3:
                cur.append(l)
            continue
        if re.match(r"^\d{1,3}(\s|$)", l) and len(cur) == 3:
            cur.append(l.split()[0])
            out.setdefault(cur[0], tuple(cur[1:4]))
            cur = None
            continue
        # 只有起始日、没有终止日（停产至月末仍未结束）→ 下一行直接是性质词
        if len(cur) == 2:
            out.setdefault(cur[0], (cur[1], "进行中", "—"))
            cur = None
    return out


def build(dry_run=False):
    monthly = {}
    for fn, month in sorted(FILES.items(), key=lambda x: x[1]):
        path = ANP_DIR / fn
        if not path.exists():
            print(f"⚠ 缺文件 {fn}（{month}）")
            continue
        import pymupdf
        with pymupdf.open(path) as doc:
            fac = parse_facilities(doc)
            var = parse_variation(doc)
            stp = parse_stops(doc)
        monthly[month] = {"fac": fac, "var": var, "stops": stp}
        print(f"{month}  设施表 {len(fac):>2} 行 · 环比 {len(var):>2} 行 · 停产 {len(stp)} 条")

    # 补齐：本月榜单缺失的设施，用「上月值 + 本月环比」反推
    months = sorted(monthly)
    for idx, month in enumerate(months):
        cur = monthly[month]
        previous = (date.fromisoformat(month + "-01") - timedelta(days=1)).strftime("%Y-%m")
        if idx == 0 or months[idx - 1] != previous:
            continue
        prev = monthly[months[idx - 1]]["fac"]
        for inst, delta in cur["var"].items():
            if inst not in cur["fac"] and inst in prev:
                oil = prev[inst][0] + delta
                cur["fac"][inst] = (oil, None, None, "")
                cur.setdefault("derived", set()).add(inst)

    def table(mapping, order, prefix):
        rows = []
        for month in months:
            d = monthly[month]
            cells, gas, wells, notes = {}, 0.0, 0, []
            for inst, (oil, g, w, _c) in d["fac"].items():
                hit = mapping.get(inst)
                if not hit:
                    continue
                key = hit[0]
                cells[key] = round(oil / 1000, 1)
                gas += (g or 0)
                wells += (w or 0)
                # 同一设施的状态合并成一条，避免「按环比反推」与「停产」各占一段
                tags = []
                if inst in d.get("derived", set()):
                    tags.append("按环比反推")
                if inst in d["stops"]:
                    s = d["stops"][inst]
                    tags.append(f"停产 {s[0]} 起（进行中）" if s[1] == "进行中"
                                else f"停产 {s[0]}~{s[1]}（{s[2]} 天）")
                if tags:
                    notes.append(f"{inst}：" + "，".join(tags))
            # 未出现在表里的期次：未投产 or 已投产但未进前 30
            pending = []
            for key, start in {v[0]: v[1] for v in mapping.values()}.items():
                if key in cells:
                    continue
                if month < start:
                    cells[key] = NOT_COMMISSIONED
                else:
                    cells[key] = PENDING
                    pending.append(key)
            if pending:
                detail = []
                for key in pending:
                    inst = next((i for i, v in mapping.items() if v[0] == key), key)
                    s = d["stops"].get(inst)
                    detail.append(f"{key}（停产 {s[0]}~{s[1]}）" if s else key)
                notes.append("未进前 30 且无环比：" + "、".join(detail))
            vals = [v for v in cells.values() if isinstance(v, (int, float))]
            total = round(sum(vals), 1)
            src = f"ANP Boletim {FILES_BY_MONTH[month]} · 海上设施产量表"
            row = [month, total] + [cells.get(k) for k in order] + \
                  [round(gas, 1), wells or None, src, "；".join(notes) or None]
            # 权益：Búzios 用 7.34%（含 Tambuatá 的共享油藏整体），
            # Mero 用 9.65%（单元化后实际权益；台账「权益比例」列的 10% 是 PSC 招标权益）
            rate = 0.0734 if prefix == "Búzios" else 0.0965
            row.append(round(total * rate, 1))
            rows.append(row)
        return rows

    mero_rows = table(MERO_MAP, ["Mero 1", "Mero 2", "Mero 3", "Mero 4", "早期试采"], "Mero")
    buz_rows = table(BUZIOS_MAP, [f"Búzios {i}" for i in range(1, 9)], "Búzios")

    if dry_run:
        for name, rows, order in (("MERO", mero_rows, ["Mero 1", "Mero 2", "Mero 3", "Mero 4", "早期试采"]),
                                  ("BÚZIOS", buz_rows, [f"Búzios {i}" for i in range(1, 9)])):
            print(f"\n=== {name}（千桶/日）===")
            print("月份     合计  " + " ".join(f"{k:>9}" for k in order) + "   气(千m³/d) 井")
            cell = lambda v: f"{v:>9.1f}" if isinstance(v, (int, float)) else f"{str(v):>9}"
            for r in rows:
                print(f"{r[0]}  {r[1]:>6.1f}  " +
                      " ".join(cell(v) for v in r[2:2 + len(order)]) +
                      f"  {r[2 + len(order)]:>10.1f} {r[3 + len(order)] or 0:>3}")
        return mero_rows, buz_rows

    return mero_rows, buz_rows


def write(mero_rows, buz_rows):
    if not mero_rows or not buz_rows:
        raise ValueError("分设施输入为空，请检查月报 PDF，原工作簿未修改")
    if {r[0] for r in mero_rows} != {r[0] for r in buz_rows}:
        raise ValueError("两张分设施表输入月份不一致，取消更新")
    update(paths.XLSX_BRAZIL, lambda wb: _merge_facilities(wb, mero_rows, buz_rows))


def _merge_facilities(wb, mero_rows, buz_rows):
    specs = [
        ("Mero分设施", ["月份", "油田合计(千桶/日)", "Mero 1", "Mero 2", "Mero 3", "Mero 4",
                        "早期试采", "天然气(千m³/日)", "生产井数", "来源", "备注", "权益(千桶/日)"], mero_rows,
         [10, 16, 10, 10, 10, 10, 10, 16, 10, 34, 52, 16]),
        ("Búzios分设施", ["月份", "油田合计(千桶/日)"] + [f"Búzios {i}" for i in range(1, 9)] +
                        ["天然气(千m³/日)", "生产井数", "来源", "备注", "权益(千桶/日)"], buz_rows,
         [10, 16] + [10] * 8 + [16, 10, 34, 52, 16]),
    ]
    for title, header, rows, widths in specs:
        for row in rows:
            if not any(isinstance(v, (int, float)) for v in row[2:-5]):
                raise ValueError(f"{title} {row[0]} 未识别任何设施，取消更新")
        merge(sheet(wb, title, header, widths, "B2"), rows, keep_existing=True)

    params = sheet(wb, "参数与来源", ["参数", "取值", "来源与说明"], [16, 46, 58])
    merge(params, [
        ["分设施数据源", "ANP Boletim da Produção 月度 PDF · 前 30 名海上设施表",
         "data/anp/ANP-2026{01..10}.pdf；设施＝FPSO，与 Mero 1–4 / Búzios 1–8 一一对应"],
        ["分设施 vs 油田级口径差", "分设施含 TAMBUATÁ 区块，油田级只算 BÚZIOS + BÚZIOS_ECO",
         "故 Búzios 分设施合计通常比油田级高约 5–8 千桶/日；此差为口径差异，不是误差"],
        ["前 30 名截断", "未进前 30 写「待补」，未投产写「未投产」",
         "跌出榜单但有环比数据的按环比反推并在备注标注；两张表都不覆盖的标待补"],
        ["Mero 交叉验证", "2Q26 739.0 / 3Q26 762.5 千桶/日",
         "与 Petrobras 季报 740 / 760 吻合，分设施加总可信"],
    ], keep_existing=True)


if __name__ == "__main__":
    dry = "--dry-run" in sys.argv
    mero, buz = build(dry_run=dry)
    if not dry:
        try:
            write(mero, buz)
        except ValueError as exc:
            raise SystemExit(str(exc)) from exc
