import json
import unittest
from pathlib import Path

from balance import calculate, models, series, weekly
from research import trend

book = json.loads((Path(__file__).resolve().parents[1] / 'data/00_供需平衡.json').read_text())


class TestBalance(unittest.TestCase):
    def test_thermal(self):
        rows = series(book['thermal'])
        gaps = [calculate(rows[i], 'thermal')['gap'] for i in range(1, 6)]
        self.assertEqual(gaps[-1], 2599)
        self.assertEqual(sum(gaps), -70)
        self.assertIsNone(calculate(rows[6], 'thermal')['gap'])

    def test_coking(self):
        rows = series(book['coking'])
        self.assertNotIn('domestic', rows[1])
        self.assertNotIn('domestic', rows[2])
        self.assertAlmostEqual(rows[6]['export_tonnes'], 13671.895)
        r = calculate(rows[10], 'coking')
        self.assertAlmostEqual(r['gap'], 54.4020524)
        self.assertIsNone(r['strict'])
        self.assertIsNone(r['theory'])

    def test_trade_coverage(self):
        rows = models(book, dict(months=[], thermal=[], coking=[]))
        for m in range(1, 12):
            t, c = rows['thermal'][m], rows['coking'][m]
            self.assertIsNotNone(t['trade'])
            self.assertIsNotNone(c['trade'])
            self.assertAlmostEqual(t['exports'] + c['exports'], t['all_exports'])
        self.assertEqual(rows['thermal'][6]['supply'], 34139)
        self.assertEqual(rows['thermal'][7]['supply'], 30010)
        self.assertIsNone(rows['thermal'][8]['supply'])
        self.assertEqual(rows['thermal'][11]['trade'], 2849.72)
        self.assertEqual(rows['coking'][11]['exports'], 0)
        self.assertAlmostEqual(rows['coking'][11]['trade'], 1137.6492237)
        for line in rows.values():
            self.assertIsNone(line[11]['gap'])
            self.assertIsNone(line[12]['trade'])

    def test_monthly_updates(self):
        rows = models(book, dict(months=[], thermal=[], coking=[]))
        c = rows['coking']
        for key in ('domestic','use'):
            self.assertEqual(sum(c[m]['estimate'][key] for m in (1,2)), book['coking']['ytd']['2'][key])
        self.assertAlmostEqual(c[1]['estimate']['gap'],5.65)
        self.assertAlmostEqual(c[2]['estimate']['gap'],-387.35)
        self.assertIsNone(c[1]['gap'])
        self.assertIsNone(c[2]['gap'])
        self.assertAlmostEqual(c[3]['gap'],177.4283292)
        for month in (4,6,7):
            self.assertFalse(c[month].get('derived'))
        self.assertEqual(c[7]['imports'],1361.59)
        self.assertEqual(rows['thermal'][4]['domestic'],29696.27)
        self.assertIsNone(rows['thermal'][10]['gap'])
        self.assertIn('1,323', rows['thermal'][10]['reference'])

    def test_inventory_scope(self):
        row = dict(domestic=12, clean_imports=2, clean_exports=0, use=10,
                   loss=1, start=4, end=6)
        self.assertIsNone(calculate(row, 'coking')['residual'])
        row['full_scope'] = True
        self.assertEqual(calculate(row, 'coking')['residual'], 1)

    def test_procurement(self):
        self.assertIsNone(weekly({'avg_burn': 2})['days'])
        w = dict(next_week_use=70, target_days=7, secured=20, inventory=80)
        self.assertIsNone(weekly(w)['gap'])
        w['available'] = 30
        self.assertEqual(weekly(w)['gap'], 10)
        w['inventory'] = 130
        self.assertEqual(weekly(w)['need'], 0)

    def test_weekly_samples(self):
        html = trend(dict(labels=['12-21','12-18','12-24'], vals=[10,20,30]), 1)
        self.assertIn('W51 20, W52 30', html)
        self.assertNotIn('W52 10', html)
