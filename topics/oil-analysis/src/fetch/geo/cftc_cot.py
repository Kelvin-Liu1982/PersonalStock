"""NYMEX Brent Last Day, CFTC disaggregated futures only (Managed Money).
Report dates are positions-as-of dates. This feed does not supply release dates.
"""
import csv
from src.common.progress import emit
import datetime
import io
import urllib.parse
import urllib.request

API_BASE = "https://publicreporting.cftc.gov/resource/72hh-3qpy.csv"
CONTRACT_CODE = "06765T"
START_DATE = "2024-01-01"


def _build_url(start=START_DATE):
    return API_BASE + "?" + urllib.parse.urlencode({
        "$where": f"cftc_contract_market_code='{CONTRACT_CODE}' and report_date_as_yyyy_mm_dd >= '{start}'",
        "$order": "report_date_as_yyyy_mm_dd", "$limit": "5000"})


def parse(text, start=START_DATE):
    rows = {}
    for r in csv.DictReader(io.StringIO(text.lstrip("\ufeff"))):
        name = r.get("market_and_exchange_names") or ""
        if (r.get("cftc_contract_market_code") != CONTRACT_CODE or
                "BRENT" not in name or "NEW YORK MERCANTILE EXCHANGE" not in name):
            continue
        try:
            day = datetime.date.fromisoformat(r["report_date_as_yyyy_mm_dd"][:10]).isoformat()
            long = int(r["m_money_positions_long_all"])
            short = int(r["m_money_positions_short_all"])
        except (KeyError, TypeError, ValueError):
            continue  # A missing leg is not a reported zero.
        if day >= start and min(long, short) >= 0:
            rows[day] = dict(long=long, short=short, net=long-short)
    return rows


def snapshot(rows, end, previous=None, error=None):
    previous = previous or {}
    old = previous.get("records", {}) if previous.get("code") == CONTRACT_CODE else {}
    valid = {d: v for d, v in rows.items() if d <= end}
    saved = {d: v for d, v in old.items() if d <= end}
    fallback = not valid or max(valid) < max(saved, default="")
    records = dict(sorted({**saved, **valid}.items()))
    info = dict(code=CONTRACT_CODE, records=records, fallback=fallback,
                error=(error or ("返回期次滞后" if valid else "未返回有效双边持仓")) if fallback else None)
    return {d: v["net"] for d, v in records.items()}, info


def fetch_with_status(end, previous=None, start=START_DATE):
    error = None
    for url in (_build_url(start), API_BASE+"?cftc_contract_market_code="+CONTRACT_CODE+"&%24limit=5000"):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "oil-analysis/1.0"})
            with urllib.request.urlopen(req, timeout=20) as resp:
                rows = parse(resp.read().decode("utf-8-sig"), start)
            if any(d <= end for d in rows):
                return snapshot(rows, end, previous)
            error = "无有效报告或字段不匹配"
        except (OSError, ValueError, csv.Error) as exc:
            emit('CFTC 持仓',type(exc).__name__,'WARN')
            error = f"{type(exc).__name__} {getattr(exc, 'code', '')}".strip()
    print(f"  [cot] NYMEX {CONTRACT_CODE} 未更新：{error}")
    return snapshot({}, end, previous, error)


def fetch(start=None):
    return fetch_with_status(datetime.date.today().isoformat(), start=start or START_DATE)[0]
