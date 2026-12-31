"""从 ANP 开放数据抓取「按油区月产量」，反推中国海油在巴西 Búzios 的权益产量。

数据源：ANP「Produção por Zona」月度 CSV（井-油区级，月均日产，单位 m³/d）
  https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/.../producao-por-zona/

三个必须先弄清的口径问题（否则一定算错）：

  1. **Búzios 在 ANP 登记为两个油田代码**，两个代码合计才等于 ANP 公报的「Búzios 油田产量」：
       BÚZIOS     (4598) 合同 C_Onerosa_2010（权利转让区）—— 巴西国油 100%
       BÚZIOS_ECO (4827) 合同 Búzios_EXC（2020 年 surplus 招标）—— 巴西国油 85%、CNOOC 10%、CNODC 5%
     只取其一，会低估 26%（漏掉权利转让区）或 74%（漏掉 surplus 区）。

  2. **公司口径的 7.34% 是一体化开发项目权益**，等于 10% × 73.4%（单元化后 ECO 合同占全油田的比例），
     不是 ECO 区块的 10%。两种算法互为验证：
       合同权益法 = 10% × BÚZIOS_ECO 产量
       一体化权益法 = 7.34% × (BÚZIOS + BÚZIOS_ECO) 产量

  3. **单位**：1 m³ = 6.2898 bbl；天然气列单位为「千 m³/日」。

数据质量闸门：ANP 的分区文件并非每月都完整。2025-01~05 的文件全国合计仅约 115 千桶/日
（真实值约 3,700），按每口井对比只有正常值的 1/19~1/34，属源文件残缺，不可用。
本脚本以「全国油产量 ≥ 3,000 千桶/日」为闸门自动剔除，并记录到「数据质量」表。

数据滞后：ANP 约滞后 2 个月发布。

运行： python src/fetch_anp.py [--from 2025-01] [--to 2026-08] [--keep-raw]
"""
import argparse
import csv
import io
import time
import urllib.request

from openpyxl.styles import PatternFill

from anp_workbook import merge, sheet, update
import paths

BASE = ("https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/arquivos/"
        "arquivos-fase-de-desenvolvimento-e-producao/producao-por-zona")
RAW = paths.DATA / "anp" / "_raw"
OUT_CSV = paths.DATA / "anp" / "buzios_monthly.csv"
OUT_XLSX = paths.DATA / "04_巴西反推.xlsx"

M3_TO_BBL = 6.2898
FIELDS = ("BÚZIOS", "BÚZIOS_ECO")
CNOOC_ECO_SHARE = 0.10      # 合同权益：BÚZIOS_ECO 区块内 10%
CNOOC_UNIT_SHARE = 0.0734   # 公司口径：一体化开发项目 7.34%
UNIT_RATIO = 0.734          # 由 7.34% / 10% 反推的单元化比例
NATIONAL_GATE = 3000        # 全国油产量下限（千桶/日），低于此判为源文件残缺

BAD_FILL = PatternFill("solid", fgColor="FFF6E5")


def month_list(start, end):
    y, m = map(int, start.split("-"))
    ey, em = map(int, end.split("-"))
    out = []
    while (y, m) <= (ey, em):
        out.append((y, m))
        m += 1
        if m > 12:
            y, m = y + 1, 1
    return out


def url_for(y, m):
    # 2026-03 的官方文件名缺字母 d，原样使用
    if (y, m) == (2026, 3):
        return f"{BASE}/Produo_Zona_032026.csv"
    return f"{BASE}/producao_zona_{m:02d}-{y}.csv"


def download(url, dest, retries=3):
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=120) as r:
                data = r.read()
            if len(data) < 10000:
                raise ValueError(f"响应过小（{len(data)} 字节）")
            dest.write_bytes(data)
            return len(data)
        except Exception:
            if i == retries - 1:
                raise
            time.sleep(2 + 2 * i)


def to_float(s):
    s = (s or "").strip().replace("\xa0", "")
    if not s:
        return 0.0
    return float(s.replace(".", "").replace(",", "."))


def parse_month(path):
    """返回 (oil{field: m3/d}, gas{field: km3/d}, wells{field: n}, national_m3d)。"""
    raw = path.read_bytes().decode("utf-8-sig", errors="replace")
    rdr = csv.DictReader(io.StringIO(raw))
    cols = rdr.fieldnames or []
    c_campo = next(c for c in cols if c.strip().upper() == "CAMPO")
    c_oil = next(c for c in cols if "LEO (M" in c.upper() or "PETR" in c.upper())
    c_gas = next(c for c in cols if "GÁS TOTAL" in c.upper() or "GAS TOTAL" in c.upper())
    c_well = next(c for c in cols if "POÇO" in c.upper() or "POCO" in c.upper())

    oil, gas, wells = {}, {}, {}
    national = 0.0
    for row in rdr:
        campo = (row[c_campo] or "").strip().upper()
        v_oil = to_float(row[c_oil])
        national += v_oil
        if campo not in FIELDS:
            continue
        oil[campo] = oil.get(campo, 0.0) + v_oil
        gas[campo] = gas.get(campo, 0.0) + to_float(row[c_gas])
        wells.setdefault(campo, set()).add(row[c_well])
    return oil, gas, {k: len(v) for k, v in wells.items()}, national


