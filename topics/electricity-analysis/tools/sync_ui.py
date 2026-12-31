"""兼容原命令。默认同步当前项目，--check 只读检查。"""
from pathlib import Path
import runpy


if __name__ == '__main__':
    tool = Path(__file__).resolve().parents[3] / 'tools/topic_ui.py'
    runpy.run_path(str(tool))['main']('electricity')
