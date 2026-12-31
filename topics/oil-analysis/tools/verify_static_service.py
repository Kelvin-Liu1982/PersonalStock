"""Exercise the static handler without opening a port or contacting a provider."""
from io import BytesIO
from pathlib import Path
from src.serve import Handler, WeeklyUpdate
from types import SimpleNamespace
from unittest.mock import patch


class Request:
    def __init__(self, path):
        self.path = path
        self.response = BytesIO()

    def makefile(self, *args):
        return BytesIO(f'GET {self.path} HTTP/1.0\r\nHost: localhost\r\n\r\n'.encode())

    def sendall(self, data):
        self.response.write(data)


def get(path, status):
    request = Request(path)
    Handler(request, ('127.0.0.1', 0), None)
    headers, body = request.response.getvalue().split(b'\r\n\r\n', 1)
    assert int(headers.split()[1]) == status, (path, headers)
    return body


def main():
    page = get('/', 200)
    assert page == Path('output/crude_oil_dashboard.html').read_bytes()
    assert get('/oil_data_inventory.html', 200) == Path('output/oil_data_inventory.html').read_bytes()
    for path in ('/api/eia', '/api/fred'):
        get(path, 404)
    for token in ('/api/eia', '/api/fred', 'API_KEYS', 'loadLive(', 'resetSnapshot(',
                  'computeDerived(', '临时预览', '恢复快照', '快照模式'):
        assert token.encode() not in page, token
    server=SimpleNamespace(server_port=8765,weekly=WeeklyUpdate())
    token=server.weekly.token
    def post(origin,key):
        req=Request('/api/update/weekly')
        req.makefile=lambda *a: BytesIO((
            f'POST /api/update/weekly HTTP/1.0\r\nHost: 127.0.0.1:8765\r\nOrigin: {origin}\r\n'
            f'X-Oil-Token: {key}\r\nContent-Length: 0\r\n\r\n').encode())
        Handler(req,('127.0.0.1',1),server)
        return int(req.response.getvalue().split()[1])
    origin='http://127.0.0.1:8765'
    with patch('src.serve.threading.Thread.start') as launch:
        assert post('http://example.test',token)==403
        assert post(origin,'bad')==403
        assert post(origin,token)==202
        assert post(origin,token)==409
        server.weekly.running=False
        assert post(origin,token)==403
        launch.assert_called_once()
    print('PASS published files, local origin, single-use token, duplicate exclusion')


if __name__ == '__main__':
    main()
