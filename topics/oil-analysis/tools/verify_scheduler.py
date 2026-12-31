"""Offline verification only. All publication and fault injection takes place on isolated copies."""
import datetime as dt
from contextlib import ExitStack
import json
from pathlib import Path
import plistlib
import subprocess
import sys
import tempfile
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from src.pipeline import schedule as s, transaction as tx, operations as op, jobs, weekly as w
from tools.weekly_test_batch import next_batch
from src import dataio


def clock(stamp):
    return dt.datetime.fromisoformat(stamp).replace(tzinfo=s.ZONE)


def planner():
    assert 'spr' not in s.CFG['monthly'] and 'spr' not in s.CAL and 'spr' not in s.LABEL
    assert not any(k.startswith('usSpr') for k in dataio.load_data())
    assert 'spr' not in s.read(s.STATE)['tasks'] and 'spr' not in s.read(s.STATE)['pending']
    assert 'spr' in w.WEEKLY and 'gross' in dataio.load_data()['eiaWeekly']
    assert 'refinery' not in s.CFG['monthly'] and 'refinery' not in s.CAL
    assert 'refinery' not in s.LABEL
    assert not any(k.startswith('usUtil') for k in dataio.load_data())
    assert not any(k.startswith('usUtil') for k in jobs.b.load_processed('refinery.json'))
    assert 'refinery' not in s.read(s.STATE)['tasks']
    assert 'refinery' not in s.read(s.STATE)['pending']
    assert s.release(dt.date(2027,7,7)).hour==22
    assert s.release(dt.date(2027,1,6)).hour==23
    assert s.release(dt.date(2026,11,11)).date()==dt.date(2026,11,13)
    data={'weeklyBatch':{'period':'2026-12-11','complete':True}}
    def plan(now,state={}):
        return s.plan(data,state,clock(now),{})
    assert 'weekly' not in plan('2026-12-23T23:59')['tasks']
    assert plan('2026-12-24T00:00')['tasks']['weekly']=='2026-12-18'
    t=jobs.record({},'weekly','2026-12-18','待发布',clock('2026-12-24T00:00'))
    state={'tasks':{'weekly':t}}
    assert 'weekly' not in plan('2026-12-24T00:59',state)['tasks']
    assert 'weekly' in plan('2026-12-24T01:00',state)['tasks']
    assert plan('2027-01-15T15:30',state)['expected']=='2027-01-08'
    assert plan('2027-01-15T15:30',state)['overdue'] is False
    assert plan('2027-01-16T15:30',state)['overdue']
    assert s.due_monthly('steo',dt.date(2027,1,1))[0]=='2026-12'
    assert s.due_monthly('steo',dt.date(2027,1,10))[0]=='2027-01'
    print('PASS DST, holiday override, release delays, cross-year and catch-up')


def check_steo_rollover(now):
    """Import a January Table 2 strictly newer than the staged archive."""
    import fitz
    import re
    if not (s.ROOT/'.offline-test').is_file():
        raise RuntimeError('requires isolated copy')
    before = dataio.load_data()
    axis = before['eiaSteoPriceMonths']
    directory = s.ROOT/'data/raw/eia_steo'
    directory.mkdir(parents=True, exist_ok=True)
    years = [int(m[:4]) for m in axis]
    years.extend(int(m[:4]) for m in jobs.b.load_processed('eia_steo_price.json')['vintages'])
    for path in directory.glob('steo_*.pdf'):
        match = re.fullmatch(r'steo_[a-z]{3}([0-9]{2})[.]pdf', path.name, re.I)
        if match:
            years.append(2000 + int(match[1]))
    year = max(years)+1
    assert 2000 <= year <= 2099, 'STEO filenames use a two-digit year'
    issue = f'{year}-01'
    path = directory/f'steo_jan{year%100:02}.pdf'
    state = s.read(s.STATE)
    state['fingerprints'] = s.fingerprints()
    # Keep quarterly values distinct from all three annual columns.
    with fitz.open() as doc:
        sheet = doc.new_page()
        sheet.insert_text((35,60), f'Table 2. Energy Prices\n{year-1} {year} {year+1}\n'
                          'West Texas Intermediate Spot Average\n' + '72 '*12 +
                          '75 74 73\nBrent Spot Average\n' + '77 '*12 + '81 82 83', fontsize=9)
        doc.save(path)
    at = max(now, clock(f'{issue}-31T12:00'))
    plan = s.plan(before,state,at,s.fingerprints())
    assert plan['changes']==['eia_steo'] and 'local' in plan['tasks']
    plan['tasks'] = {'local':'files'}
    jobs.execute(plan,state,at)
    after = dataio.load_data()
    assert after['eiaSteoPriceMonths']==axis+[issue]
    assert after['eiaSteoPriceMeta']['latest']==issue
    expected = {f'eiaSteoBrent{year}':82, f'eiaSteoBrent{year+1}':83}
    targets = {k for k in before if re.fullmatch(r'eiaSteoBrent[0-9]{4}', k)} | set(expected)
    assert targets == {k for k in after if re.fullmatch(r'eiaSteoBrent[0-9]{4}', k)}
    for key in targets:
        assert after[key]==before.get(key,[None]*len(axis))+[expected.get(key)], key
    assert after[f'eiaSteoBrentActual{year-1}']=={str(year-1):81}
    assert after['risk']==before['risk']
    print('PASS Table 2',axis[-1],'->',issue,'preserved',len(axis),'issues')


