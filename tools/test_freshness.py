import json
import tempfile
import unittest
from pathlib import Path
import freshness as f


class MonitorTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.page = self.root/'example.html'
        self.page.write_text('季度 2020Q1–2026Q2 行情快照 2026-12-24')
        self.data = dict(topics=[],companies=[dict(name='样例',codes=['000001.SZ'],
                                                 dashboard='example.html',reports=[])])

    def report(self,year,period):
        path = year+period+'.html'
        (self.root/path).write_text('公告日：2026-10-24')
        self.data['companies'][0]['reports'].append(dict(label=year+' '+period+'业绩分析',href=path))

    def test_baseline_and_revision(self):
        initial = f.collect(self.root,self.data,{})
        self.assertFalse(initial['events'])
        self.assertEqual(initial['items'][0]['period'],'2026Q2')
        self.assertEqual(f.collect(self.root,self.data,initial),initial)
        self.page.write_text('季度 2020Q1–2026Q2 修订')
        changed = f.collect(self.root,self.data,initial)
        self.assertIn('期次未变',changed['events'][0]['change'])
        self.page.write_text('季度 2020Q1–2026Q3')
        new = f.collect(self.root,self.data,changed)
        self.assertIn('2026Q2 → 2026Q3',new['events'][0]['change'])
        self.assertEqual(f.collect(self.root,self.data,new),new)

    def test_publication_and_lag(self):
        self.report('2026','三季度')
        snapshot = f.collect(self.root,self.data,{})
        dashboard,report = snapshot['items']
        self.assertEqual(report['published'],'2026-10-24')
        self.assertEqual(dashboard['issues'][0][0],'待核对')
        self.report('2026','半年度')
        self.data['companies'][0]['reports'].reverse()
        changes = f.collect(self.root,self.data,snapshot)['events']
        self.assertTrue(any(e['change'].startswith('补录') for e in changes))

    def test_unknown_period_and_manual_status(self):
        self.page.write_text('编制 2026-11-20')
        result = f.collect(self.root,self.data,{})['items'][0]
        self.assertFalse(result['period'])
        cfg = self.root/'registry/status.json'
        cfg.parent.mkdir()
        cfg.write_text(json.dumps({'example.html':{'issues':[['尚未披露','来源说明']]}}))
        self.assertEqual(f.collect(self.root,self.data,{})['items'][0]['issues'][0][0],'尚未披露')

    def test_review_dates(self):
        self.assertEqual(f.next_check('2026-12-25'),'2027-01-01')
        self.assertEqual(f.next_check('2026-12'),'2027-01-31')
        self.assertEqual(f.next_check('2028-01'),'2028-02-29')
        self.assertEqual(f.next_check('2026Q3'),'2027-04-30')

    def test_conflict_and_missing(self):
        run = self.root/f.SOURCES[0]
        run.parent.mkdir(parents=True)
        i = {'issues':[]}
        f.topic_info(self.root,i,'','oil')
        self.assertEqual(i['issues'][0][0],'部分缺失')
        run.write_text(json.dumps({'asOf':'2026-12-22','status':'更新失败'}))
        i = {'issues':[]}
        f.topic_info(self.root,i,'"latest_date": "2026-12-21"','oil')
        self.assertEqual({k for k,v in i['issues']},{'来源冲突','更新失败'})

if __name__ == '__main__':
    unittest.main()
