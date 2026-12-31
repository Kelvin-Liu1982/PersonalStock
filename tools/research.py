"""生成可离线打开的研究目录，并校验入口和静态资源。仅依赖标准库。"""
import argparse
import freshness
import profiles
import html
import json
import os
import re
import sys
import time
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / 'registry/research.json'
OUTPUT = ROOT / 'registry/catalog.js'
PREFIX = 'window.researchCatalog = '
REPORT = re.compile(r'([0-9]{5,6}\.(?:HK|SH|SZ|BJ))_(\d{4})(一季度|半年度|三季度|年度)业绩分析\.html')
NAV = re.compile(rb'<!--research-nav-->.*?<!--/research-nav-->\n?', re.S)


def relative(path):
    return path.relative_to(ROOT).as_posix()


def title(path):
    with path.open(encoding='utf-8') as f:
        m = re.search(r'<title[^>]*>(.*?)</title>', f.read(16384), re.I | re.S)
    if not m:
        raise ValueError(f'{relative(path)} 缺少标题，请在 research.json 登记')
    return html.unescape(m[1].strip())


def company_files(watch=False):
    patterns = ('*/*-dashboard.html', '*/output/*.html') if watch else (
        '*/*-dashboard.html', '*/output/*-dashboard.html', '*/output/index.html')
    for pattern in patterns:
        yield from sorted((ROOT / 'companies').glob(pattern))


def discover(data, errors):
    stocks, topics = data['companies'], data['topics']
    codes = {}
    for stock in stocks:
        stock['reports'] = []
        stock['topics'] = {}
        for code in stock['codes']:
            if code in codes:
                errors.append(f'重复证券代码 {code}')
            codes[code] = stock
    for path in sorted((ROOT / 'reports').glob('*.html')):
        m = REPORT.fullmatch(path.name)
        if not m:
            errors.append(f'报告文件名不符合规则 {path.name}')
            continue
        code, year, period = m.groups()
        if code not in codes:
            name = re.split(r'[ ·｜|（(]|20\d\d', title(path))[0]
            if not name or name == code:
                errors.append(f'{code} 无法识别公司名，请登记')
                continue
            codes[code] = dict(name=name, codes=[code], category='other',
                               categoryLabel='待分类', reports=[], topics={})
            stocks.append(codes[code])
        reports = codes[code]['reports']
        label = year + ' ' + period + '业绩分析'
        if any(item['label'] == label for item in reports):
            errors.append(f'同一公司报告期重复 {path.name}')
        reports.append(dict(label=label, href=relative(path)))

    periods = ['一季度','半年度','三季度','年度']
    for stock in stocks:
        stock['reports'].sort(key=lambda r: (r['label'][:4], periods.index(r['label'][5:-4])))

    # 并列研究入口共用专题关系，首项仍作为默认入口。
    registered = set()
    for topic in topics:
        branches = topic.get('branches')
        if branches:
            topic['path'] = branches[0]['path']
            topic['pages'] = {b['name']: b['path'] for b in branches[1:]}
            for field in ('id', 'name'):
                if len({b[field] for b in branches}) != len(branches):
                    errors.append(f"{topic['name']} 研究入口 {field} 重复")
        for path in [topic['path'], *topic.get('pages', {}).values()]:
            if path.startswith('topics/'):
                registered.add(path.split('/')[1])
    for folder in sorted((ROOT / 'topics').iterdir()):
        if not folder.is_dir() or folder.name.startswith('.') or folder.name in registered:
            continue
        path = next((folder / p for p in ('output/index.html', 'index.html') if (folder / p).is_file()), None)
        if not path:
            errors.append(f'{relative(folder)} 缺少标准入口，请登记专题路径')
            continue
        topics.append(dict(id=folder.name, name=folder.name, path=relative(path),
                           description=title(path), relations={}))
    ids = set()
    for topic in topics:
        key = topic['id']
        if key in ids:
            errors.append(f'重复专题 {key}')
        ids.add(key)
        for label, group in topic['relations'].items():
            for code in group:
                if code not in codes:
                    errors.append(f'{key} 关联了未知代码 {code}')
                elif key in codes[code]['topics']:
                    errors.append(f'{key} 重复关联 {code}')
                else:
                    codes[code]['topics'][key] = label

    known = {s.get('dashboard') for s in stocks}
    for path in company_files():
        if relative(path) in known:
            continue
        heading = title(path)
        matches = [s for s in stocks if any(v in heading for v in
                   [s['name'], *s['codes'], *s.get('aliases', [])])]
        if len(matches) == 1 and not matches[0].get('dashboard'):
            matches[0]['dashboard'] = relative(path)
        else:
            errors.append(f'{relative(path)} 无法唯一匹配，请登记 dashboard')


def pages(data):
    for t in data['topics']:
        yield t['path']
        yield from t.get('pages', {}).values()
    for s in data['companies']:
        if s.get('dashboard'):
            yield s['dashboard']
        for report in s['reports']:
            yield report['href']