def isolated():
    # This subprocess has a copied src tree and its own dataset.
    assert (s.ROOT/'.offline-test').is_file()
    with ExitStack() as stack:
        def mock(obj,key,value):
            return stack.enter_context(patch.object(obj,key,return_value=value))
        import socket
        stack.enter_context(patch.object(socket,'create_connection',side_effect=AssertionError('offline')))
        first=dataio.load_data()
        period,today,quotes,gas,cot=next_batch(first)
        now=clock(today+'T09:00')
        steo=s.due_monthly('steo',now.date())[0]
        stack.enter_context(patch.object(op.s,'ZONE',s.ZONE))
        real=dt.datetime
        class Clock(real):
            @classmethod
            def now(cls,tz=None):
                return now.astimezone(tz)
        stack.enter_context(patch.object(dt,'datetime',Clock))
        for name in ['opec_annual','steo_monthly']:
            stack.enter_context(patch.object(getattr(jobs.b,name),'fetch',side_effect=AssertionError('unrelated job')))
        probe={k:{period:10000} for k in w.WEEKLY if k!='gasinv'}
        probe['util'][period]=88
        poll=mock(w.eia_weekly,'fetch',probe)
        market=mock(w.prices,'fetch',dict(brent=quotes,wti=quotes,gas={gas:3}))
        mock(w.prices,'fetch_brent_monthly',{first['kpis']['latest_date'][:7]:82})
        macro=mock(w.fred_macro,'fetch_native',{k:{'values':quotes} for k in w.MACRO})
        vol=mock(w.ovx,'fetch',{first['dates'][0]:30})
        mock(w.brent_term,'fetch_with_status',(quotes,{'ok':True,'records':{d:{'front':v+1,'far':1} for d,v in quotes.items()}}))
        mock(w.cftc_cot,'fetch_with_status',({cot:1},{'records':{cot:dict(net=1,long=3,short=2)}}))
        assert first['weeklyBatch']['period']<period
        edition=s.read(s.STATE)['edition']
        op.worker('update',['--weekly'])
        partial=dataio.load_data()
        assert partial['weeklyBatch']['missing']==['gasinv'] and partial['weeklyBatch']['retry']==['ovx']
        assert s.read(s.STATE)['pending']==['weekly']
        assert all(w.originals(partial)['brent'][k]==v for k,v in quotes.items())
        assert s.read(s.STATE)['edition']==edition+1
        probe['gasinv']={period:12000}
        vol.return_value=quotes
        op.worker('retry',[])
        assert dataio.load_data()['weeklyBatch']['complete']
        assert market.call_count==macro.call_count==1 and vol.call_count==2
        assert s.read(s.STATE)['tasks']['weekly']['state']=='已恢复'
        assert s.read(s.STATE)['edition']==edition+2
        current=dataio.load_data()
        for _ in range(2):
            op.worker('update',['--weekly'])
        assert s.read(s.STATE)['edition']==edition+2 and dataio.load_data()==current
        assert market.call_count==1 and vol.call_count==2
        assert 'weekly' not in s.plan(current,s.read(s.STATE),now,s.fingerprints())['tasks']
        probe['total'][period]=11000
        op.worker('update',['--weekly'])
        assert s.read(s.STATE)['tasks']['weekly']['state']=='已修订'
        assert s.read(s.STATE)['edition']==edition+3 and market.call_count==1
        assert poll.call_count==5
        op.validate()
        # A completed daily task must not cause a second scheduled run.
        saved=s.read(s.STATE)
        for key,target in s.plan(current,saved,now,s.fingerprints())['tasks'].items():
            saved['tasks'][key]=jobs.record({},key,target,'无变化',now)
        assert not s.plan(current,saved,now,s.fingerprints())['tasks']
        failed=jobs.record({},'steo',steo,'失败',now)
        saved['tasks']['steo']=failed
        assert 'steo' not in s.plan(current,saved,now,s.fingerprints())['tasks']
        assert list(s.plan(current,saved,now+dt.timedelta(hours=1),s.fingerprints())['tasks'])==['steo']
        assert list(s.plan(current,saved,now,s.fingerprints(),'retry')['tasks'])==['steo']
        for _ in range(s.CFG['maxFailures']):
            saved['tasks']['steo']=jobs.record(saved['tasks'],'steo',steo,'失败',now)
        assert 'steo' not in s.plan(current,saved,now+dt.timedelta(hours=6),s.fingerprints())['tasks']
        # Guard against broken HTML, failed inventory and inconsistent risk without publishing.
        html=op.PAGE.read_text()
        op.PAGE.write_text(html.replace('const SNAPSHOT = ','const SNAPSHOT = {}',1))
        try:op.validate()
        except ValueError:pass
        else:raise AssertionError('invalid page accepted')
        op.PAGE.write_text(html)
        invalid=dataio.load_data()
        invalid['kpis']['composite']=0
        try:op.g.verify(invalid)
        except ValueError:pass
        else:raise AssertionError('invalid score accepted')
        print('PASS skip, retry window and cap, dashboard parity, risk gate')
        # The second intake must roll forward even after the first January is on disk.
        for _ in range(2):
            check_steo_rollover(now)
        stack.close()
        jobs.parse_files(['cn_crude_import and processing.xlsx','pmi_manufacturing.xlsx','rig_count'])
        assert jobs.b.load_processed('rig_world.json')['world']
        assert jobs.b.load_processed('refinery.json')['cnImport']
        print('PASS local Excel, simulated Table 2 and target-year rollover')
        print('PASS staged partial update, stale response, targeted retry, recovery, same-batch idempotence, revision and P2 replay')


