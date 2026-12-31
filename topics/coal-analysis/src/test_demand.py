import json
import unittest
from pathlib import Path

from sectors import demand


class TestDemand(unittest.TestCase):
    def setUp(self):
        self.data = json.loads((Path(__file__).resolve().parents[1] / 'data/03_需求耗煤.json').read_text())

    def test_reporting_periods(self):
        rows = self.data['industry']
        self.assertEqual([r['period'] for r in rows], ['1–2月']+[f'{i}月' for i in range(3,12)])
        self.assertEqual(self.data['power']['fire_yoy']['vals'], [r['thermal'][1] for r in rows[1:]])
        for r in rows:
            self.assertTrue(r['source'].startswith('https://www.stats.gov.cn/'))
            for key in ['thermal','hydro','wind','solar','nuclear','coke','iron','cement']:
                amount, change = r[key]
                self.assertGreater(amount,0)
                self.assertIsInstance(change,(int,float))

    def test_demand_scope(self):
        page = demand(self.data)
        self.assertEqual(page.count('data-demand='),10)
        for value in ['31,869','304.1','高炉喷吹','另核玻璃','待补','不输出全国耗煤合计']:
            self.assertIn(value,page)
        for old in ['47,343','≈23.1','≈2.08','火电发电量 × 供电煤耗']:
            self.assertNotIn(old,page)
