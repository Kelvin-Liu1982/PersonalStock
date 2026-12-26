"""Check the persisted cache and a hypothetical price revision without publishing it."""
import json
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
from src import dataio
from src.pipeline.build_html import build


def main():
    actual = json.loads((root/'output/oil_analysis.json').read_text())
    data = dataio.load_data()
    same = {}
    build(data, analysis=same)
    assert same['report'] == actual and len(same['reused']) == 8
    year = max(k[-4:] for k in data if k.startswith('eiaSteoBrent') and k[-4:].isdigit())
    values = data['eiaSteoBrent'+year]
    idx = max(i for i,v in enumerate(values) if v is not None)
    values[idx] += 2
    changed = {}
    build(data, analysis=changed)
    assert set(changed['reused']) == set(actual['modules']) - {'overview','outlook'}
    for key in changed['reused']:
        assert changed['report']['modules'][key] == actual['modules'][key]
    before, after = [{r['id']:r for r in a['modules']['outlook']} for a in (actual,changed['report'])]
    assert after['Brent.'+year]['values']['value'] == values[idx]
    if before['joint.'+year]['dates'] != before['Brent.'+year]['dates']:
        assert before['joint.'+year] == after['joint.'+year]
    assert changed['report']['asOf'] == actual['asOf']
    print('PASS identical build, targeted revision, common edition, six unrelated modules unchanged')


if __name__ == '__main__':
    main()
