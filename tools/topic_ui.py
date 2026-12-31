"""检查或同步专题样式。只处理已登记的样式和静态组件，不调用数据管线。"""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
PROJECTS = {
    'electricity': 'topics/electricity-analysis',
    'gold': 'topics/gold-analysis',
    'coal': 'topics/coal-analysis',
    'oil': 'topics/oil-analysis',
    'shipping': 'companies/cosco-shipping',
    'rates': 'topics/treasury-rates',
    'carriers': 'topics/carrier-comparison',
    'cloud': 'topics/carrier-cloud',
}
START = '<!-- TOPIC_UI_START -->'
END = '<!-- TOPIC_UI_END -->'
BASE = '/* 专题分析公共层'
STYLE = re.compile(r'<style\b[^>]*>(.*?)</style>', re.S | re.I)


def read(path):
    return path.read_bytes().decode('utf-8')


def css(path):
    source = path.read_text(encoding='utf-8')
    if not source.strip() or '</style' in source.lower():
        raise ValueError(f'无效样式 {path}')
    return source


def marked(head, bundle):
    """沿用电力、黄金原有的标记；新导出的无标记页面允许首次插入。"""
    block = f'{START}\n<style>\n{bundle}</style>\n{END}\n'
    if START not in head and END not in head and BASE not in head:
        return head + block
    if head.count(START) != 1 or head.count(END) != 1:
        raise ValueError('样式标记缺失或重复')
    left, _, rest = head.partition(START)
    old, end, right = rest.partition(END)
    if not end or not STYLE.fullmatch(old.strip()) or old.count('</style>') != 1 or BASE in left + right:
        raise ValueError('标记内必须只有一个样式块')
    return left + block + re.sub(r'^\r?\n', '', right)


def embedded(head, bundle, *, start=BASE, stop='', selector=None):
    """在一个 style 内定位公共层，保留该层前后的项目专属规则。"""
    matches = [m for m in STYLE.finditer(head) if start in m[1]]
    if len(matches) != 1 or head.count(start) != 1:
        raise ValueError('找不到唯一的公共样式起点')
    match = matches[0]
    old = match[1]
    if selector and selector not in head[match.start():match.start(1)]:
        raise ValueError('样式标签与模板不符')
    pos = old.index(start)
    if stop and old[pos:].count(stop) != 1:
        raise ValueError('找不到唯一的局部样式边界')
    end = old.index(stop, pos) if stop else len(old)
    return head[:match.start(1)+pos] + bundle + head[match.start(1)+end:]


def cloud_css(web):
    result = subprocess.run(['node', 'build.mjs', '--css-only'], cwd=web,
                            capture_output=True, encoding='utf-8')
    if result.returncode:
        raise ValueError('云专题 CSS 构建失败，请检查 web 的本地依赖。\n' + result.stderr)
    if '[data-topic]' not in result.stdout or '</style' in result.stdout.lower():
        raise ValueError('云专题未打包公共样式')
    return result.stdout


def render_parts(body, directory, names):
    """仅替换显式标记的静态片段，数据和脚本不进入替换范围。"""
    markup, scripts, tail = body.partition('<script')
    for name in names:
        start, end = f'<!-- TOPIC_PART:{name} -->', f'<!-- /TOPIC_PART:{name} -->'
        if markup.count(start) != 1 or markup.count(end) != 1:
            raise ValueError(f'{name} 组件标记缺失或重复')
        before, _, rest = markup.partition(start)
        old, closing, after = rest.partition(end)
        fragment = read(directory / (name + '.html')).strip()
        if not closing or not fragment or any(tag in (old + fragment).lower()
                                              for tag in ('<script', '<style', 'topic_part:', '</body')):
            raise ValueError(f'{name} 组件内容或边界异常')
        markup = before + start + fragment + end + after
    return markup + scripts + tail


