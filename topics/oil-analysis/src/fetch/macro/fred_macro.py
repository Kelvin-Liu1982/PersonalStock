# -*- coding: utf-8 -*-
"""宏观金融维度（FRED 日度）。

看板口径：油价以美元计价，美元与油价的相关方向随市场环境变化；
联邦基金利率与 10 年期国债收益率刻画利率与政策预期，是宏观金融环境的核心观测。
"""
from datetime import date
import math
import re
import subprocess

from src import config
from src.common.progress import emit
from src.common.http import _curl, fetch_fred_csv
from src.common.series import pct

FRED_SERIES = {
    "dxy": "DTWEXBGS",   # 名义广义美元指数
    "dff": "DFF",        # 联邦基金有效利率
    "dgs10": "DGS10",    # 10 年期国债到期收益率
}


def parse_history(text):
    """FRED /data/*.txt may return a text table inside an HTML page."""
    return {d: float(v) for d, v in re.findall(
        r"(?m)^[ \t]*#?(\d{4}-\d{2}-\d{2})(?:\||[ \t]+)[ \t]*(-?\d+(?:\.\d+)?)[ \t]*\r?$", text)}


def fetch_native(start=None, previous=None, end=None):
    """Keep genuine observations separate from values carried on the daily axis."""
    start = start or config.START_DATE
    end = end or date.today().isoformat()

    def clean(values):
        result = {}
        for d, v in values.items():
            if not start <= d <= end or v is None or not math.isfinite(v):
                continue
            try:
                if date.fromisoformat(d).isoformat() == d:
                    result[d] = v
            except ValueError:
                continue
        return result

    result = {}
    for key, sid in FRED_SERIES.items():
        old = (previous or {}).get(key, {})
        cache = clean(old.get("values", {}))
        fresh = clean(fetch_fred_csv(sid, start))
        source = "CSV"
        if not fresh or (cache and max(fresh) < max(cache)):
            try:
                table = clean(parse_history(_curl(f"https://fred.stlouisfed.org/data/{sid}.txt", follow=True)))
                if table and (not fresh or max(table) >= max(fresh)):
                    fresh = {**fresh, **table}
                    source = "history"
            except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as exc:
                emit('FRED '+sid,'历史通道失败 · '+type(exc).__name__,'WARN')
        values = {**cache, **fresh}
        cached = not fresh or max(fresh) < max(values)
        result[key] = dict(values=dict(sorted(values.items())), source=old.get("source") if cached else source,
                           cached=cached, success=old.get("success") if cached else date.today().isoformat())
        print(f"  [macro] {sid} {'cache' if cached else source} {len(values)} observations through {max(values, default='—')}")
    return result


def fetch(start=None):
    return {k: row["values"] for k, row in fetch_native(start).items()}


def derive(dates, dxy):
    """派生美元 5 日变动（压力分由 src/score/dims.py 与 src/score/geo.py 计算）。

    参数
        dates: 观测日期轴
        dxy:   原生广义美元指数序列

    返回
        {"dxy_chg5": [...]}
    """
    w = config.DXY_CHG_WINDOW
    dxy_chg5 = [
        pct(dxy[i], dxy[i - w]) if (i >= w and dxy[i] and dxy[i - w]) else None
        for i in range(len(dxy))
    ]
    return {"dxy_chg5": dxy_chg5}
