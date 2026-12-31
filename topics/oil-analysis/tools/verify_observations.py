"""Run with python -m tools.verify_observations. No network or writes."""
from datetime import date, timedelta
from math import isclose, sqrt
from statistics import pstdev

from src import dataio
from src.pipeline.build_dataset import derive_market


def check():
    dates = [(date(2024, 1, 1) + timedelta(days=i)).isoformat() for i in range(120)]
    # Deliberately different holidays. An unchanged price on a real session counts.
    oil = [i for i in range(len(dates)) if i % 7 < 5 and i != 115]
    usd = [i for i in range(len(dates)) if i % 7 < 5 and i != 116]
    observations = {k: [dates[i] for i in axis] for k, axis in
                    (("brent", oil), ("wti", oil), ("dxy", usd))}
    price = [80 + (i % 9) for i in range(len(dates))]
    price[oil[-1]] = price[oil[-2]]
    data = dict(meta={"observations": observations}, dates=dates,
                kpis={"latest_date": dates[-1]}, brent=price, wti=price,
                gas=[3] * len(dates), crack=[4] * len(dates),
                spread_bw=[0] * len(dates), dxy=[110 + i for i in range(len(dates))],
                opecSpareMonths=["2024-04", "2025-01"], opecSpare=[0, 2.35])
    derive_market(data)
    assert not set(data).difference(dataio.KEY_TO_FILE)
    assert not data["meta"]["calendarApprox"]
    assert data["ret"][115] is None and data["ret"][-1] == 0
    window = [price[i] for i in oil[-21:]]
    returns = [(b / a - 1) * 100 for a, b in zip(window, window[1:])]
    assert isclose(data["kpis"]["vol20"], pstdev(returns) * sqrt(252))
    assert isclose(data["dxy_chg5"][-1], ((110 + usd[-1]) / (110 + usd[-6]) - 1) * 100)
    assert data["risk"]["score"] is None and data["composite"][-1] is None
    assert "alerts" not in data
    print("PASS observation calendars, daily returns, volatility, dollar index, spare capacity")


if __name__ == "__main__":
    check()
