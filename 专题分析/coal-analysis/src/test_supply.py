import calendar
import json
from pathlib import Path
import unittest

from sectors import supply

DATA = Path(__file__).resolve().parents[1] / 'data'


class TestSupply(unittest.TestCase):
    def setUp(self):
        self.data = json.loads((DATA / '02_供给产能.json').read_text())
        self.resource = json.loads((DATA / '01_资源煤种.json').read_text())

    def test_monthly_scope(self):
        o = self.data['output']
        self.assertEqual(o['months'], [f'{m}月' for m in range(3, 12)])
        self.assertEqual(len(o['sources']), len(o['months']) + 1)
        self.assertEqual(o['daily'], [round(v / calendar.monthrange(2026, m)[1])
                                     for m, v in enumerate(o['tonnes_10k'], 3)])
        self.assertEqual(o['output'], [v/10000 for v in o['tonnes_10k']])

    def test_weekly_and_capacity_scope(self):
        page = supply(self.data, self.resource)
        for label in ['462 家', '523 家', '5,990', '本周净损失 · 待补', '1–2月合计']:
            self.assertIn(label, page)
        self.assertNotIn('53.5', page)
        self.assertNotIn('90.7%', page)
