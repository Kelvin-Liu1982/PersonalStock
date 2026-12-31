"""Verified historical series, published monthly data, and an explicitly provisional current month."""
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
import json
import math
from pathlib import Path

from src.paths import WORKSPACE
from src.pipeline import weekly


def average(values):
    values=[Decimal(str(v)) for v in values]
    return float((sum(values)/len(values)).quantize(Decimal('0.01'),rounding=ROUND_HALF_UP))


def reconcile(data,incoming=None):
    end=data['kpis']['latest_date']
    month=end[:7]
    native=weekly.originals(data)['brent']
    quotes={d:v for d,v in native.items() if d[:7]==month and d<=end and math.isfinite(v)}
    verified=json.loads((Path(WORKSPACE)/'config'/'brent_monthly_verified.json').read_text())
    prices=data.setdefault('brentMonthly',{})
    meta=data['meta'].setdefault('brentMonthly',{})
    conflicts=meta.setdefault('conflicts',dict(verified['conflicts']))
    if 'confirmed' not in meta:
        prices.update({k:v for k,v in verified['values'].items() if k<month})
        meta['confirmed']=max((k for k in verified['values'] if k<month),default='')
    for k,v in sorted((incoming or {}).items()):
        if len(k)!=7 or date.fromisoformat(k+'-01').isoformat()[:7]!=k or not math.isfinite(v) or v<=0:
            raise ValueError('Brent 月度数据无效')
        if k>=month:
            continue
        if k<=meta['confirmed'] and k in prices and prices[k]!=v:
            conflicts[k]={'retained':prices[k],'api':v}
            continue
        conflicts.pop(k,None)
        prices[k]=v
    # A previous provisional month cannot silently turn into a final monthly value.
    cursor=meta['confirmed']
    for k in sorted(p for p in prices if p>cursor):
        if k not in (incoming or {}) or k>=month:
            del prices[k]
            continue
        meta['confirmed']=k
    start=min(verified['values'])
    meta['pending']=[k for year in range(int(start[:4]),int(month[:4])+1)
                     for m in range(1,13) if start<=(k:=f'{year}-{m:02d}')<month and k not in prices]
    if quotes:
        prices[month]=average(quotes.values())
    meta.update(source='PET.RBRTE.M',partial=month,through=max(quotes,default=None),count=len(quotes))