def plan(root, projects):
    """先检查所有输入，任一模板不符合预期时不开始写入。"""
    shared = root / 'common/topic-ui/topic.css'
    base = css(shared)
    if not base.startswith(BASE) or base.count(BASE) != 1:
        raise ValueError(f'{shared} 请保留首行公共层标识')
    changes = {}
    checked = []

    def update(path, transform, parts=()):
        original = read(path)
        head, sep, body = original.partition('</head>')
        if not sep:
            raise ValueError(f'{path} 缺少 </head>')
        try:
            new_head = transform(head)
            if parts:
                body = render_parts(body, path.parent.parent / 'src/ui', parts)
            new = new_head + sep + body
        except ValueError as err:
            raise ValueError(f'{path}: {err}') from err
        checked.append(path)
        if original != new:
            changes[path] = new

    def backup(path):
        if not path.exists() or read(path) != base:
            changes[path] = base
        checked.append(path)

    for key in projects:
        project = root / PROJECTS[key]
        out = project / 'output'
        src = project / 'src'
        if key == 'electricity':
            shared_ui = base + '\n' + css(src / 'electricity.css')
            for name in ('index', 'framework', 'by_source'):
                # 保持原有层叠顺序，公共版心与行业组件优先于同权重的页面布局。
                bundle = css(src / 'ui' / (name + '.css')) + '\n' + shared_ui
                parts = ('breadcrumb',) if name == 'framework' else ('breadcrumb', 'meta', 'footer')
                update(out / (name + '.html'), lambda h: marked(h, bundle), parts)
        elif key == 'gold':
            bundle = base + '\n' + css(src / 'gold.css')
            update(out / 'gold-terminal.html', lambda h: marked(h, bundle))
        elif key == 'coal':
            start, end = '/* TOPIC_BASE_START */', '/* TOPIC_BASE_END */'
            bundle = start + base + end + '\n' + css(src / 'coal.css')
            pages = {'framework': ('framework.css',), 'index': ('layout.css', 'research.css')}
            for name, files in pages.items():
                styles = '\n'.join([bundle, *(css(src / file) for file in files)])
                def coal(head):
                    if head.count(end) != 1 or head.find(end) < head.find(start):
                        raise ValueError('煤炭公共样式结束标记异常')
                    return embedded(head, styles, start=start)
                update(out / (name + '.html'), coal)
        elif key == 'shipping':
            backup(src / 'topic.css')
            shared_ui = base + '\n' + css(src / 'weekly.css') + '\n'
            for name in ('drewry', 'alphaliner', 'sse'):
                layout = 'weekly_sse.css' if name == 'sse' else 'weekly_series.css'
                bundle = shared_ui + css(src / layout) + '\n'
                update(out / (name + '-weekly.html'), lambda h: embedded(h, bundle))
        elif key == 'oil':
            templates = src / 'pipeline/templates'
            backup(templates / 'topic.css')
            shared_ui = base + '\n' + css(templates / 'oil.css')
            pages = {'crude_oil_dashboard': 'dashboard', 'oil_data_inventory': 'inventory',
                     'framework': 'framework'}
            for name, layout in pages.items():
                bundle = shared_ui + '\n' + css(templates / (layout + '.css'))
                update(out / (name + '.html'), lambda h: embedded(h, bundle))
        elif key == 'rates':
            pipeline = project / 'pipeline'
            backup(pipeline / 'topic.css')
            theme = css(project / 'rates.css')
            pages = json.loads(read(pipeline / 'styles.json'))
            for name, files in pages.items():
                layers = [base, theme, *(css(pipeline / file) for file in files)]
                bundle = '\n'.join(layers)
                update(project / name, lambda h: embedded(h, bundle, selector='id="rates-ui"'))
        elif key == 'carriers':
            page = project / 'carriers.html'
            head = read(page).split('</head>')[0]
            links = re.findall(r'<link rel="stylesheet" href="([^"]+)">', head)
            paths = [(project / href).resolve() for href in links]
            expected = [shared, src / 'carriers.css', src / 'visuals.css']
            if [p for p in paths if p in expected] != expected or not all(p.is_file() for p in paths):
                raise ValueError(f'{page} 请核对外链样式及加载顺序')
            checked.append(page)
        elif key == 'cloud':
            web = project / 'web'
            bundle = cloud_css(web)
            def cloud(head):
                styles = list(STYLE.finditer(head))
                if len(styles) != 1 or '[data-topic]' not in styles[0][1]:
                    raise ValueError('云专题样式块异常')
                return head[:styles[0].start(1)] + bundle + head[styles[0].end(1):]
            update(project / 'index.html', cloud)
            if (web / 'dist/index.html').is_file():
                update(web / 'dist/index.html', cloud)
    return checked, changes


def write(path, text):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        tmp.write(text.encode('utf-8'))
    pending = Path(tmp.name)
    try:
        pending.chmod(path.stat().st_mode & 0o777 if path.exists() else 0o644)
        os.replace(pending, path)
    finally:
        pending.unlink(missing_ok=True)


def main(project=None):
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--check', action='store_true', help='只读检查，发现不同步时返回非零状态')
    mode.add_argument('--sync', action='store_true', help='同步样式及静态组件，不重建数据')
    if not project:
        parser.add_argument('--only', action='append', choices=PROJECTS, help='仅检查或同步指定项目，可重复')
    args = parser.parse_args()
    projects = [project] if project else list(dict.fromkeys(args.only or PROJECTS))
    sync = args.sync or (project and not args.check)
    try:
        checked, changes = plan(ROOT, projects)
        for path, text in changes.items():
            if sync:
                write(path, text)
            print('已同步' if sync else '待同步', path.relative_to(ROOT))
    except (ValueError, OSError) as err:
        raise SystemExit(str(err)) from err
    print(f'{len(projects)} 个项目，检查 {len(checked)} 个文件，差异 {len(changes)} 个')
    if changes and not sync:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
