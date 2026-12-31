import json
import unittest
from pathlib import Path

from sectors import port_balance, logistics

DATA = Path(__file__).resolve().parents[1] / 'data'


def read(n):
    path = next(DATA.glob(f'0{n}_*[!义].json'))
    return json.loads(path.read_text())


class LogisticsTests(unittest.TestCase):
    def test_incomplete_flow(self):
        flow = read(4)['transport']['weekly_flow'][0]
        self.assertEqual(port_balance(flow), (65.1, None))

    def test_reconciliation(self):
        flow = dict(days=7, opening=120, closing=130, out=5, local_use=3, loss=1)
        flow['in'] = 7
        self.assertEqual(port_balance(flow), (14, 0))
        flow['loss'] = None
        self.assertIsNone(port_balance(flow)[1])

    def test_weekly_scope(self):
        d, season = read(4), read(3)['season']
        border = read(1)['coaldist']['imports']['weekly_proxy']
        page = logistics(d, season, border)
        for value in ['3,286.2','+65.10','未解释差额　待补','711.28','637.85']:
            self.assertIn(value,page)
        self.assertNotIn('10,071.5',page)  # 2025 年同期，不能混入本周
        self.assertNotIn('7,507',page)
        self.assertEqual(sum(r['val'] for r in d['stock']['ports']),2090)
        season['tiles'][0]['sn']='2026-12-18'
        self.assertIn('电厂异周，未纳入',logistics(d,season,border))