class Links(HTMLParser):
    def __init__(self, source, errors):
        super().__init__()
        self.source = source
        self.errors = errors
        self.count = 0

    def handle_starttag(self, tag, attrs):
        if tag not in ('a', 'script', 'link', 'img', 'iframe', 'source'):
            return
        value = dict(attrs).get('href' if tag in ('a','link') else 'src')
        if not value or value.startswith(('#', '//')) or urlsplit(value).scheme:
            return
        target = unquote(urlsplit(value).path)
        if not target:
            return
        path = ROOT / target.lstrip('/') if target.startswith('/') else self.source.parent / target
        self.count += 1
        if path.resolve() not in (OUTPUT,ROOT/"registry/profiles.js") and not path.is_file() and not (path / 'index.html').is_file():
            self.errors.append(f'{relative(self.source)}:{self.getpos()[0]} 缺少 {target}')


def inject(path, raw):
    prefix = os.path.relpath(ROOT, path.parent).replace(os.sep, '/')
    tag = (f'<!--research-nav--><script defer src="{prefix}/registry/catalog.js"></script>'
           f'<script defer src="{prefix}/common/research-nav.js" '
           f'data-page="{html.escape(relative(path), quote=True)}"></script><!--/research-nav-->\n').encode()
    if NAV.search(raw):
        return NAV.sub(lambda m: tag, raw, count=1)
    end = raw.lower().rfind(b'</body>')
    if end < 0:
        end = raw.lower().rfind(b'</html>')
    if end < 0:
        end = len(raw)
    return raw[:end] + tag + raw[end:]


def build(check=False, allow_removed=False):
    errors = []
    data = json.loads(CONFIG.read_text(encoding='utf-8'))
    discover(data, errors)
    listing = list(pages(data))
    if len(set(listing)) != len(listing):
        errors.append('同一文件被多次登记')
    old = OUTPUT.read_text(encoding='utf-8') if OUTPUT.exists() else ''
    previous = json.loads(old[len(PREFIX):].rstrip(';\n')) if old else {}
    if old and not allow_removed:
        for lost in sorted(set(pages(previous)) - set(listing)):
            errors.append(f'原有入口消失 {lost}，确认移除后用 --allow-removed')
    pending = {}
    count = 0
    interfaces = ['index.html'] + [name for name in ['company.html'] if (ROOT/name).exists()]
    for name in [*interfaces, *listing]:
        path = ROOT / name
        if not path.is_file() or not path.resolve().is_relative_to(ROOT) or relative(path) != name:
            errors.append(f'入口缺失或路径无效 {name}')
            continue
        raw = path.read_bytes()
        updated = inject(path, raw) if name not in interfaces else raw
        if updated != raw:
            pending[path] = updated
        parser = Links(path, errors)
        parser.feed(updated.decode('utf-8'))
        parser.close()
        count += parser.count
    if not errors:
        bundle = profiles.build(ROOT,data)
        profiles.attach_reviews(ROOT,bundle)
        asset = ROOT/'registry/profiles.js'
        content = ('window.companyResearch = '+json.dumps(bundle,ensure_ascii=False,indent=2)+';\n').encode()
        if not asset.exists() or asset.read_bytes()!=content:
            pending[asset] = content
        data['monitor'] = freshness.collect(ROOT,data,previous.get('monitor',{}), profiles.carrier_monitor(bundle))
        generated = PREFIX + json.dumps(data, ensure_ascii=False, indent=2) + ';\n'
        if generated != old:
            pending[OUTPUT] = generated.encode()
    if check:
        errors.extend(f'需刷新 {relative(p)}' for p in pending)
    if errors:
        raise ValueError('\n'.join(dict.fromkeys(errors)))
    for path, updated in pending.items():
        path.write_bytes(updated)
    stocks = data['companies']
    print(f"{len(data['topics'])} 专题 · {len(stocks)} 公司 · "
          f"{sum(len(s['reports']) for s in stocks)} 财报 · "
          f"{sum(bool(s.get('dashboard')) for s in stocks)} 看板 · "
          f"{sum(len(s['topics']) for s in stocks)} 条关联 · "
          f"{len(listing)} 个入口 · {count} 处本地引用 · 写入 {len(pending)} 文件", flush=True)


def signature():
    files = [CONFIG, ROOT/'index.html', ROOT/'common/research-nav.js']
    files.extend(ROOT / name for name in [*freshness.SOURCES,profiles.CLOUD,'registry/carrier-review.json',profiles.CROSS,profiles.ANNUAL,'company.html'])
    files.extend(company_files(watch=True))
    for pattern in ('reports/*.html',
                    'topics/*/*.html','topics/*/output/*.html','topics/*/*/*.html'):
        files.extend(ROOT.glob(pattern))
    return {p: p.stat().st_mtime_ns for p in files if p.is_file()}


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    mode = ap.add_mutually_exclusive_group()
    mode.add_argument('--check', action='store_true', help='只检查，不写文件')
    mode.add_argument('--watch', action='store_true', help='监听本地变更并刷新')
    ap.add_argument('--allow-removed', action='store_true', help='允许从目录移除旧入口')
    args = ap.parse_args()
    last = None
    try:
        while True:
            snapshot = signature() if args.watch else None
            if not args.watch or snapshot != last:
                try:
                    build(args.check, args.allow_removed)
                except (ValueError, OSError, KeyError) as error:
                    print(error, file=sys.stderr)
                    if not args.watch:
                        sys.exit(1)
                last = snapshot
            if not args.watch:
                break
            time.sleep(3)
    except KeyboardInterrupt:
        pass
