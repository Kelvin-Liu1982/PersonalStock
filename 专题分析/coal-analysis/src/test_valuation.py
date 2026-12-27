import json
import unittest
from pathlib import Path

from research import sales_margins

DATA = Path(__file__).resolve().parents[1] / 'data'
reports = json.loads((DATA/'05_价格政策.json').read_text())['settlement']['reports']
finance = json.loads((DATA/'06_成本估值.json').read_text())


class TestValuation(unittest.TestCase):
    def test_sales(self):
        for report, expected in zip(reports, [[41214,1709,42923],[41328,415,41743]]):
            rows = sales_margins(report, finance['sales'])
            for (vol, income, cost, margin), gross in zip(rows,expected):
                self.assertAlmostEqual(margin*vol,gross)
                self.assertEqual(income-cost,gross)
        self.assertEqual(round(sales_margins(reports[0],finance['sales'])[0][-1],2),168.70)
        self.assertAlmostEqual(sum(finance['clients']),reports[0]['volume'])

    def test_income_mismatch(self):
        with self.assertRaises(ValueError):
            sales_margins(dict(reports[0],income=132310),finance['sales'])

    def test_surplus(self):
        cash = {r['name']:r['val'] for r in finance['cash']['bars']}
        self.assertEqual({c:round(cash[c]-r['investment'],2) for c,r in finance['cash_out'].items()},
                         {'中国神华':455.19,'陕西煤业':296.94,'中煤能源':119.65})
