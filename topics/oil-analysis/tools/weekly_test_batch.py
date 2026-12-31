"""Offline WPSR scenario following the last stored observation, without overlapping quotes."""
from datetime import date, timedelta
from src.pipeline import weekly


def next_batch(data):
    friday=date.fromisoformat(data['eiaDates'][-1])+timedelta(days=7)
    last=max(max(series,default='') for series in weekly.originals(data).values())
    while (friday-timedelta(days=2)).isoformat()<=last:
        friday+=timedelta(days=7)
    def day(n):
        return (friday+timedelta(days=n)).isoformat()
    quotes={day(offset):80+i for i,offset in enumerate((-2,-1,0,3,4))}
    return day(0), day(6), quotes, day(3), day(-3)
