import unittest
from datetime import date
from build_html import BASE, read
import annual
import weekly
from update_status import plan, shift


class StatusTests(unittest.TestCase):
    def setUp(self):
        self.data={n:read(next((BASE/'data').glob(f'0{n}_*[!义].json'))) for n in range(1,8)}
        self.book=read(BASE/'data/00_供需平衡.json')
        self.book['annual']=annual.load(BASE)
        self.book['weekly_sources']=read(BASE/'data/周度来源.json')
        self.book['signals']=weekly.inputs(self.data,self.book)

    def test_calendar(self):
        self.assertEqual(shift(date(2026,12,31),2,18),date(2027,2,18))
        self.assertEqual(shift(date(2026,12,31),1),date(2027,1,1))

    def test_links_and_periods(self):
        html=(BASE/'output/index.html').read_text()
        rows=plan(self.book,self.data)
        self.assertEqual(len(rows),len({r[0] for r in rows}))
        self.assertEqual({r[1]//10 for r in rows},set(range(8)))
        for label,target,period,rule,start,due,note in rows:
            self.assertIn(f'id="s{target:02d}"',html)
            if due:
                self.assertLessEqual(start,due)
        self.assertEqual(html.count('class="updateCard"'),len(rows))
        year=next(r[2] for r in rows if r[1]==8)
        self.assertEqual(int(year.split()[0]),max(r['year'] for r in self.book['annual']['动力煤'] if not r['forecast']))

    def test_no_weekly_carry_forward(self):
        self.book['signals'][1]['price']=weekly.Reading(None,None,None)
        row=next(r for r in plan(self.book,self.data) if r[0]=='秦港 Q5500 平仓价')
        self.assertEqual(row[2],'待补')
        self.assertIsNone(row[5])
