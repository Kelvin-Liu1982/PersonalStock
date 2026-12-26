# -*- coding: utf-8 -*-
"""
本地服务器：托管 output/ 下的仪表盘，并代理 FRED / EIA API。

为什么需要它：
  FRED 公共 API 不返回 CORS 头，浏览器里直接 fetch 会被同源策略拦截
  （表现为 "Failed to fetch"）。本服务在本地（localhost，同源）转发请求，
  FRED/EIA 的真实请求在服务端发起（不受 CORS 限制），再把 JSON 回给页面。

用法（在仓库根目录执行）：
  python -m src.serve            # 默认 http://localhost:8000/
  python -m src.serve 9000       # 自定义端口
然后浏览器打开 http://localhost:8000/ ，点「临时预览行情」。

注意：这是**单线程** HTTPServer。一旦有浏览器保持 keep-alive 连接不释放，
后续所有请求都会被阻塞（表现为页面一直转圈、curl 返回 000/超时）。
调试时若怀疑卡死，先关掉残留的 headless Chrome / 旧进程再重启本服务。
"""
import json
import os
import subprocess
import sys
import urllib.parse
from http.server import BaseHTTPRequestHandler, HTTPServer, ThreadingHTTPServer

# 允许从任意目录启动（如 `python3 src/serve.py` 或 `cd src && python3 serve.py`）：
# 把仓库根目录（src/ 的父目录）加入 sys.path，使 `src` 包可被导入。
_REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if _REPO_ROOT not in sys.path:
    sys.path.insert(0, _REPO_ROOT)

from src import config
from src.paths import OUTPUT_DIR as OUT_DIR

# 静态文件根目录的真实路径（解析掉符号链接）；路径穿越校验以它为准，只算一次。
_OUT_REAL = os.path.realpath(OUT_DIR)

FRED_URL = "https://api.stlouisfed.org/fred/series/observations"
EIA_URL = "https://api.eia.gov/v2/seriesid"

_CT = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
}


def _curl_json(url, label):
    # 用 curl 而非 urllib：本环境 Python 的 ssl 栈连 FRED 会 SSL EOF，curl 正常。
    # -g（--globoff）：URL 含 sort[0][column]=period 这类方括号参数，不关 glob 会被
    # curl 当 range 语法解析并报 "bad range in URL position"（2026-11-26 实测）。
    out = subprocess.run(
        ["curl", "-g", "-sS", "--fail", "--max-time", "40", url],
        capture_output=True, text=True,
    )
    if out.returncode != 0:
        raise RuntimeError(f"{label}请求失败: {out.stderr.strip()[:200]}")
    return json.loads(out.stdout)


def _proxy_fred(key, ids, start):
    merged = {}
    for sid in ids:
        url = f"{FRED_URL}?series_id={sid}&api_key={key}&file_type=json&observation_start={start}"
        try:
            data = _curl_json(url, "FRED")
            values = {o["date"]: float(o["value"]) for o in data.get("observations", [])
                      if o.get("value") not in (".", None)}
        except (RuntimeError, ValueError, OSError, KeyError, TypeError):
            # Missing macro series fall back individually in the dashboard.
            if sid not in ("DTWEXBGS", "DFF", "DGS10", "GASREGW"):
                raise
            continue
        for d, value in values.items():
            merged.setdefault(d, {})[sid] = value
    return {"map": merged}


def _proxy_eia(key, ids, length=None):
    """代理 EIA v2 seriesid。

    ⚠️ 2026-11-27 实测：**绝不带 ``length`` 参数，也不带 ``sort[]`` / ``data[]`` 方括号参数**。
    - ``length=1500`` 返回的是**陈旧分页**（数据末日停在 11-17、耗时 ~22s）；**无 length
      返回全量 5000 条，2s 到位且数据末日最新（11-24）**，反而更快更正确。
    - ``sort[0][column]=period`` / ``data[0]=value`` 这类方括号参数会让请求**挂起超时**
      （curl 需 ``-g`` 才不报 bad range，但服务器端仍不返回）。
    故这里只发 ``?api_key=``，由前端 / 本层按 ``START_DATE`` 本地过滤（日度 5000 条 ≈ 2006 起）。
    ``length`` 形参保留仅为向后兼容既有调用方，**不再拼入 URL**。

    """
    merged = {}
    for sid in ids:
        url = f"{EIA_URL}/{sid}?api_key={key}"
        data = _curl_json(url, "EIA")
        m = {}
        for p in data.get("response", {}).get("data", []):
            if p.get("value") is not None:
                m[p["period"]] = float(p["value"])
        merged[sid] = m
    return {"map": merged}


