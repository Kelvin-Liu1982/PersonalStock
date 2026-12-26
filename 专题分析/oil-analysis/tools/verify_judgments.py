"""Exercise publication on isolated copies, including a failure after the journal write."""
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
import json
import shutil
import sys

root = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root))
from src import dataio, paths
from src.pipeline import governance as g, judgments as j, build_html


def main():
    live = g.BASE/'judgments.json'
    original = live.read_bytes()
    report = json.loads((root/'output/oil_analysis.json').read_text())
    rows = j.replay(json.loads(original))
    assert rows == {k+'/'+t['id']:t for k,v in report['modules'].items() for t in v}
    with TemporaryDirectory() as tmp:
        temp = Path(tmp)
        shutil.copytree(dataio.DATA_DIR,temp/'dataset')
        page = temp/'dashboard.html'
        with patch.object(g,'BASE',temp/'archive'), patch.object(paths,'DASHBOARD_HTML',str(page)), patch.object(dataio,'DATA_DIR',str(temp/'dataset')):
            target=g.BASE/'judgments.json'
            data=dataio.load_data()
            out={}
            html=build_html.build(data,analysis=out)
            def publish(i):
                g.publish(data,'html',{},f'2027-01-0{i}T00:00:00+00:00',html,out['report'])
                return json.loads(target.read_text())
            first=publish(1)
            second=publish(2)
            assert first['entries']==second['entries'] and first['review']!=second['review']
            assert len(second['entries'])==1
            values=data[max(k for k in data if k.startswith("eiaSteoBrent") and k.removeprefix("eiaSteoBrent").isdigit())]
            values[max(i for i,v in enumerate(values) if v is not None)]+=2
            out={}
            html=build_html.build(data,analysis=out)
            old_page=page.read_bytes()
            atomic=g.atomic
            def fail_once(p,raw):
                if Path(p)==page and raw!=old_page:
                    raise RuntimeError('injected write error')
                atomic(p,raw)
            with patch.object(g,'atomic',fail_once):
                try:publish(3)
                except RuntimeError:pass
                else:raise AssertionError('expected failure')
            assert json.loads(target.read_text())==second and page.read_bytes()==old_page
            assert dataio.load_data()!=data
            revised=publish(4)
            assert revised['entries'][0]==first['entries'][0]
            assert len(revised['entries'])==2 and any('Brent.' in k for k in revised['entries'][1]['delta'])
            assert j.replay(first)!=j.replay(revised)
            assert j.encode(revised).replace('<',r'\u003c') in page.read_text()
            methods={**j.METHODS,'supply':2}
            changed=j.advance(target,out['report'],'2027-01-05','test',methods)
            assert len(changed['entries'])==3 and not changed['entries'][-1]['delta']
            for corrupt in (second, {**revised,'entries':[{**first['entries'][0],'at':'bad'},revised['entries'][1]]}):
                target.write_text(j.encode(corrupt))
                try:publish(6)
                except ValueError:pass
                else:raise AssertionError('damaged history accepted')
    assert original==live.read_bytes()
    print("PASS history replay, deduplication, real STEO revision, atomic rollback, method change, corruption checks")


if __name__=='__main__':
    main()
