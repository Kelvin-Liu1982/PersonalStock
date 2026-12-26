"""Run the dashboard's offline checks in temporary copies. Never run the live price probe."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
GROUPS = ('python', 'node', 'browser')
ONLINE = {'verify_price_live.js'}


def discover():
    tools = ROOT/'tools'
    for test in sorted([tools/'check_eia_series.js', *tools.glob('verify_*.js'), *tools.glob('verify_*.py')]):
        if test.name in ONLINE:
            continue
        if test.suffix == '.py':
            group = 'python'
        else:
            group = 'browser' if 'playwright' in test.read_text(encoding='utf8') else 'node'
        yield group, test.relative_to(ROOT)


def run(item):
    group, test = item
    started = time.monotonic()
    with tempfile.TemporaryDirectory(prefix='oil-test-') as tmp:
        for folder in ('tools','src','data','config','calendar','tests','output','assets','Annual Outlook/data'):
            shutil.copytree(ROOT/folder, Path(tmp)/folder,
                            ignore=shutil.ignore_patterns('__pycache__','.DS_Store','node_modules'))
        shutil.copy2(ROOT/'run.py', tmp)
        env = dict(os.environ, OIL_TEST_PYTHON=sys.executable)
        env.pop('PYTHONOPTIMIZE', None)
        env.pop('OIL_SCREENSHOTS', None)
        env['NODE_PATH'] = os.pathsep.join(filter(None, [str(ROOT/'tools/node_modules'),
                                            str(ROOT/'node_modules'), env.get('NODE_PATH')]))
        if group == 'python':
            command = [sys.executable, '-m', 'tools.'+test.stem]
            if test.stem == 'verify_risk_validation':
                command = [sys.executable, str(test)]
        else:
            command = ['node', str(test)]
        with subprocess.Popen(command, cwd=tmp, env=env, start_new_session=True,
                              stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True) as proc:
            try:
                output, _ = proc.communicate(timeout=300)
                code = proc.returncode
            except subprocess.TimeoutExpired:
                os.killpg(proc.pid, signal.SIGKILL)
                output, _ = proc.communicate()
                output += '\nExceeded 300 seconds'
                code = 124
    print(f'{"FAIL" if code else "PASS"} {group} {test.name} {time.monotonic()-started:.1f}s'
          + (f' (exit {code})\n{output}' if code else ''), flush=True)
    return code == 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--group', choices=GROUPS, help='Default: all offline groups')
    args = parser.parse_args()
    groups = (args.group,) if args.group else GROUPS
    items = [(g,t) for g,t in discover() if g in groups]
    if any(not any(g == name for g,_ in items) for name in groups):
        parser.error('empty test group')
    print('Excluded network probe:', ', '.join(sorted(ONLINE)), flush=True)
    with ThreadPoolExecutor(max_workers=3) as pool:
        results = list(pool.map(run, items))
    for name in groups:
        checks = [ok for (g,_),ok in zip(items,results) if g == name]
        print(f'{name}: {sum(checks)}/{len(checks)}')
    print(f'Offline: {sum(results)}/{len(results)}')
    return 0 if all(results) else 1


if __name__ == '__main__':
    sys.exit(main())
