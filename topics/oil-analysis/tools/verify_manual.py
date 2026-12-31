"""Simulated two-week catch-up, failed feed recovery and same-period replay."""
from contextlib import ExitStack
import datetime as dt
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
from unittest.mock import patch

from src import dataio
from src.pipeline import manual as m, weekly as w, operations as op, schedule as s, transaction as tx


def isolated():
    assert (s.ROOT/'.manual-stage').is_file()
    initial=dataio.load_data()
    first=dt.date.fromisoformat(initial['weeklyBatch']['period'])
    last=first+14*s.DAY
    now=s.release(last+5*s.DAY)+dt.timedelta(hours=1)
    days=m.weeks(first.isoformat(),last.isoformat())
    assert len(days)==2
    raw={k:{d:round(initial['eiaWeekly'][k][-1]*(1 if k=='util' else 1000))+i for i,d in enumerate(days)}
         for k in w.WEEKLY}
    def date(i):
        return (first+i*s.DAY).isoformat()
    quotes={date(i):75+i/10 for i in range(5,19) if (first+i*s.DAY).weekday()<5}
    cot={date(i):1 for i in (4,11)}
    history=s.read(m.g.BASE/'judgments.json')['entries']
    points=m.g.score_history()['points']
    old=s.read(op.OUT/'oil_update.json')
    class Clock(dt.datetime):
        @classmethod
        def now(cls,tz=None):
            return now.astimezone(tz)
    def attempt():
        op.worker('manual',['--weekly'],manual=m.prepare)
    def hold(reason):
        try:
            attempt()
        except m.Hold as exc:
            assert reason in str(exc),exc
        else:
            raise AssertionError('incomplete publication')
        assert dataio.load_data()==initial and s.read(op.OUT/'oil_update.json')==old
    with ExitStack() as stack:
        def feed(obj,name,value):
            return stack.enter_context(patch.object(obj,name,return_value=value))
        stack.enter_context(patch.object(socket,'create_connection',side_effect=AssertionError('offline')))
        stack.enter_context(patch.object(dt,'datetime',Clock))
        feed(m.jobs.b.steo_monthly,'fetch',{})
        api=feed(w.eia_weekly,'fetch',raw)
        prices=feed(w.prices,'fetch',dict(brent=quotes,wti=quotes,gas={date(i):3 for i in (3,10,17)}))
        feed(w.prices,'fetch_brent_monthly',{s.month(now.date(),1):80})
        feed(w.fred_macro,'fetch_native',{k:{'values':quotes} for k in w.MACRO})
        vol=feed(w.ovx,'fetch',{})
        records={d:dict(front=v,far=v-1,target='X',contract='X',substitute=False) for d,v in quotes.items()}
        feed(w.brent_term,'fetch_with_status',({d:1 for d in quotes},{'ok':True,'records':records}))
        feed(w.cftc_cot,'fetch_with_status',(cot,{'records':{d:dict(net=1,long=3,short=2) for d in cot}}))
        lost=raw['gasinv'].pop(days[0])
        hold('汽油库存')
        assert api.call_count==4 and api.call_args.kwargs['keys']==['gasinv']
        assert m.CACHE.exists() and api.call_args_list[0].kwargs['length']==8
        assert not prices.called
        raw['gasinv'][days[0]]=lost
        hold('ovx')
        assert m.PENDING.exists()
        vol.return_value=quotes
        attempt()
        op.validate()
        result=m.verify_stage(s.ROOT,old,history,points)
        current=dataio.load_data()
        assert result['edition']==len(history)+1 and current['eiaDates'][-2:]==days
        assert all(set(quotes)<=set(w.originals(current)[k]) for k in w.DAILY)
        assert prices.call_count==1 and vol.call_count==2
        attempt()
        assert dataio.load_data()==current and prices.call_count==1
        assert len(s.read(m.g.BASE/'judgments.json')['entries'])==len(history)+1
        raw['total'][days[-1]]+=100
        attempt()
        assert dataio.load_data()['eiaWeekly']['total'][-1]!=current['eiaWeekly']['total'][-1]
        assert prices.call_count==1
        print('PASS multiple weeks, retry only missing source, idempotence, revisions')


if __name__=='__main__':
    if '--isolated' in sys.argv:
        isolated()
    else:
        with tempfile.TemporaryDirectory() as tmp:
            tx.stage(s.ROOT,Path(tmp))
            (Path(tmp)/'.manual-stage').touch()
            subprocess.run([sys.executable,'-m','tools.verify_manual','--isolated'],cwd=tmp,check=True)
