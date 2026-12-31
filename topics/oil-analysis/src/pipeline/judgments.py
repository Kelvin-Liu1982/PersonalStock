"""Append-only analysis deltas. Never reconstruct past opinions from current data."""
import hashlib
import json

# Bump the relevant entry when the interpretation or threshold changes.
METHODS = dict.fromkeys(('overview','supply','demand','geo','macro','other','corr','outlook'), 1)


def encode(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(',', ':'))


def digest(value):
    return hashlib.sha256(encode(value).encode()).hexdigest()


def replay(book):
    if book['schema'] != 1:
        raise ValueError('未知研判档案格式')
    rows = {}
    parent = None
    for entry in book['entries']:
        if entry['parent'] != parent or digest({k:v for k,v in entry.items() if k!='hash'}) != entry['hash']:
            raise ValueError('历史研判校验失败，已停止发布')
        parent = entry['hash']
        for key, row in entry['delta'].items():
            if row is None:
                del rows[key]
            else:
                rows[key] = row
    return rows


def advance(path, report, stamp, version, methods=None, expected=None):
    book = json.loads(path.read_text(encoding='utf8')) if path.exists() else {'schema':1,'entries':[]}
    entries = book['entries']
    previous = entries[-1] if entries else {}
    if expected and previous.get('hash') != expected:
        raise ValueError('历史研判档案缺失或版本回退')
    old = replay(book)
    if report['issues'] or set(report['modules']) != set(METHODS):
        raise ValueError('研判模块不完整')
    rows = {}
    for tab, items in report['modules'].items():
        if not items:
            raise ValueError('研判内容缺失 '+tab)
        for item in items:
            key = tab+'/'+item['id']
            if key in rows:
                raise ValueError('重复研判 '+key)
            rows[key] = item
    delta = {k:rows.get(k) for k in dict.fromkeys([*rows,*old]) if rows.get(k)!=old.get(k)}
    context = dict(asOf=report['asOf'], batch=report.get('batch'), methods=dict(methods or METHODS))
    if delta or any(previous.get(k)!=v for k,v in context.items()):
        entry = dict(**context, at=stamp, data=version, engine=report['version'],
                     parent=previous.get('hash'), delta=delta)
        entry['hash'] = digest(entry)
        entries.append(entry)
    book['review'] = dict(at=stamp, data=version, engine=report['version'])
    if replay(book) != rows:
        raise ValueError('历史研判与本期导出不一致')
    return book
