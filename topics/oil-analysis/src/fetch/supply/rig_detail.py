"""Read one local WW Monthly vintage without changing the worldwide time series."""
from collections import defaultdict
import math
from pathlib import Path
from zipfile import BadZipFile

from src.paths import DATA_RAW_RIG


def parse_detail(sheet, through):
    rows = iter(sheet.values)
    fields = ("Region", "Country", "DrillFor", "Location", "Year", "Month", "Rig Count Value")
    for row in rows:
        header = {str(x).strip(): i for i, x in enumerate(row) if x}
        if all(k in header for k in fields):
            break
    else:
        return None
    has_status = "Rig Status" in header
    # (region, country) -> month -> oil/gas/other, followed by operating subsets.
    countries = defaultdict(dict)
    locations = defaultdict(lambda: defaultdict(float))
    totals = defaultdict(float)
    kinds = ["Oil", "Gas", "Miscellaneous"]
    for row in rows:
        region, country, kind, place, year, month, value = (row[header[k]] for k in fields)
        if not isinstance(year, int) or not isinstance(month, int) or value is None:
            continue
        date = f"{year:04}-{month:02}"
        if date > through:
            return None
        status = row[header["Rig Status"]] if has_status else None
        if has_status and status not in ("Operating Rigs", "Active Rigs"):
            raise ValueError(f"Unknown status {status}")
        value = float(value)
        if not 1 <= month <= 12 or not math.isfinite(value) or value < 0 or not region or not country:
            raise ValueError("Invalid monthly row")
        if region == "North America" and country in ("UNITED STATES", "CANADA"):
            region = country
        loc = str(place).strip().title()
        locations[date][loc] += value
        bucket = countries[region, country].setdefault(date, [0.] * (6 if has_status else 3))
        idx = kinds.index(kind)
        bucket[idx] += value
        if status == "Operating Rigs":
            bucket[3 + idx] += value
        totals[date] += value
    if not totals:
        return None
    months = sorted(totals)
    return dict(months=months, status=has_status, kinds=kinds,
                totals=[round(totals[m], 4) for m in months],
                locations=[{k: round(v, 4) for k,v in locations[m].items()} for m in months],
                countries=[dict(region=reg, name=name, values=[
                    [round(v, 4) for v in series[m]] if m in series else None for m in months])
                    for (reg, name), series in sorted(countries.items())])


def local_detail(months, world, directory=DATA_RAW_RIG):
    official = dict(zip(months, world))
    if not official:
        return None
    import openpyxl
    from openpyxl.utils.exceptions import InvalidFileException
    latest = max(official)
    best = None
    for path in sorted(Path(directory).glob("*.xlsx")):
        if path.name.startswith("~$"):
            continue
        try:
            book = openpyxl.load_workbook(path, read_only=True, data_only=True)
            try:
                if "WW Monthly" not in book.sheetnames:
                    continue
                detail = parse_detail(book["WW Monthly"], latest)
            finally:
                book.close()
            if not detail or detail["months"][-1] != latest:
                continue
            # The original dashboard rounds to one decimal. Do not splice older vintages.
            if any(official.get(m) is None or abs(official[m]-v) > 0.0501
                   for m,v in zip(detail["months"], detail["totals"])):
                print(f"[rig] {path.name}: 与全球合计不符，跳过明细")
                continue
            if best is None or detail["status"] > best["status"]:
                best = detail
        except (InvalidFileException, BadZipFile, OSError, ValueError, TypeError, IndexError, KeyError) as exc:
            print(f"[rig] {path.name}: {exc}")
    return best