def collect(months, keep_raw):
    rows = []
    RAW.mkdir(parents=True, exist_ok=True)
    for (y, m) in months:
        tag = f"{y}-{m:02d}"
        dest = RAW / f"producao_zona_{m:02d}-{y}.csv"
        if not dest.exists() or dest.stat().st_size < 10000:
            size = download(url_for(y, m), dest)
            print(f"  {tag}  下载 {size/1e6:.1f} MB")
        oil, gas, wells, national = parse_month(dest)
        row = {
            "month": tag,
            "buz_kbd": oil.get("BÚZIOS", 0) * M3_TO_BBL / 1000,
            "eco_kbd": oil.get("BÚZIOS_ECO", 0) * M3_TO_BBL / 1000,
            "tot_kbd": sum(oil.values()) * M3_TO_BBL / 1000,
            "gas_mm3d": sum(gas.values()) / 1000,
            "wells": sum(wells.values()),
            "national_kbd": national * M3_TO_BBL / 1000,
        }
        row["usable"] = row["national_kbd"] >= NATIONAL_GATE
        rows.append(row)
        flag = "" if row["usable"] else "  ✗ 源文件残缺，剔除"
        print(f"  {tag}  BÚZIOS {row['buz_kbd']:6.1f} + ECO {row['eco_kbd']:6.1f} = {row['tot_kbd']:7.1f} 千桶/日"
              f"  气 {row['gas_mm3d']:5.1f} 百万m³/日  全国 {row['national_kbd']:7.0f}{flag}")
        if not keep_raw:
            dest.unlink()
    return rows


def write_csv(rows):
    OUT_CSV.parent.mkdir(parents=True, exist_ok=True)
    with OUT_CSV.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["月份", "BÚZIOS(千桶/日)", "BÚZIOS_ECO(千桶/日)", "油田合计(千桶/日)",
                    "天然气(百万m³/日)", "投产井数", "全国产量(千桶/日)", "可用"])
        for r in rows:
            w.writerow([r["month"], f"{r['buz_kbd']:.1f}", f"{r['eco_kbd']:.1f}", f"{r['tot_kbd']:.1f}",
                        f"{r['gas_mm3d']:.1f}", r["wells"], f"{r['national_kbd']:.0f}",
                        "Y" if r["usable"] else "N"])


def write_xlsx(rows):
    if not any(r["usable"] for r in rows):
        raise ValueError("没有通过质量检查的月份，取消更新")
    update(OUT_XLSX, lambda wb: _merge_field(wb, rows), create=True)


