import json
import unittest
from pathlib import Path

from peers import metrics,compare

DATA=Path(__file__).resolve().parents[1]/'data'
rows=json.loads((DATA/'06_成本估值.json').read_text())['peers']


class PeerTests(unittest.TestCase):
    def test_panels(self):
        self.assertEqual([x['group'] for x in rows],[0,0,0,1,1,1])
        self.assertEqual(len({x['code'] for x in rows}),6)
        for x in rows:
            self.assertEqual(len(x['annual']),5)
            self.assertIn('2026 中报',x['urls'])
            self.assertIn('2025 年报',x['urls'])

    def test_product_costs(self):
        a,b,c,hk,sx,pm=map(metrics,rows)
        self.assertEqual(round(a['gross'],2),168.70)
        self.assertEqual(c['unit'],285.69)
        self.assertAlmostEqual(b['gross']*b['volume']/10000,b['income']-b['cost'])
        self.assertAlmostEqual(pm['gross']*pm['volume']/10000,19.0243)
        self.assertNotIn('gross',hk)
        self.assertNotIn('gross',sx)
        self.assertNotIn('class="best"',compare([hk,sx,pm],('单位成本','unit','','low')))

    def test_surplus_and_dividends(self):
        group=list(map(metrics,rows))
        self.assertEqual([round(x['surplus'],2) for x in group],[250.85,136.35,30.64,9.77,4.85,-3.07])
        for x in group:
            self.assertAlmostEqual(x['cover']*x['dividend'],x['annualCash']-x['annualCapex'])
        self.assertEqual(max(group[:3],key=lambda x:x['rate'])['name'],'陕西煤业')
        self.assertEqual(max(group[3:],key=lambda x:x['rate'])['name'],'首钢资源')
