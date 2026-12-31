from datetime import timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from test_weekly import WEEK,signals
from weekly import Reading,assess
from weekly_history import measure,evaluate,save


def prior(*values):
    return {(WEEK-timedelta(weeks=i)).strftime('%G-W%V'):v for i,v in enumerate(values,1)}


class HistoryTests(unittest.TestCase):
    def price(self,value,delta,history):
        return measure('thermal','price',Reading(value,delta,WEEK),WEEK,history)

    def test_threshold(self):
        self.assertEqual(self.price(100.99,.99,{}).direction,0)
        self.assertEqual(self.price(101,1,{}).direction,1)
        self.assertEqual(self.price(99,-1,{}).direction,-1)
        self.assertIsNone(self.price(10,10,{}).direction)
        self.assertEqual(measure('thermal','supply',Reading(83,.49,WEEK),WEEK,{}).direction,0)
        self.assertEqual(measure('thermal','port',Reading(2000,-1,WEEK),WEEK,{}).direction,-1)

    def test_trend(self):
        e=self.price(102,.2,prior(101.8,101,100))
        self.assertEqual((e.trend,e.direction),(1,1))
        self.assertEqual(self.price(98,-.2,prior(98.2,99,100)).trend,-1)
        self.assertEqual(self.price(102,.2,prior(101.8,102,100)).trend,0)
        self.assertEqual(self.price(102,.2,prior(101.8,101.6,101.5)).direction,0)
        gap=self.price(102,.2,prior(101.8,None,101,100))
        self.assertEqual((gap.direction,gap.trend,gap.weeks),(0,None,2))

    def test_rank_exclusions(self):
        h=prior(*([100]*25))
        h[WEEK.strftime('%G-W%V')]=99
        h[(WEEK+timedelta(weeks=1)).strftime('%G-W%V')]=99
        h[(WEEK-timedelta(weeks=53)).strftime('%G-W%V')]=99
        self.assertIsNone(self.price(100,1,h).rank)
        self.assertEqual(self.price(100,0,prior(*([100]*26))).rank,50)
        self.assertEqual(self.price(100,0,prior(*([90]*60))).count,52)

    def test_high_inventory_and_neutral_noise(self):
        line=signals(1,-1,1,-1)
        metrics=evaluate('thermal',line,WEEK,{'inventory':prior(*([80]*26))})
        self.assertIn('历史高位',assess('thermal',line,WEEK,metrics)[2])
        for kind in ('coking','thermal'):
            line=signals(.01,-.01,.01,-.01)
            metrics=evaluate(kind,line,WEEK,{key:prior(*([80]*26)) for key in line})
            title,note,watch=assess(kind,line,WEEK,metrics)
            self.assertIn('平稳',title)
            self.assertNotIn('高位',note+watch)

    def test_archive_same_week(self):
        with TemporaryDirectory() as temp:
            path=Path(temp)/'history.json'
            h={'thermal':{'price':prior(100,90)}}
            save(path,h)
            first=path.stat().st_mtime_ns
            save(path,h)
            self.assertEqual(first,path.stat().st_mtime_ns)

    def test_archive_window_and_sources(self):
        from balance import weekly_archive
        h={'thermal':{'price':{**prior(101,None,102),'2026-W52':111}}}
        src={'thermal':{'price':{'2026-W51':dict(value=101,date='2026-12-18',
                    method='直接披露',url='https://example.org/doc')}}}
        book=dict(history=h,weekly_sources=src)
        html=weekly_archive(book,WEEK)
        self.assertIn('已收录 2/624',html)
        self.assertEqual(html.count('<span>待补</span>'),622)
        self.assertIn('2025-W52',html)
        self.assertNotIn('2026-W52',html)
        self.assertIn('https://example.org/doc',html)
        h['thermal']['price']['2026-W51']=103
        self.assertNotIn('https://example.org/doc',weekly_archive(book,WEEK))

    def test_friday_comparison_does_not_fill_price_history(self):
        from balance import weekly_archive
        book={'weekly_sources':{'cctdFriday':{'values':prior(1017)}}}
        html=weekly_archive(book,WEEK)
        self.assertNotIn('CCTD 周五价',html)
        self.assertNotIn('1,017',html)
        self.assertIn('已收录 0/624',html)
        self.assertEqual(html.count('<span>待补</span>'),624)

    def test_port_backcalculation(self):
        from build_html import BASE,read
        from weekly_inputs import monday
        port=read(BASE/'data/周度来源.json')['thermal']['port']
        for week,row in port.items():
            if row['method']!='周环比反算':
                continue
            following=(monday(week)+timedelta(weeks=1)).strftime('%G-W%V')
            self.assertEqual(port[following]['value'],row['next'])
            value=row['value']
            matches=[n for n in range(value-1,value+2)
                     if round(100*(row['next']/n-1),2)==row['pct']]
            self.assertEqual(matches,[value])

    def test_qinhuangdao_single_series(self):
        from build_html import BASE,read
        from sectors import price_ratio_rows
        sources=read(BASE/'data/周度来源.json')
        self.assertNotIn('cctdFriday',sources)
        prices=read(BASE/'data/周度历史.json')['thermal']['price']
        for week,row in sources['thermal']['price'].items():
            self.assertEqual(prices[week],row['value'])
        ratio=read(BASE/'data/01_资源煤种.json')['coaldist']['ratio']
        rows=price_ratio_rows(ratio,prices)
        self.assertEqual(rows[-1][2],format(read(BASE/'data/05_价格政策.json')['spot']['series']['vals'][-1],','))
        self.assertEqual(price_ratio_rows(ratio,{})[-1][2:],('待补','待补'))
