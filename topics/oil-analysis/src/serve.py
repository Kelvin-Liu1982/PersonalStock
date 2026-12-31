# -*- coding: utf-8 -*-
"""Serve the published dashboard and static files locally."""
import json
import secrets
import threading
import os
import sys
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

# 允许从任意目录启动（如 `python3 src/serve.py` 或 `cd src && python3 serve.py`）：
# 把仓库根目录（src/ 的父目录）加入 sys.path，使 `src` 包可被导入。
_REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if _REPO_ROOT not in sys.path:
    sys.path.insert(0, _REPO_ROOT)

from src.paths import OUTPUT_DIR as OUT_DIR, ensure_node
from src.pipeline import manual

ensure_node()

# 静态文件根目录的真实路径（解析掉符号链接）；路径穿越校验以它为准，只算一次。
_OUT_REAL = os.path.realpath(OUT_DIR)

_CT = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
}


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


class WeeklyUpdate:
    def __init__(self):
        self.guard = threading.Lock()
        self.running = False
        self.phase = ''
        self.token = secrets.token_hex(24)
        self.result = manual.s.read(manual.RESULT, {})

    def status(self):
        with self.guard:
            return dict(service="oil-weekly", running=self.running, phase=self.phase,
                        token=self.token, result=self.result)

    def start(self, token):
        with self.guard:
            if self.running:
                return 409
            if not secrets.compare_digest(token.encode(),self.token.encode()):
                return 403
            self.token = secrets.token_hex(24)
            self.running = True
            self.phase = '检查 EIA 最新周报'
            threading.Thread(target=self.run, daemon=False).start()
            return 202

    def report(self, phase):
        with self.guard:
            self.phase = phase

    def run(self):
        try:
            result = manual.refresh(self.report)
        except Exception:
            result = dict(status='failed', message='更新异常，请检查本地文件和服务日志')
        with self.guard:
            self.result = result
            self.phase = ''
            self.running = False


class Handler(BaseHTTPRequestHandler):
    def allowed(self, post=False):
        port = self.server.server_port
        host = self.headers.get("Host", "")
        origin = self.headers.get("Origin")
        return (host in {f"127.0.0.1:{port}", f"localhost:{port}"}
                and (origin=="http://"+host or (not post and origin is None))
                and self.headers.get("Sec-Fetch-Site") in (None,"same-origin","none"))

    def do_POST(self):
        if self.path!='/api/update/weekly':
            return self._send_json(404,{})
        if not self.allowed(True) or self.headers.get('Content-Length','0')!='0' or self.headers.get('Transfer-Encoding'):
            return self._send_json(403,{})
        code=self.server.weekly.start(self.headers.get('X-Oil-Token',''))
        self._send_json(code,dict(accepted=code==202))


    def _send_json(self, code, obj):
        body = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")

        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _send_file(self, fpath):
        with open(fpath, "rb") as f:
            content = f.read()
        ext = os.path.splitext(fpath)[1].lower()
        self.send_response(200)
        self.send_header("Content-Type", _CT.get(ext, "application/octet-stream"))
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(content)

    def do_GET(self):
        if self.path in ('/api/update/status','/api/update/result'):
            if not self.allowed():
                return self._send_json(403,{})
            status=self.server.weekly.status()
            return self._send_json(200,status if self.path.endswith('status') else status['result'])
        parsed = urllib.parse.urlparse(self.path)
        try:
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
        except OSError:
            self._send_json(500, {"error": "file unavailable"})

    def log_message(self, fmt, *args):
        sys.stderr.write("[serve] " + (fmt % args) + "\n")


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    srv = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    srv.weekly = WeeklyUpdate()
    print(f"仪表盘已启动： http://localhost:{port}/")
    print("（Ctrl+C 停止）")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止")


if __name__ == "__main__":
    main()
