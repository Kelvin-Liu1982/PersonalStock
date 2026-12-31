"""离线验证三份周报。所有构建都在临时目录内执行。"""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
REPORTS = ("Drewry", "Alphaliner", "SSE")


class WeeklyBuildTests(unittest.TestCase):
    def build(self, root, *args):
        subprocess.run([sys.executable, "-B", "src/build_weekly_pages.py", *args],
                       cwd=root, check=True, stdout=subprocess.PIPE)

    def test_standalone_and_single_report(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            src = root / "src"
            src.mkdir()
            for pattern in ("build_weekly_pages.py", "topic.css", "weekly*", "sse_weekly_template.html"):
                for asset in (ROOT / "src").glob(pattern):
                    shutil.copy(asset, src)
            data = root / "source-data"
            data.mkdir()
            for name in REPORTS:
                shutil.copy(ROOT / "source-data" / f"中远海控_{name}周报数据.xlsx", data)
            self.build(root)
            pages = {name: root / "output" / f"{name.lower()}-weekly.html" for name in REPORTS}
            baseline = {name: page.read_bytes() for name, page in pages.items()}
            for name, page in pages.items():
                with self.subTest(report=name):
                    html = baseline[name].decode()
                    self.assertEqual(html.count("<style>"), 1)
                    self.assertIn((src / "weekly.js").read_text(encoding="utf-8"), html)
                    self.assertNotRegex(html, r"__[A-Z_]+__")
                    self.assertIn(f'data-report="{name}"', html)
                    for layout in ("series", "sse"):
                        css = (src / f"weekly_{layout}.css").read_text(encoding="utf-8")
                        self.assertEqual(css in html, (name == "SSE") == (layout == "sse"))
                    # 只提供对应的工作簿，另外两页写入哨兵以检测误覆盖。
                    for book in data.glob("*.xlsx"):
                        book.unlink()
                    shutil.copy(ROOT / "source-data" / f"中远海控_{name}周报数据.xlsx", data)
                    for target in pages.values():
                        target.write_bytes(b"unchanged")
                    self.build(root, "--only", name.lower())
                    for target in pages.values():
                        expected = baseline[name] if target == page else b"unchanged"
                        self.assertTrue(target.read_bytes() == expected, target.name)


if __name__ == "__main__":
    unittest.main()
