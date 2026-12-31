"""使用临时目录测试，不修改真实研究页。"""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import research


class RegistryTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.output = self.root / 'registry/catalog.js'
        self.config = self.root / 'registry/research.json'
        mock = patch.multiple(research, ROOT=self.root, CONFIG=self.config, OUTPUT=self.output)
        mock.start()
        self.addCleanup(mock.stop)
        self.write('index.html','<script src="registry/catalog.js"></script>')
        self.write('common/research-nav.js','// navigation')
        self.write('topics/示例/output/index.html','<title>示例</title>')
        self.write('companies/company/output/index.html','<title>示例公司 · 追踪</title>')
        self.write('registry/research.json',json.dumps({'companies':[], 'topics':[]}))
        self.report = self.write('reports/000001.SZ_2026年度业绩分析.html',
                                 '<title>示例公司 · 2026 年报</title>\r\n<body></body>')
        research.build()

    def write(self, name, text):
        path = self.root / name
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_bytes(text.encode())
        return path

    def catalog(self):
        return json.loads(self.output.read_text()[len(research.PREFIX):].rstrip(';\n'))

    def test_company_directory_and_watch(self):
        original = self.root / 'companies/company/output/index.html'
        for target in ('new-dashboard.html', 'output/new-dashboard.html', 'output/index.html'):
            page = self.write('companies/new/'+target, original.read_text())
            original.unlink()
            weekly = self.write('companies/new/output/sample-weekly.html', '<title>周报</title>')
            research.build(allow_removed=True)
            self.assertEqual(self.catalog()['companies'][0]['dashboard'],research.relative(page))
            self.assertIn(page, research.signature())
            self.assertIn(weekly, research.signature())
            research.build(check=True)
            original = page

    def test_discovery_and_rebuild(self):
        data = self.catalog()
        self.assertEqual(data['topics'][0]['id'], '示例')
        self.assertEqual(data['companies'][0]['dashboard'],'companies/company/output/index.html')
        before = self.report.read_bytes()
        research.build(check=True)
        self.assertEqual(self.report.read_bytes(), before)
        self.report.write_bytes(research.NAV.sub(b'', before))
        with self.assertRaisesRegex(ValueError, '需刷新'):
            research.build(check=True)
        research.build()
        self.assertEqual(self.report.read_bytes(), before)
        self.write('reports/000001.SZ_2027一季度业绩分析.html','<title>示例公司</title>')
        research.build()
        self.assertEqual(len(self.catalog()['companies'][0]['reports']), 2)

    def test_grouped_topic(self):
        other = 'topics/附属/index.html'
        self.write(other, '<title>另一研究页</title>')
        topic = dict(id='example', name='示例', navigationOnly=True, relations={}, branches=[
            dict(id='example', name='主研究', label='主研究', path='topics/示例/output/index.html'),
            dict(id='detail', name='另一研究页', label='附属', path=other)])
        self.config.write_text(json.dumps(dict(companies=[], topics=[topic])))
        research.build()
        data = self.catalog()
        self.assertEqual(len(data['topics']), 1)
        self.assertEqual(data['topics'][0]['pages'], {'另一研究页':other})
        self.assertEqual([item['topic'] for item in data['monitor']['items'] if item['path']==other], ['detail'])
        research.build(check=True)

    def test_shared_topic_keeps_individual_monitor_paths(self):
        branches = [dict(id=key, name=key, path=key+'.html')
                    for key in ('drewry', 'alphaliner', 'sse')]
        topic = dict(id='shipping', name='航运周报', sharedMonitorTopic=True,
                     path=branches[0]['path'], branches=branches,
                     pages={b['name']:b['path'] for b in branches[1:]})
        items = list(research.freshness.entries(dict(topics=[topic], companies=[])))
        self.assertEqual([i['id'] for i in items], [b['path'] for b in branches])
        self.assertEqual({i['topic'] for i in items}, {'shipping'})

    def test_removed_file(self):
        old = self.output.read_bytes()
        self.report.unlink()
        with self.assertRaisesRegex(ValueError,'原有入口消失'):
            research.build()
        self.assertEqual(old,self.output.read_bytes())

    def test_broken_asset(self):
        self.report.write_text('<title>示例公司</title><a href="missing.pdf#page=1">引用</a>')
        with self.assertRaisesRegex(ValueError,'missing.pdf'):
            research.build()
        self.assertNotIn('research-nav',self.report.read_text())

    def test_unknown_relation(self):
        data = self.catalog()
        data['topics'][0]['relations'] = {'业务':['999999.SH']}
        self.config.write_text(json.dumps(data))
        with self.assertRaisesRegex(ValueError,'未知代码'):
            research.build()

    def test_duplicate_period(self):
        data = self.catalog()
        data['companies'][0]['codes'].append('00001.HK')
        self.config.write_text(json.dumps(data))
        self.write('reports/00001.HK_2026年度业绩分析.html','<title>示例公司</title>')
        with self.assertRaisesRegex(ValueError,'报告期重复'):
            research.build()


if __name__ == '__main__':
    unittest.main()
