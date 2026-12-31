# -*- coding: utf-8 -*-
"""HTTP 抓取公共层。

统一收口 curl / urlopen 两种通道、重试与超时，避免每个抓取脚本各写一份。
默认返回空结果，严格模式由调用方按序列处理错误。
"""
import csv
import io
import json
import subprocess
import time
import urllib.request
from urllib.parse import urlsplit
from src.common.progress import emit


class HTTPFailure(RuntimeError):
    def __init__(self, status):
        self.status=status
        super().__init__(f'HTTP {status}')


def reason(exc):
    if isinstance(exc,HTTPFailure):
        return f'HTTP {exc.status}'
    if isinstance(exc,subprocess.CalledProcessError):
        return {5:'代理解析失败',6:'DNS 解析失败',7:'连接失败',18:'响应不完整',
                28:'请求超时',35:'TLS 握手失败',52:'空响应',56:'接收失败',
                60:'证书校验失败'}.get(exc.returncode,f'curl 错误 {exc.returncode}')
    if isinstance(exc,(TimeoutError,subprocess.TimeoutExpired)):
        return '请求超时'
    if isinstance(exc,json.JSONDecodeError):
        return '响应不是有效 JSON'
    return type(exc).__name__


def retryable(exc):
    if isinstance(exc,HTTPFailure):
        return exc.status in (408,425,429) or exc.status>=500
    if isinstance(exc,subprocess.CalledProcessError):
        return exc.returncode in (5,6,7,18,28,35,52,55,56)
    return isinstance(exc,(TimeoutError,subprocess.TimeoutExpired,json.JSONDecodeError,UnicodeError))


def _curl(url, timeout=20, user_agent=None, follow=False):
    # One bounded transport attempt. Request parameters never go into the log.
    cmd = ['curl','-g','-s','--connect-timeout',str(min(6,timeout)),
           '--max-time',str(timeout),'-w','%{http_code}']
    if follow:
        cmd.append('-L')
    if user_agent:
        cmd += ['-A',user_agent]
    buf=subprocess.check_output([*cmd,url],stderr=subprocess.DEVNULL,timeout=timeout+2)
    status=int(buf[-3:])
    if not 200<=status<300:
        raise HTTPFailure(status)
    return buf[:-3].decode()


def request(name,fn,tries,pause):
    count=max(1,min(tries,3))
    for i in range(count):
        started=time.monotonic()
        emit(name,f'请求 {i+1}/{count}')
        try:
            result=fn()
        except (OSError,subprocess.SubprocessError,HTTPFailure,ValueError) as exc:
            again=retryable(exc) and i+1<count
            delay=min(6,pause*2**i)
            detail=f'，{delay} 秒后重试' if again else ''
            emit(name,f'{reason(exc)} · {time.monotonic()-started:.1f}s{detail}','WARN' if again else 'ERROR')
            if not again:
                return None
            time.sleep(delay)
        else:
            emit(name,f'收到响应 · {time.monotonic()-started:.1f}s')
            return result


def fetch_fred_csv(series_id, start, tries=2, pause=1, timeout=20):
    url = f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={series_id}&cosd={start}"
    data=request('FRED '+series_id,lambda:_curl(url,timeout=timeout),tries,pause)
    if data is None:
        return {}

    out = {}
    rows = list(csv.reader(io.StringIO(data)))[1:]
    # ⚠️ FRED 维护期会返回 **HTTP 200 的 HTML 维护页**（2026-10-22 实测：
    #    fredgraph.csv 与 api.stlouisfed.org 双双如此）。curl 不报错、每行都过不了
    #    float() 而被跳过 → 静默返回 {}，上层分不清「FRED 挂了」和「序列真的没更新」。
    #    这里显式报警，让「无数据」带上原因（回落逻辑见 build_dataset._fallback_fred）。
    if not out and data.strip()[:1] == "<":
        print(f"  [fred]  ⚠ {series_id} 返回 HTML 而非 CSV（FRED 维护/拦截页？），本次视为无数据")
    elif not rows:
        print(f"  [fred]  ⚠ {series_id} 返回体无数据行（{len(data)} B），本次视为无数据")
    for row in rows:
        if len(row) < 2:
            continue
        date, value = row[0], row[1]
        # FRED 用 "." 表示缺失、"ND" 表示无定义
        if not value.strip() or value in (".", "ND"):
            continue
        try:
            out[date] = float(value)
        except ValueError:
            pass
    if not out:
        emit('FRED '+series_id,'收到 HTML 页面' if data.lstrip().startswith('<') else '未收到有效观测','WARN')
    return out


def fetch_fred_group(series_map, start, label):
    """批量抓取一组 FRED 序列，返回 ``{key: {YYYY-MM-DD: float}}``。

    prices（价格基准）与 fred_macro（宏观金融）此前各写一份同样的循环，
    改日志格式或加重试要改两处；收口到这里后只保留一份实现。
    """
    out = {}
    prefix = f"  [{label}]".ljust(12)
    for key, series_id in series_map.items():
        out[key] = fetch_fred_csv(series_id, start)
        last = list(out[key])[-1] if out[key] else None
        print(f"{prefix}{key}: {len(out[key])} pts, last={last}")
    return out


# tries 默认 3（request() 上限也是 3）：本地代理对 api.eia.gov 的 TLS 握手
# 实测约一半概率被断连（2026-12-31），单发无重试会让整批频繁记失败；3 发
# 全败的概率约 12%，配合 retryable() 的退避基本自愈。eia_weekly 用 strict=True
# 自管重试，不受此默认值影响。
def fetch_json_curl(url, tries=3, pause=1, timeout=20, user_agent=None, *, strict=False, label=None):
    endpoint=urlsplit(url)
    name=label or endpoint.hostname or 'HTTP'
    if not label and endpoint.hostname=='api.eia.gov' and '/seriesid/' in endpoint.path:
        name='EIA '+endpoint.path.rsplit('/',1)[-1]
    def read():
        payload=json.loads(_curl(url,timeout=timeout,user_agent=user_agent))
        if not isinstance(payload,dict) or payload.get('error'):
            emit(name,'接口返回错误或响应结构异常','ERROR')
            return {}
        return payload
    if strict:
        return read()
    return request(name,read,tries,pause) or {}


def fetch_json_urlopen(url, headers=None, timeout=40):
    """用 urllib 抓 JSON（Yahoo 等需要自定义 UA 的接口）。失败返回 {}。"""
    try:
        request = urllib.request.Request(url, headers=headers or {"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.loads(response.read())
    except Exception as exc:
        emit(urlsplit(url).hostname or 'HTTP',reason(exc),'ERROR')
        return {}
