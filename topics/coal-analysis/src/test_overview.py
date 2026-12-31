import unittest
import re
from pathlib import Path


class OverviewTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html=(Path(__file__).resolve().parents[1]/'output/index.html').read_text()
        cls.overview=cls.html.split('id="p00"')[1].split('id="p01"')[0]

    def test_removed_footers(self):
        for label in ['口径与来源','指标定义与接入状态','评价与来源']:
            self.assertNotIn(label,self.html)
        self.assertNotRegex(self.html,r'href="#s[0-7]x"')

    def test_navigation(self):
        ids=set(re.findall(r' id="([^"]+)"',self.html))
        self.assertEqual(self.html.count('class="subnav"'),8)
        for target in re.findall(r'href="#(s\d+)"',self.html):
            self.assertIn(target,ids)
        for n in range(1,8):
            self.assertRegex(self.overview,f'href="#s{n}\\d"')

    def test_peer_groups_and_presets(self):
        self.assertEqual(self.overview.count('data-peer-target='),2)
        self.assertEqual(self.overview.count('data-open-case='),3)
        self.assertEqual(self.overview.count('data-kind="平衡"'),2)

    def test_global_ticker(self):
        self.assertEqual(self.html.count('class="ticker"'),1)
        self.assertEqual(self.html.count('class="tk"'),6)
        self.assertNotIn('ticker0',self.html)
        strip=self.html.split('id="tabs"')[0].split('id="ticker"')[1].split('</nav>')[0]
        self.assertEqual(re.findall(r'href="#s(\d+)"',strip), ['51','35','41','52','33','41'])
        self.assertEqual(strip.count('周环比'),6)
        self.assertEqual(strip.count('<b>市场</b>'),2)
        self.assertEqual(strip.count('<b>样本</b>'),4)
        self.assertEqual(len(re.findall(r'class="period">\d{4}-W\d{2}',strip)),6)

    def test_weekly_view(self):
        weekly=self.overview.split('id="s00"')[1].split('</section>')[0]
        self.assertEqual(weekly.count('<article>'),2)
        self.assertEqual(weekly.count('下周观察'),2)
        self.assertEqual(weekly.count('class="weekRows"'),2)
        self.assertEqual(weekly.count('<a href='),6)
        self.assertNotIn('Q5500',weekly)
        self.assertNotIn('京唐港山西主焦煤',weekly)