def rollback():
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp)
        dest=root/'stage'
        for name in ['output/crude_oil_dashboard.html','data/dataset/world.json','output/oil_analysis.json','data/governance/judgments.json','output/oil_data_inventory.html']:
            for folder,value in [(root,'old'),(dest,'new')]:
                (folder/name).parent.mkdir(exist_ok=True,parents=True)
                (folder/name).write_text(value)
        with tx.lock(root):
            try:
                with tx.lock(root):
                    raise AssertionError('duplicate writer')
            except BlockingIOError:
                pass
        original=tx.atomic
        def fault(p,raw):
            if p.name=='crude_oil_dashboard.html' and raw==b'new':
                raise OSError('last write failed')
            original(p,raw)
        with patch.object(tx,'atomic',fault):
            try:tx.commit(root,dest)
            except OSError:pass
            else:raise AssertionError('fault missed')
        assert all((root/p).read_text()=='old' for p in tx.files(dest))
        tx.commit(root,dest)
        assert all((root/p).read_text()=='new' for p in tx.files(dest))
        backup=root/'.oil-rollback'
        (backup/'data/dataset').mkdir(parents=True)
        (backup/'data/dataset/world.json').write_text('original')
        (backup/'manifest.json').write_text('{"data/dataset/world.json":true}')
        tx.recover(root)
        assert (root/'data/dataset/world.json').read_text()=='original'
    print('PASS concurrent writer exclusion, final-file rollback, complete commit and interrupted recovery')


if __name__=='__main__':
    if '--isolated' in sys.argv:
        isolated()
    else:
        planner()
        rollback()
        op.validate()
        spec=plistlib.loads((s.ROOT/'config/local.oil.analysis.plist.example').read_bytes())
        assert spec['ProgramArguments'][-1]=='tick' and spec['StartInterval']==900
        original=s.fingerprints()
        with tempfile.TemporaryDirectory() as tmp:
            dest=Path(tmp)
            tx.stage(s.ROOT,dest)
            (dest/'.offline-test').touch()
            pristine={p:(dest/p).read_bytes() for p in tx.files(dest)}
            inv=dest/'tools/inventory_oil.py'
            original_tool=inv.read_bytes()
            inv.write_text('raise RuntimeError("simulated inventory failure")')
            failed=subprocess.run([sys.executable,'run.py','html'],cwd=tmp,capture_output=True)
            assert failed.returncode==1 and (dest/'data/operations/failure.json').exists()
            assert all((dest/p).read_bytes()==raw for p,raw in pristine.items() if p.name not in ("failures.jsonl","failure.json"))
            inv.write_bytes(original_tool)
            subprocess.run([sys.executable,'run.py','html'],cwd=tmp,check=True)
            assert not (dest/'data/operations/failure.json').exists()
            print('PASS CLI late-stage failure, no partial publication and clean restart')
            subprocess.run([sys.executable,'tools/verify_scheduler.py','--isolated'],cwd=tmp,check=True)
        assert s.fingerprints()==original
        print('PASS live workspace unchanged')
