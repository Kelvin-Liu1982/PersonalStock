from pathlib import Path
import re
import unittest

from framework import month_card


class FrameworkTests(unittest.TestCase):
    def test_generated_models(self):
        output=Path(__file__).resolve().parents[1]/'output'
        page=(output/'framework.html').read_text()
        terminal=(output/'index.html').read_text()
        self.assertNotIn('{{',page)
        self.assertNotIn('ledger',page)
        for n,title in enumerate(('年度供需平衡','月度供需平衡','周度市场判断'),1):
            self.assertIn(f'模型 0{n}</span><h2>{title}</h2>',page)
        for target in ('s08','s01','s00','s02','updates'):
            self.assertIn(f'index.html#{target}',page)
            self.assertIn(f'id="{target}"',terminal)
        headlines=re.findall(r'<strong class="reading">([^<]*)</strong>',page)
        self.assertEqual(len(headlines),4)
        for title in headlines[2:]:
            self.assertIn(title,terminal)

    def test_partial_month(self):
        rows={i:{'gap':None} for i in range(1,13)}
        rows[2]['gap']=0
        card=month_card('动力煤',rows,2026,4)
        self.assertIn('2 月行业差额',card)
        self.assertEqual(card.count('class="done"'),1)
        self.assertEqual(card.count('class="missing"'),3)
        self.assertEqual(card.count('class="later"'),8)
