"""CLI and transport regression. No live endpoints."""
import contextlib
import io
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import tempfile
import threading
import time
from unittest.mock import patch

import run
from src.common import http, progress
from src.fetch.supply import eia_weekly as eia
from src.pipeline import operations as op, schedule

def check_commands():
    for scope in ('--weekly','--monthly'):
        with patch.object(op.tx,'recover',side_effect=AssertionError('read-only')), \
             patch.object(op,'stream',side_effect=AssertionError('no worker')), \
             contextlib.redirect_stdout(io.StringIO()) as output:
            assert op.execute('check',[scope],sys.executable)==0
            plan=json.loads(output.getvalue())
            keys={'weekly'} if scope=='--weekly' else set(schedule.CFG['monthly'])
            assert set(plan['tasks'])<=keys
        for verb in ('update','retry','check'):
            with patch.object(sys,'argv',['run.py',verb,scope]),patch.object(run,'_dataset_python',return_value=sys.executable), \
                 patch.object(op,'execute',return_value=0) as execute:
                assert run.main()==0
                execute.assert_called_once_with(verb,[scope],sys.executable)
    with patch.object(sys,'argv',['run.py','build','--weekly']),contextlib.redirect_stderr(io.StringIO()) as err:
        assert run.main()==2 and '--retry-week' in err.getvalue()

def check_transport():
    secret='never-print-this-key'
    value=b'{"response":{"data":[{"period":"2024-01-05","value":"123"}]}}200'
    def attempt(first,expected):
        with patch.object(http.subprocess,'check_output',side_effect=[first,value]) as wire, \
             patch.object(time,'sleep'), patch.object(eia.config,'EIA_KEY',secret), \
             contextlib.redirect_stdout(io.StringIO()) as output:
            got=eia.fetch(keys=['total'])
        assert wire.call_count==expected
        assert ('2024-01-05' in got['total'])==(expected==2)
        assert secret not in output.getvalue()
        assert ('请求 2/2' in output.getvalue())==(expected==2)
        for args,kw in wire.call_args_list:
            cmd=args[0]
            assert '--retry' not in cmd and '--connect-timeout' in cmd and kw['timeout']==17
        return output.getvalue()
    for code,reason in [(6,'DNS'),(28,'超时'),(35,'TLS'),(56,'接收失败')]:
        assert reason in attempt(subprocess.CalledProcessError(code,['curl',secret]),2)
    for status,n in [(401,1),(403,1),(404,1),(429,2),(503,2)]:
        assert f'HTTP {status}' in attempt(b'error'+str(status).encode(),n)
    assert '有效 JSON' in attempt(b'not-json200',2)
    assert '空列表' in attempt(b'{"response":{"data":[]}}200',2)
    with patch.object(http.subprocess,'check_output',return_value=value) as wire:
        assert list(eia.fetch())==list(eia.EIA_SERIES) and wire.call_count==len(eia.EIA_SERIES)

def check_stream():
    with tempfile.TemporaryDirectory() as tmp:
        path=Path(tmp)/'events.jsonl'
        report=progress.Reporter('demo',path)
        script="""import time
print('sensitive raw stderr must not reach the terminal')
print('@oil-progress {"source":"mock","message":"started","level":"INFO"}')
time.sleep(.3)
"""
        def child(src,budget=3):
            progress.stream([sys.executable,'-u','-c',src],tmp,report,budget,.06)
        marker=[]
        def observe():
            for _ in range(100):
                if path.exists() and 'started' in path.read_text():
                    marker.append(True)
                    return
                time.sleep(.01)
        watcher=threading.Thread(target=observe)
        watcher.start()
        child(script)
        assert marker
        watcher.join()
        assert 'WAIT' in path.read_text() and 'sensitive' not in path.read_text()
        try:child('import time;time.sleep(10)',.15)
        except subprocess.TimeoutExpired:pass
        else:raise AssertionError('deadline')
        timer=threading.Timer(.2,lambda:os.kill(os.getpid(),signal.SIGINT))
        timer.start()
        try:child('import time;time.sleep(10)')
        except KeyboardInterrupt:pass
        else:raise AssertionError('interrupt')
        finally:timer.cancel()
        child("print('done')")

if __name__=='__main__':
    check_commands()
    check_transport()
    check_stream()
    print('PASS scoped checks, transport failures, retries, live output, redaction, timeout and interrupt')