def resolve_static(rel):
    """把 URL 相对路径映射到 output/ 下的绝对路径；越界或非法时返回 None。

    ⚠️ 不能用字符串前缀判断（``fpath.startswith(OUT_DIR)``）：
    同级目录名 ``outputX`` 会被前缀匹配放过（``/…/outputX/secret`` startswith ``/…/output``）。
    另外 ``os.path.join`` 遇到绝对路径参数会整体覆盖根目录，也必须靠 commonpath 拦掉。
    """
    try:
        fpath = os.path.realpath(os.path.join(_OUT_REAL, rel))
    except ValueError:  # rel 含 NUL 字节等非法字符
        return None
    if os.path.commonpath([fpath, _OUT_REAL]) != _OUT_REAL:
        return None
    return fpath


class Handler(BaseHTTPRequestHandler):
    def _send_json(self, code, obj):
        body = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")

        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _send_file(self, fpath):
        with open(fpath, "rb") as f:
            content = f.read()
        ext = os.path.splitext(fpath)[1].lower()
        self.send_response(200)
        self.send_header("Content-Type", _CT.get(ext, "application/octet-stream"))
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        try:
            if parsed.path.startswith("/api/"):
                host=self.headers.get("Host","")
                if host.split(":")[0] not in ("localhost","127.0.0.1") or self.headers.get("Origin") not in (None,"http://"+host):
                    return self._send_json(403, {"error":"仅限本机同源请求"})
            if parsed.path == "/api/fred":
                qs = urllib.parse.parse_qs(parsed.query)
                key = config.FRED_KEY
                ids = [x for x in qs.get("ids", [""])[0].split(",") if x]
                start = qs.get("start", [config.START_DATE])[0]
                if not key or not ids:
                    return self._send_json(400, {"error": "缺少 key 或 ids"})
                return self._send_json(200, _proxy_fred(key, ids, start))
            if parsed.path == "/api/eia":
                qs = urllib.parse.parse_qs(parsed.query)
                key = config.EIA_KEY
                ids = [x for x in qs.get("ids", [""])[0].split(",") if x]
                length = qs.get("length", [""])[0]
                if not key or not ids:
                    return self._send_json(400, {"error": "缺少 key 或 ids"})
                return self._send_json(200, _proxy_eia(key, ids, length))
            # 静态文件：映射到 output/
            # ⚠️ 路径穿越防护必须用 commonpath 而不是字符串前缀判断：
            # 前缀判断会被同级目录名骗过（rel="../outputX/secret" -> /…/outputX/secret
            # 仍然 startswith /…/output）。另外 join() 遇到绝对路径 rel 会整体覆盖
            # 根目录，也必须靠 commonpath 拦掉。
            rel = urllib.parse.unquote(parsed.path.lstrip("/"))
            if rel == "":
                rel = "crude_oil_dashboard.html"
            fpath = resolve_static(rel)
            if fpath is None:
                return self._send_json(403, {"error": "forbidden"})
            if os.path.isfile(fpath):
                return self._send_file(fpath)
            return self._send_json(404, {"error": "not found: " + rel})
        except Exception as e:  # 代理上游出错（Key 错 / 网络不通 / 超时）
            return self._send_json(502, {"error": type(e).__name__})

    def log_message(self, fmt, *args):
        sys.stderr.write("[serve] " + (fmt % args) + "\n")


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    srv = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    Handler.timeout = 120   # 留足网络时间，避免长请求被提前断开
    print(f"仪表盘已启动： http://localhost:{port}/")
    print("（Ctrl+C 停止）")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止")


if __name__ == "__main__":
    main()
