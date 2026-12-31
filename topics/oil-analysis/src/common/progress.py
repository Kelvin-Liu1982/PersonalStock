"""Only controlled messages cross the worker boundary. Never relay raw requests."""
import datetime as dt
import json
import os
from pathlib import Path
import queue
import re
import signal
import subprocess
import threading
import time

_emit_lock=threading.Lock()
PREFIX = '@oil-progress '
LOG = Path(__file__).resolve().parents[2]/'logs'/'collection.jsonl'


def emit(source, message, level='INFO'):
    item = dict(source=source, message=message, level=level)
    with _emit_lock:
        print(PREFIX+json.dumps(item, ensure_ascii=False), flush=True)


class Reporter:
    def __init__(self, command, path=LOG):
        self.command = command
        self.path = path
        self.start = time.monotonic()
        self.current = '准备'
        path.parent.mkdir(parents=True,exist_ok=True)
        if path.exists() and path.stat().st_size > 2_000_000:
            path.replace(path.with_suffix('.jsonl.1'))

    def __call__(self, source, message, level='INFO'):
        now = dt.datetime.now().astimezone()
        elapsed = round(time.monotonic()-self.start,1)
        if level!='WAIT':
            self.current=source
        line=dict(at=now.isoformat(timespec='seconds'), command=self.command, elapsed=elapsed,
                  source=source, message=message, level=level)
        with self.path.open('a',encoding='utf8') as f:
            print(json.dumps(line,ensure_ascii=False),file=f)
        print(f'{now:%H:%M:%S} +{elapsed:5.1f}s [{level}] {source}  {message}',flush=True)


def stream(argv, directory, report, timeout, heartbeat=15):
    """Drain merged pipes without blocking the deadline or interrupt handling."""
    lines=queue.Queue()
    proc=subprocess.Popen(argv,cwd=directory,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,
                          text=True,errors='replace',start_new_session=True)
    def pump():
        for line in proc.stdout:
            lines.put(line)
        lines.put(None)
    reader=threading.Thread(target=pump,daemon=True)
    reader.start()
    deadline=time.monotonic()+timeout
    diagnosis='WorkerError'
    try:
        while True:
            remaining=deadline-time.monotonic()
            if remaining<=0:
                raise subprocess.TimeoutExpired(argv,timeout)
            try:
                line=lines.get(timeout=min(heartbeat,remaining))
            except queue.Empty:
                if time.monotonic()<deadline:
                    report(report.current,'仍在运行，等待当前步骤返回','WAIT')
                continue
            if line is None:
                break
            if line.startswith(PREFIX):
                item=json.loads(line[len(PREFIX):])
                report(item['source'],item['message'],item['level'])
            else:
                match=re.match(r'^(\w+(?:Error|Exception)):',line)
                if match:
                    diagnosis=match.group(1)
        if proc.wait(timeout=max(0,deadline-time.monotonic())):
            raise RuntimeError(diagnosis)
    except BaseException:
        for sig in (signal.SIGTERM,signal.SIGKILL):
            try:
                os.killpg(proc.pid,sig)
            except ProcessLookupError:
                break
            try:
                proc.wait(timeout=2)
                reader.join(timeout=.3)
                if not reader.is_alive():
                    break
            except subprocess.TimeoutExpired:
                pass
        proc.wait()
        raise
    finally:
        reader.join(timeout=1)
        proc.stdout.close()
