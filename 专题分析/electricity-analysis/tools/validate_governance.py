"""Check published audit results and reject a simulated data mismatch in a temporary directory."""
import json
from pathlib import Path
import sys
import tempfile
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'src'))
import governance as audit
from paths import HTML, MARK_START, MARK_END
from xlsx_read import read_workbook

def main():
    data = json.JSONDecoder().raw_decode(HTML.read_text().split(MARK_START)[1].split(MARK_END)[0].split('=', 1)[1].strip())[0]
    a = audit.collect()
    assert data['meta']['updated'] == a['latest']
    assert data['quality']['dictionary'] == a['dictionary']
    assert data['quality']['alerts'] == a['warnings']
    assert not any(r[-1] == '异常' for r in a['checks'])
    assert audit.read('00B')['跨表对账'][3:] == a['checks']
    assert audit.read('00B')['电煤回测覆盖'][3:]==a['coalScore']
    assert audit.read('00B')['电煤区间复核'][3:]==a['coalBand']
    assert len(a['regional_fuel'])==141 and audit.read('00B')['分省燃料对账'][3:]==a['regional_fuel']
    assert audit.read('00B')['地方披露复核'][3:]==a['province_obs']
    assert len(a['province_rates'])==31 and audit.read('00B')['分省煤耗监测'][3:]==a['province_rates']
    print(len(a['dictionary']), '项指标', len(a['checks']), '项对账', data['quality']['passed'], '项一致')
    home=data['overview']
    book=audit.read('00')
    assert book['顶栏'][1:]==[[t['l'],float(t['v']),t['u'],t['d'],t['dir'],t['source'],t['period'],t['kind']] for t in data['ticker']]
    assert book['行业判断'][3:]==[r[:5] for r in home['rules']]
    assert book['判断规则'][3:]==[[r[0],r[5],r[4]] for r in home['rules']]
    assert book['企业财务摘要'][3:]==home['firms']
    assert book['区域风险摘要'][3:]==[[k,y,*v] for k,y,pts in home['region'] for v in pts]
    assert book['能源转型摘要'][3:]==home['energy']
    for r in home['energy']:
        assert abs(r[5]+r[6]-r[7])<.01
    for r in book['供需摘要'][3:]:
        assert abs(r[2]+r[3]-r[4])<.01 and abs(sum(r[5:11])-r[4])<.01
    assert [r[1] for r in book['电价盈利摘要'][3:]]==data['dims'][3]['pricing']['result'][:17]
    assert [r[2] for r in book['机组假设'][3:]]==list(home['params'].values())
    print('00 顶栏、判断、供需分解、电煤、盈利、区域及企业数据回读通过')
    m=home['monitor']
    assert len(m['months'])==12 and len(m['diffs'])==12*len(m['metrics'])
    assert book['行业趋势矩阵'][3:]==[r[:3]+r[7] for r in m['metrics']]
    assert book['变化提醒规则'][3:]==[r[:5]+[2*r[3],r[5]] for r in m['metrics']]
    for sheet,key in [('月度变化对比','diffs'),('近期政策与影响','laws'),('综合交易电价指数','index'),('电价指数样本','details')]:
        assert book[sheet][3:]==m[key],sheet
    triggers=[r for r in m['diffs'] if '关注' in r[-1]]
    assert [r for r in book['异常变化提醒'][3:] if '关注' in r[-1]]==triggers
    for row in m['diffs']:
        t,name,unit,prev,val,delta,rate,method,limit,status=row
        if prev==None or val==None or (prev==0 and unit!='%'):
            assert rate is None and '关注' not in status
        else:
            assert abs(rate-((val-prev) if unit=='%' else 100*(val-prev)/prev))<1e-7
            assert status==('重点关注' if abs(rate)>=2*limit-1e-9 else '关注' if abs(rate)>=limit-1e-9 else '常规')
    for freq,t,base,n,total,idx,eq in m['index']:
        pts=[x for x in m['details'] if x[:2]==[freq,t]]
        assert abs(sum(x[7] for x in pts)-100)<1e-8
        if n==total:
            assert abs(sum(x[4]/x[5]*x[7] for x in pts)-idx)<1e-7
            assert abs(sum(x[8] for x in pts)/n-eq)<1e-7
        else:
            assert idx is None and eq is None
    from copy import deepcopy
    from overview_monitor import price_index
    pricing=deepcopy(data['dims'][3]['pricing'])
    pricing['months'][-1][5]=None
    test,_=price_index(pricing,audit.read('06'))
    assert next(r for r in test if r[1]==pricing['months'][-1][0])[5:]==[None,None]
    print('00 P1 七张表、相邻月变化、阈值、指数权重及缺省停算验证通过')
    original = audit.read
    def altered(k):
        book = original(k)
        if k == '03':
            row = next(r for r in book['发电结构月度'] if r[0] == a['latest'])
            row[8] += 1
        return book
    with tempfile.TemporaryDirectory() as tmp, patch.object(audit, 'DATA', Path(tmp)), patch.object(audit, 'read', altered):
        try:
            audit.publish(data)
        except ValueError as e:
            assert '煤电 01A→03' in str(e), str(e)
        else:
            raise AssertionError('异常未阻止发布')
        files = list(Path(tmp).glob('*.xlsx'))
        assert len(files) == 1 and files[0].name.startswith('00B')
        errors = [r for r in read_workbook(files[0])[0]['跨表对账'] if r[-1]=='异常']
        assert errors[0][:2] == ['煤电 01A→03', a['latest']]
        print('模拟煤电差额已阻止发布，仅生成异常报告')

if __name__ == '__main__':
    main()
