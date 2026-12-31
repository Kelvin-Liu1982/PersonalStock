import json
import tempfile
import unittest
from pathlib import Path

import profiles


class ProfilesTest(unittest.TestCase):
    def test_list_and_table(self):
        first = profiles.Report('<div class="track"><ol><li><b>应收账款</b>：检查回款</li></ol></div>')
        second = profiles.Report('<p>应收账款的回款周期缩短。</p><table><tr><th>指标</th><th>本期基准</th><th>下期</th></tr><tr><td>成本</td><td>基准数</td><td>核对</td></tr></table>')
        self.assertEqual(first.questions[0][0],'应收账款')
        self.assertEqual(second.questions[0][0],'成本')
        self.assertEqual(profiles.candidates(first.questions[0],second),['应收账款的回款周期缩短。'])

    def test_gap_and_year_boundary(self):
        self.assertEqual(profiles.ordinal('2027 一季度业绩分析')-profiles.ordinal('2026 年度业绩分析'),1)
        reports = [dict(href='A',label='2026 一季度业绩分析'),dict(href='B',label='2026 三季度业绩分析')]
        paired=profiles.details({'reports':reports},{'A':profiles.Report(''),'B':profiles.Report('')})
        self.assertTrue(paired[0]['gap'])

    def test_cumulative_only(self):
        def table(when,amount):
            return f'<table><tr><th>项目</th><th>2026 {when}</th><th>2025 {when}</th></tr><tr><td>营业收入</td><td>{amount}</td><td>0</td></tr></table>'
        d=profiles.Report(table('Q3','12')+table('前三季','1,456.78'))
        rows=profiles.carrier_rows(d,'2026 三季度业绩分析')
        self.assertEqual(rows['revenue']['now'],1456.78)
        self.assertEqual(rows['revenue']['prior'],0)
        self.assertNotIn('cash',rows)

    def test_changed_evidence(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root/'registry').mkdir()
            (root/'a.html').write_text('before')
            (root/'b.html').write_text('revised')
            (root/'registry/carrier-review.json').write_text(json.dumps({'q':{'version':'old','next':'2026H1','note':'过期'}}))
            rows=[dict(path='a.html',questions=[{'key':'q'}]),dict(path='b.html',period='2026H1')]
            profiles.attach_reviews(root,{'profiles':{'a':rows}})
            self.assertNotIn('note',rows[0]['questions'][0])

    def test_annual_series(self):
        data = json.loads((Path(__file__).resolve().parents[1]/profiles.ANNUAL).read_text())
        self.assertEqual(set(data), set(profiles.CARRIERS.values()))
        for row in data.values():
            self.assertEqual(set(row['capex']),set(map(str,range(2024,2027))))
            self.assertTrue(all(0 < v <= 100 for v in row['payout'].values()))


class CarrierHKTest(unittest.TestCase):
    def test_basis_period_and_units(self):
        def table(t, amount):
            return f"""<table><tr><th>项目（人民币百万元）</th><th>2027 {t}</th><th>2026 {t}</th></tr>
            <tr><td>营业收入</td><td>{amount}</td><td>3,400</td></tr>
            <tr><td>股东应占利润</td><td>−100</td><td>85</td></tr>
            <tr><td>租赁本金付款</td><td>-300</td><td>-200</td></tr></table>"""
        body=table('Q4','300')+table('半年度','600')+table('全年','5,600')
        def read(html,code='00941.HK'):
            return profiles.hk_record(profiles.Report(html),'2027 年度业绩分析',code,'example')
        self.assertFalse(read(body)['metrics'])
        self.assertFalse(read('<p>根据中国企业会计准则，另有IFRS公告</p>'+body)['metrics'])
        m=read('<meta name="carrier-hk-basis" content="HKFRS">'+body)['metrics']
        self.assertEqual(m['revenue']['now'],56)
        self.assertEqual(m['profit']['now'],-1)
        self.assertNotIn('lease',m)
        self.assertEqual(read('<p>根据国际财务报告准则编制</p>'+body,'00728.HK')['metrics']['lease']['now'],3)

    def test_hk_filter(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root/'reports').mkdir()
            codes=['600941.SH','00941.HK']
            reports=[]
            for code in codes:
                path='reports/'+code+'_2027一季度业绩分析.html'
                (root/path).write_text('<p>按IFRS编制</p><table><tr><th>项目／亿元</th><th>2027 Q1</th><th>2026 Q1</th></tr><tr><td>营业收入</td><td>100</td><td>50</td></tr></table>')
                reports.append(dict(href=path,label='2027 一季度业绩分析'))
            result=profiles.build(root,dict(companies=[dict(name='中国移动',codes=codes,reports=reports[::-1])]))
            rec=result['carriers']['mobile']['records']['2027Q1']
            self.assertTrue(rec['path'].startswith('reports/00941.HK_'))
            self.assertEqual(rec['metrics']['revenue']['now'],100)

    def test_receivables_date(self):
        def saldo(prior):
            text=f'<table><tr><th>期末／亿元</th><th>2027-06-30</th><th>{prior}</th></tr><tr><td>应收账款净额</td><td>102</td><td>100</td></tr></table>'
            return profiles.carrier_rows(profiles.Report(text),'2027 半年度业绩分析','00728.HK')
        self.assertFalse(saldo('2026-12-31'))
        self.assertEqual(saldo('2026-06-30')['ar']['prior'],100)
