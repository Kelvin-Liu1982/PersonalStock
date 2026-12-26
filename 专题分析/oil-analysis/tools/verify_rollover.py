"""Consecutive weekly publications in a disposable copy. Never contact providers."""
import datetime as dt
from contextlib import ExitStack
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from src import dataio
from src.pipeline import governance as g, operations as op, schedule as s, transaction as tx, weekly as w


def publish(friday, index):
    now = s.release(friday + s.DAY * 5) + dt.timedelta(hours=2)
    period = friday.isoformat()
    before = dataio.load_data()
    old = g.score_history()['points']
    archive = g.BASE/'judgments.json'
    history = s.read(archive)['entries']
    edition = s.read(s.STATE)['edition']
    quotes = {(friday + n*s.DAY).isoformat(): 75 + index + n/10 for n in (-2,-1,0,3,4)}
    cot = (friday - 3*s.DAY).isoformat()
    gas = (friday + 3*s.DAY).isoformat()
    contracts = {}
    for d in quotes:
        symbol = w.brent_term._symbol(*w.brent_term._target_forward_month(d))
        contracts[d] = dict(front=quotes[d],far=quotes[d]-1,target=symbol,contract=symbol,substitute=False)
    batch = {k:{period:round(before['eiaWeekly'][k][-1]*(1 if k=='util' else 1000))+index}
             for k in w.WEEKLY}

    batch['util'][period] = 89 + index/10

    class Clock(dt.datetime):
        @classmethod
        def now(cls, tz=None):
            return now.astimezone(tz)

    with ExitStack() as stack:
        def feed(obj, name, result):
            return stack.enter_context(patch.object(obj, name, return_value=result))
        stack.enter_context(patch.object(dt, 'datetime', Clock))
        feed(w.eia_weekly, 'fetch', batch)
        prices = feed(w.prices, 'fetch', dict(brent=quotes,wti=quotes,gas={gas:3}))
        feed(w.prices, 'fetch_brent_monthly', {s.month(now.date(),1):80})
        feed(w.fred_macro, 'fetch_native', {k:{'values':quotes} for k in w.MACRO})
        feed(w.ovx, 'fetch', quotes)
        feed(w.brent_term, 'fetch_with_status', ({d:1 for d in quotes},{'ok':True,'records':contracts}))
        feed(w.cftc_cot, 'fetch_with_status', ({cot:1},{'records':{cot:dict(net=1,long=3,short=2)}}))
        op.worker('update',['--weekly'])
        op.validate()
        current = dataio.load_data()
        assert current['eiaDates'] == before['eiaDates']+[period]
        assert current['weeklyBatch']['complete'] and not s.read(s.STATE)['pending']
        assert all(w.originals(current)['brent'][d]==v for d,v in quotes.items())
        report = s.read(op.OUT/'oil_analysis.json')
        assert (report['batch'],report['asOf']) == (period,max(quotes))
        assert len(report['modules']) == 8
        points = g.score_history()['points']
        assert len(points)>len(old) and all(points[k]==v for k,v in old.items())
        entries = s.read(archive)['entries']
        assert entries[:-1]==history and entries[-1]['asOf']==max(quotes)
        op.worker('update',['--weekly'])
        assert prices.call_count==1 and s.read(s.STATE)['edition']==edition+1
        assert s.read(archive)['entries']==entries and dataio.load_data()==current
        assert g.score_history()['points']==points
        # Re-check the published values, sample availability and target year after each roll.
        for test in ('research','supply_signals','forecast_data','forecast_signals','risk'):
            subprocess.run(['node',f'tools/verify_{test}.js'],check=True)
        print('PASS',period,report['asOf'],len(points),len(entries),flush=True)


def isolated():
    if not (s.ROOT/'.offline-test').is_file():
        raise RuntimeError('requires staged copy')
    start = dt.date.fromisoformat(dataio.load_data()['eiaDates'][-1])
    with patch.object(socket,'create_connection',side_effect=AssertionError('offline')):
        for i in range(1,4):
            publish(start+dt.timedelta(weeks=i),i)


if __name__=='__main__':
    if '--isolated' in sys.argv:
        isolated()
    else:
        with tempfile.TemporaryDirectory() as folder:
            dest = Path(folder)
            tx.stage(s.ROOT,dest)
            (dest/'.offline-test').touch()
            subprocess.run([sys.executable,'tools/verify_rollover.py','--isolated'],cwd=dest,check=True)
