import unittest
from datetime import date, timedelta
from itertools import product
from weekly import CORE, Reading, assess, monday, series, sample

WEEK=date(2026,12,21)


def signals(s,d,i,p,**extra):
    return {k:Reading(100,v*3,WEEK) for k,v in {**dict(zip(CORE,(s,d,i,p))),**extra}.items()}


class WeeklyTests(unittest.TestCase):
    def test_all_directions(self):
        for kind in ('thermal','coking'):
            titles=set()
            for changes in product((-1,0,1),repeat=4):
                with self.subTest(kind=kind,changes=changes):
                    title,note,watch=assess(kind,signals(*changes),WEEK)
                    titles.add(title)
                    self.assertNotIn('暂缓',title)
                    self.assertTrue(note and watch)
            self.assertEqual(len(titles),81)

    def test_tight_loose_conflict(self):
        for kind in ('thermal','coking'):
            def read(*changes):
                return assess(kind,signals(*changes),WEEK)
            self.assertIn('均支持供需趋紧',read(-1,1,-1,1)[1])
            self.assertIn('均支持供需趋松',read(1,-1,1,-1)[1])
            self.assertIn('暂不确认',read(0,1,-1,-1)[1])
            self.assertIn('到货',read(-1,1,1,1)[1])
            self.assertIn('均未达到',read(0,0,0,0)[1])
            self.assertNotEqual(read(-1,1,-1,1)[2],read(1,-1,1,-1)[2])

    def test_terminal_and_port(self):
        a=signals(-1,1,1,1,days=-1,port=-1)
        _,note,watch=assess('thermal',a,WEEK)
        self.assertIn('补库压力上升',note)
        self.assertIn('可用天数',watch)
        a['days']=Reading(15,1,WEEK)
        self.assertNotIn('补库压力上升',assess('thermal',a,WEEK)[1])

    def test_profit_turn(self):
        a=signals(-1,-1,1,-1,mills=-1)
        for v,delta,msg in [(52,90,'扭亏'),(-38,-90,'转亏'),(0,45,'盈亏平衡')]:
            a['profit']=Reading(v,delta,WEEK)
            self.assertIn(msg,assess('coking',a,WEEK)[1])

    def test_stale_or_missing(self):
        for k in CORE:
            for r in [Reading(None,2,WEEK),Reading(1,None,WEEK),Reading(1,2,WEEK-timedelta(days=7))]:
                a=signals(-1,1,1,1)
                a[k]=r
                for kind in ('thermal','coking'):
                    self.assertIn('暂缓',assess(kind,a,WEEK)[0])

    def test_calendar(self):
        self.assertEqual(monday('2026-W52'),WEEK)
        self.assertEqual(monday('2026-12-25周'),WEEK)
        for prior,delta in [('12-31',20),('12-24',None),('01-04',None)]:
            r=series(dict(labels=[prior,'01-06'],vals=[100,120]),'2027-01-08')
            self.assertEqual(r.delta,delta)
        self.assertIsNone(sample({'sn':'2026-12-25 · 同比 +23','v':'8'}).delta)

    def test_roll_forward(self):
        from build_html import BASE, read, global_ticker
        from weekly import inputs
        from balance import weekly_view
        data={n:read(next((BASE/'data').glob(f'0{n}_*[!义].json'))) for n in range(1,7)}
        book=read(BASE/'data/00_供需平衡.json')
        book['as_of']='2027-01-01'
        book['signals']=inputs(data,book)
        self.assertEqual(weekly_view(book,data).count('暂缓判断'),2)
        # 新年的 1 月 1 日仍属于上一 ISO 年的第 53 周。
        data[2]['output']['sample'].update(date='2026-12-31周',prev_date='12-25周',chg=2)
        data[3]['season']['tiles'][0].update(v='200',sn='2026-12-31 · 周 −15.7')
        book['weekly']['thermal'].update(week='2026-W53',stock_change=50,avg_burn=200,days_change=1)
        data[5]['meta']['updated']='2027-01-01'
        data[5]['spot']['series'].update(labels=['12-24','12-31'],vals=[1093,1050])
        book['signals']=inputs(data,book)
        html=weekly_view(book,data)
        self.assertEqual(html.count('暂缓判断'),1)
        self.assertIn('供应增加、需求回落',html)
        self.assertIn('均支持供需趋松',html)
        self.assertIn('2026-W53',html)
        self.assertIn('-43 元/吨',global_ticker(book))
        data[5]['spot']['series']['labels'][0]='12-17'
        book['signals']=inputs(data,book)
        self.assertEqual(weekly_view(book,data).count('暂缓判断'),2)
        self.assertNotIn('-43 元/吨',global_ticker(book))
