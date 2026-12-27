from pathlib import Path
import unittest
import annual


class AnnualTest(unittest.TestCase):
    def test_report(self):
        series = annual.load(Path(__file__).resolve().parents[1])
        for rows in series.values():
            self.assertEqual([annual.label(r) for r in rows], ['2019','2020','2021','2022','2023','2024','2025','2026E','2027E'])
        for name, gaps in [
            ('动力煤', [2963,-1030,-2035,22573,13741,11037,7952,-9991,1658]),
            ('炼焦煤', [185,-82,-91,90,207,676,-212,-1211,551]),
        ]:
            self.assertEqual([r['gap'] for r in series[name]], gaps)
            self.assertTrue(all(v is None for v in series[name][0]['growth'].values()))
        self.assertAlmostEqual(series['炼焦煤'][5]['growth']['净进口量'], 12153/10214-1)
        self.assertEqual(annual.render(series).count('data-annual="2025" >'), 2)

        for name, totals in [
            ('动力煤', [(427832,419880), (401721,411713), (414419,412760)]),
            ('炼焦煤', [(59697,59909), (57613,58824), (58199,57647)]),
        ]:
            self.assertEqual([(r['supply'],r['use']) for r in series[name][-3:]], totals)
        # Report growth rates use unrounded inputs, so retain its published percentages.
        self.assertAlmostEqual(series['动力煤'][-2]['growth']['净进口量'], -0.119)
        self.assertAlmostEqual(series['炼焦煤'][-1]['growth']['炼焦用煤量'], -0.02)

        main, outlook = annual.render(series).split('<details class="annualDetails outlook">')
        self.assertEqual(main.count('data-year='), 14)
        self.assertNotIn('2026E', main)
        self.assertNotIn('复算', main)
        self.assertEqual(main.count('<small>—</small>'), 11)
        self.assertIn('2027E', outlook)
