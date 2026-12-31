"""运行 python3 tools/test_anp_updates.py。所有写入都在临时副本内。"""
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from openpyxl import load_workbook

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
import fetch_anp as field
import fetch_anp_facility as facility
import paths


def sample(month, usable=True):
    return dict(month=month, usable=usable, buz_kbd=300, eco_kbd=800, tot_kbd=1100,
                gas_mm3d=44, wells=60, national_kbd=4400 if usable else 100)


def snapshot(path):
    wb = load_workbook(path)
    return {ws.title: list(ws.values) for ws in wb}


class UpdateTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "04.xlsx"
        shutil.copyfile(paths.XLSX_BRAZIL, self.path)
        for mod, attr in [(field, "OUT_XLSX"), (paths, "XLSX_BRAZIL")]:
            change = patch.object(mod, attr, self.path)
            change.start()
            self.addCleanup(change.stop)
        self.original = self.path.read_bytes()
        self.before = snapshot(self.path)

    def test_field_partial_and_repeat(self):
        rows = [sample("2026-02", False), sample("2026-03"), sample("2099-09")]
        field.write_xlsx(rows)
        after = snapshot(self.path)
        for name in ("参数与来源", "Mero分设施", "Búzios分设施"):
            self.assertEqual(after[name], self.before[name])
        for name in ("月度产量", "数据质量"):
            actual = {r[0]: r for r in after[name][1:]}
            for old in self.before[name][1:]:
                if old[0] != "2026-03":
                    self.assertEqual(actual[old[0]], old)
            self.assertEqual(after[name][-1][0], "2099-09")
        self.assertEqual(dict((r[0], r[3]) for r in after["月度产量"])["2026-03"], 1100)
        self.assertEqual(next(self.path.parent.glob("_bak*")).read_bytes(), self.original)
        saved = self.path.read_bytes()
        field.write_xlsx(rows)
        self.assertEqual(self.path.read_bytes(), saved)

    def test_facility_conflict_and_new_month(self):
        inputs = []
        for name in ("Mero分设施", "Búzios分设施"):
            old = list(self.before[name][-1])
            old[2] = "待补"
            inputs.append([old, ["2099-11", *self.before[name][-1][1:]]])
        facility.write(*inputs)
        after = snapshot(self.path)
        for name, rows in self.before.items():
            self.assertEqual(after[name][:len(rows)], rows)
        for name in ("Mero分设施", "Búzios分设施"):
            self.assertEqual(after[name][-1][0], "2099-11")
        saved = self.path.read_bytes()
        facility.write(*inputs)
        self.assertEqual(self.path.read_bytes(), saved)

    def test_missing_and_bad_inputs(self):
        with patch.object(facility, "ANP_DIR", self.path.parent):
            with self.assertRaises(ValueError):
                facility.write(*facility.build())
        for rows in ([], [sample("2026-01", False)], [sample("2026-01")]*2):
            with self.assertRaises(ValueError):
                field.write_xlsx(rows)
        with self.assertRaises(ValueError):
            facility.write([["2099-11", 0] + ["待补"]*10], [["2099-11", 0] + ["待补"]*13])
        self.assertEqual(self.original, self.path.read_bytes())

    def test_save_failure(self):
        with patch("anp_workbook.Workbook.save", side_effect=OSError("disk full")):
            with self.assertRaises(OSError):
                field.write_xlsx([sample("2099-09")])
        self.assertEqual(self.original, self.path.read_bytes())
        self.assertEqual(list(self.path.parent.iterdir()), [self.path])

    def test_corrupt_temporary_file(self):
        from zipfile import BadZipFile
        with patch("anp_workbook.Workbook.save", return_value=None):
            with self.assertRaises(BadZipFile):
                field.write_xlsx([sample("2099-09")])
        self.assertEqual(self.original, self.path.read_bytes())

    def test_initialize_then_backfill(self):
        self.path.unlink()
        field.write_xlsx([sample("2026-01"), sample("2026-03")])
        field.write_xlsx([sample("2026-02")])
        for name in ("月度产量", "数据质量"):
            self.assertEqual([r[0] for r in snapshot(self.path)[name][1:]],
                             ["2026-01", "2026-02", "2026-03"])


if __name__ == "__main__":
    unittest.main()
