import json
import unittest
from pathlib import Path

from research import settlement, price_effects

DATA = Path(__file__).resolve().parents[1] / 'data'
reports = json.loads((DATA/'05_价格政策.json').read_text())['settlement']['reports']


class TestSettlement(unittest.TestCase):
    def test_reconcile(self):
        for report in reports:
            actual,check,weights = settlement(report)
            self.assertAlmostEqual(sum(weights),1)
            self.assertEqual(round(actual),report['reported'])
            self.assertLess(abs(actual-check),0.5)
        self.assertEqual(round(settlement(reports[0])[0],2),440.74)

    def test_weights_exclude_totals(self):
        r = reports[0]
        with self.assertRaises(ValueError):
            settlement(dict(r,volumes=r['volumes']+[239.2],prices=r['prices']+[397]))

    def test_price_and_mix(self):
        effects = price_effects(*reports)
        self.assertAlmostEqual(sum(effects),settlement(reports[0])[0]-settlement(reports[1])[0])
        self.assertEqual([round(x,2) for x in effects],[16.20,1.86,0.53])