def _merge_field(wb, rows):
    monthly = sheet(wb, "月度产量",
                    ["月份", "BÚZIOS(千桶/日)", "BÚZIOS_ECO(千桶/日)", "油田合计(千桶/日)",
                     "天然气(百万m³/日)", "投产井数", "合同权益法权益(千桶/日)", "一体化权益法权益(千桶/日)"],
                    [10, 18, 20, 18, 18, 10, 22, 24])
    quality = sheet(wb, "数据质量",
                    ["月份", "全国产量(千桶/日)", "Búzios 合计(千桶/日)", "可用", "说明"],
                    [10, 18, 20, 8, 40])
    values = []
    for r in rows:
        if not r["usable"]:
            continue
        if not (r["national_kbd"] >= NATIONAL_GATE and r["tot_kbd"] > 0):
            raise ValueError(f"{r['month']} 产量异常，取消更新")
        values.append([r["month"], round(r["buz_kbd"], 1), round(r["eco_kbd"], 1),
                       round(r["tot_kbd"], 1), round(r["gas_mm3d"], 1), r["wells"],
                       round(r["eco_kbd"] * CNOOC_ECO_SHARE, 1),
                       round(r["tot_kbd"] * CNOOC_UNIT_SHARE, 1)])
    valid = merge(monthly, values)
    checks = []
    for r in rows:
        if not r["usable"] and r["month"] in valid:
            print(f"{r['month']} 本次数据残缺，保留原产量及质量记录")
            continue
        note = "正常" if r["usable"] else "分区文件残缺，仅约 3% 口径，已剔除"
        checks.append([r["month"], round(r["national_kbd"]), round(r["tot_kbd"], 1),
                       "Y" if r["usable"] else "N", note])
    positions = merge(quality, checks)
    ws, columns = quality
    for record in checks:
        for c in columns:
            cell = ws.cell(positions[record[0]], c)
            if record[3] == "N":
                cell.fill = BAD_FILL
            elif cell.fill == BAD_FILL:
                cell.fill = PatternFill()

    params = sheet(wb, "参数与来源", ["参数", "取值", "来源与说明"], [16, 46, 58])
    merge(params, [
        ["数据源", "ANP Produção por Zona", "月度 CSV，井-油区级月均日产，滞后约 2 个月"],
        ["单位换算", "1 m³ = 6.2898 bbl", "国际标准换算系数"],
        ["BÚZIOS (4598)", "合同 C_Onerosa_2010，巴西国油 100%", "ANP 油田登记 extracao-campo-concessionarios.csv"],
        ["BÚZIOS_ECO (4827)", "合同 Búzios_EXC，巴西国油 85% / CNOOC 10% / CNODC 5%", "同上，2020 年 surplus 招标（EXC_CO_2020）"],
        ["一体化项目权益", "7.34%", "公司公告：CNOOC Petroleum Brasil 持 Búzios 一体化开发项目 7.34%"],
        ["单元化比例", "73.4%", "由 7.34% / 10% 反推，与 ECO 实际产量占比 73.9% 互为验证"],
        ["口径陷阱", "只算 ECO 会漏掉 26% 的油田产量", "权利转让区产量归属巴西国油，但单元化后按比例分享"],
        ["数据闸门", f"全国油产量 ≥ {NATIONAL_GATE} 千桶/日", "低于此值判为源文件残缺（2025-01~05）"],
    ], keep_existing=True)


DAYS = {1: 31, 2: 28, 3: 31, 4: 30, 5: 31, 6: 30, 7: 31, 8: 31, 9: 30, 10: 31, 11: 30, 12: 31}


def summarize(rows):
    good = [r for r in rows if r["usable"]]
    if not good:
        print("  无可用月份")
        return
    last = good[-1]
    print(f"\n  可用区间 {good[0]['month']} → {last['month']}（{len(good)} 个月）")
    print(f"  最新 {last['month']}：油田 {last['tot_kbd']:.0f} 千桶/日，"
          f"海油权益 {last['tot_kbd']*CNOOC_UNIT_SHARE:.1f} 千桶/日（合同法 {last['eco_kbd']*CNOOC_ECO_SHARE:.1f}）")

    cur_all = {r["month"][5:]: r for r in good if r["month"].startswith("2026-")}
    prv_all = {r["month"][5:]: r for r in good if r["month"].startswith("2025-")}
    overlap = sorted(set(cur_all) & set(prv_all))
    if overlap:
        cur_m = [cur_all[m] for m in overlap]
        prv_m = [prv_all[m] for m in overlap]
        a = sum(r["tot_kbd"] for r in cur_m) / len(cur_m)
        b = sum(r["tot_kbd"] for r in prv_m) / len(prv_m)
        print(f"  同月可比 {len(overlap)} 个月（{overlap[0]}–{overlap[-1]}）："
              f"油田 {a:.0f} vs {b:.0f} 千桶/日，同比 {(a/b-1)*100:+.1f}%")

    # 权益累计（按自然日）
    mm = 0.0
    for r in good:
        y, m = map(int, r["month"].split("-"))
        mm += r["tot_kbd"] * CNOOC_UNIT_SHARE * DAYS[m] / 1000
    print(f"  可用区间权益累计：{mm:.2f} 百万桶")
    c2026 = sum(r["tot_kbd"] * CNOOC_UNIT_SHARE * DAYS[int(r['month'].split('-')[1])] / 1000
                for r in good if r["month"].startswith("2026-"))
    print(f"  2026 年（{len([r for r in good if r['month'].startswith('2026-')])} 个月）权益累计：{c2026:.2f} 百万桶")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--from", dest="start", default="2025-01")
    ap.add_argument("--to", dest="end", default="2026-08")
    ap.add_argument("--keep-raw", action="store_true", help="保留原始 CSV（默认解析后删除）")
    a = ap.parse_args()

    months = month_list(a.start, a.end)
    print(f"抓取 ANP 按油区产量 {a.start} → {a.end}（{len(months)} 个月）")
    rows = collect(months, a.keep_raw)
    if not rows:
        raise SystemExit("未解析到任何月份")

    write_xlsx(rows)
    write_csv(rows)
    summarize(rows)
    print(f"\n  已写出 {OUT_CSV.relative_to(paths.ROOT)} 与 {OUT_XLSX.relative_to(paths.ROOT)}")


if __name__ == "__main__":
    main()
