from datetime import date
from types import SimpleNamespace
import unittest
from linkage import periods, monthly_signal, review_months, verdict, CORE


def signals(*changes):
    return {k:SimpleNamespace(direction=v) for k,v in zip(CORE,changes)}


class LinkageTests(unittest.TestCase):
    def test_snapshot(self):
        _,target=periods({'as_of':'2027-01-03'},None)
        self.assertEqual(target,date(2026,12,31))
        rows={11:{'gap':5},12:{'gap':1}}
        self.assertEqual(monthly_signal(2026,rows,target),(12,'环比趋紧',1))
        self.assertEqual(review_months(2026,rows,target),'')
        self.assertEqual(monthly_signal(2027,{1:{'gap':1}},target)[0],None)

    def test_incomplete(self):
        target=date(2026,11,30)
        rows={5:{'gap':1},10:{'estimate':{'gap':0}},11:{'gap':3,'forecast':True},12:{'gap':0}}
        self.assertEqual(monthly_signal(2026,rows,target),(5,'滞后 6 个月，仅作历史记录',None))
        self.assertEqual(review_months(2026,rows,target),'10 月、11 月')
        rows[10]={'gap':0}
        self.assertEqual(monthly_signal(2026,rows,target)[2],None)
        rows[11]={'gap':3}
        self.assertEqual(monthly_signal(2026,rows,target)[2],-1)
        del rows[10]
        self.assertEqual(monthly_signal(2026,rows,target)[1],'缺上月可比值')
        self.assertIsNone(monthly_signal(2026,{},target)[0])

    def test_cases(self):
        tight=signals(-1,1,-1,1)
        loose=signals(0,0,1,-1)
        self.assertEqual(verdict(-1,1,tight)[0],'三期一致')
        self.assertEqual(verdict(1,-1,loose)[0],'三期一致')
        self.assertIn('反弹',verdict(1,1,tight)[1])
        self.assertIn('转松',verdict(-1,-1,loose)[1])
        self.assertEqual(verdict(1,-1,tight)[0],'月周分歧')
        self.assertEqual(verdict(-1,None,loose)[0],'仅周度')
        self.assertEqual(verdict(None,1,tight)[0],'月周一致')
        self.assertEqual(verdict(1,0,tight)[0],'月度持平')
        self.assertEqual(verdict(1,1,signals(None,1,-1,1))[0],'周度待补')
        self.assertEqual(verdict(1,1,signals(1,-1,-1,1))[0],'周度分歧')
        self.assertEqual(verdict(1,1,signals(0,0,0,1))[0],'周度观察')
