"""Offline contract, calendar, cache and spread checks. Run with python -m tools.verify_geo_sources."""
from unittest.mock import patch
from src import dataio
from src.fetch.geo import brent_term as term, cftc_cot as cot


def check():
    header = ("report_date_as_yyyy_mm_dd,cftc_contract_market_code,market_and_exchange_names,"
              "m_money_positions_long_all,m_money_positions_short_all\n")
    name = "BRENT LAST DAY - NEW YORK MERCANTILE EXCHANGE"
    rows = cot.parse(header + f"2025-02-04,06765T,{name},52,0\n"
                     f"2025-02-11,06765T,{name},,21\n"
                     f"2025-02-18,06765T,{name},52,60\n"
                     f"2025-02-25,067651,{name},7,0\n"
                     "2025-03-04,06765T,ICE,3,2\n")
    assert len(rows) == 2 and rows["2025-02-18"]["net"] == -8
    net, saved = cot.snapshot(rows, "2025-02-12")
    assert net == {"2025-02-04": 52}
    with patch.object(cot.urllib.request, "urlopen", side_effect=TimeoutError()):
        cache, meta = cot.fetch_with_status("2025-03-01", saved)
        assert cache == net and meta["fallback"] and "TimeoutError" in meta["error"]
        assert not cot.fetch_with_status("2025-03-01", {**saved, "code": "other"})[0]
    months = {(2027, 1): {"2025-12-01": 80}}
    assert term._resolve_month((2026, 12), months) == (2027, 1)
    assert term._resolve_month((2026, 11), months) is None
    assert term._resolve_month((2027, 1), months) == (2027, 1)
    s = dataio.load_data()
    for d, r in s["brentCotMeta"]["records"].items():
        assert r["long"] - r["short"] == r["net"]
        assert d <= s["dates"][-1]
    for d, r in s["brentTermMeta"]["records"].items():
        assert r["target"] == term._symbol(*term._target_forward_month(d))
        assert r["substitute"] == (r["contract"] != r["target"])
    print("PASS NYMEX contract, missing legs, cutoff, fallback, rollover and stored observations")


if __name__ == "__main__":
    check()
