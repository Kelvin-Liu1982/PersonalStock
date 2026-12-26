"""Independent invariants for saved P2 tables and out-of-time splits."""
import csv
import json
import math
from pathlib import Path
from statistics import pstdev
from tempfile import TemporaryDirectory
import validate_risk as model

path = Path("output/risk_validation")


def read(name):
    with (path/name).open(encoding="utf-8-sig") as file:
        return list(csv.DictReader(file))


result = json.loads((path/"validation.json").read_text())
rows = read("replay.csv")
dates = [r["date"] for r in rows]
assert dates == sorted(set(dates))
prices = [float(r["price"]) for r in rows]
assert result["info"]["prefixChecks"] >= len(rows)//25
assert not result["candidate"]["production"]
assert result["candidate"]["labelEnd"] < result["candidate"]["asOf"]
assert result["candidate"]["cuts"] == sorted(result["candidate"]["cuts"])
for h in (5,20,60):
    data = read(f"predictions_{h}.csv")
    r = result["results"][str(h)]
    assert sum(f["n"] for f in r["splits"]) == r["n"] == len(data)
    assert all(f["labelEnd"] < f["start"] for f in r["splits"])
    for row in data:
        t = dates.index(row["date"])
        assert row["labelEnd"] == dates[t+h]
        returns = [100*(prices[i]/prices[i-1]-1) for i in range(t-19,t+h+1)]
        for col, v in [("vol",returns[20:]),("rv20",returns[:20])]:
            assert math.isclose(float(row[col]),pstdev(v)*math.sqrt(252),abs_tol=1e-8)
        assert math.isclose(float(row["maxDrawdown"]),
            max(100*(1-prices[j]/prices[i]) for i in range(t,t+h+1) for j in range(i,t+h+1)),abs_tol=1e-8)
    def sse(k):
        return sum((float(x[k])-float(x["vol"]))**2 for x in data)
    for name,g in r["gains"].items():
        plus,base=name.split(" / ")
        assert math.isclose(g["mseGain"],100*(1-sse(plus)/sse(base)),abs_tol=1e-8)
    for e in r["events"].values():
        for c in e.values():
            assert c["alerts"]==c["tp"]+c["fp"] and c["positives"]>=c["tp"]
    print("PASS targets, native RV20, drawdown, purged folds, paired errors",h,len(data))

# Alter everything after the first test block. Early predictions and calibration must not move.
sample = [{k:(v if k=="date" else float(v) if v else None) for k,v in row.items()} for row in rows]
cut = result["results"]["20"]["splits"][0]["end"]
for x in sample:
    if x["date"]>cut:
        x["price"]*=1.25
        if x["risk"] is not None:
            for k in model.DIMS+["risk"]:
                x[k]=50
with TemporaryDirectory() as tmp:
    model.OUT=Path(tmp)
    changed=model.backtest(sample,20)
    with (model.OUT/"predictions_20.csv").open(encoding="utf-8-sig") as f:
        revised=list(csv.DictReader(f))
    for a,b in zip(read("predictions_20.csv"),revised):
        if a["date"]>cut:
            break
        for key in ["date","highThreshold","grade","Risk","all","tuned","RV20","rawRV"]:
            assert a[key]==b[key],key
print("PASS future-data perturbation and calibration isolation")
