"""国债专题静态资源。构建时内嵌，单页可离线阅读。"""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
STYLES = json.loads((HERE / 'styles.json').read_text(encoding='utf-8'))
MACRO = '国债传导研究.html'
INDEX = 'dividend-index/红利与国债.html'
SECTOR = 'sector-dividends/行业红利与国债.html'
DRIVERS = 'output/drivers.html'
FRAME = 'output/framework.html'
FLOWS = 'output/flows.html'
PAGES = [MACRO, INDEX, SECTOR, DRIVERS, FRAME, FLOWS]
TITLES = {FRAME:'分析框架', DRIVERS:'驱动归因', FLOWS:'债券供需',
          MACRO:'国债传导', INDEX:'中证红利', SECTOR:'行业红利'}
DOWNLOADS = {MACRO:'part-04', INDEX:'part-05', SECTOR:'part-03'}


def asset(name):
    return (HERE / name).read_text(encoding='utf-8')


def styles(page):
    common = ROOT.parents[1] / 'common/topic-ui/topic.css'
    base = common.read_text(encoding='utf-8') if common.is_file() else asset('topic.css')
    layers = [base, (ROOT / 'rates.css').read_text(encoding='utf-8')]
    layers.extend(asset(name) for name in STYLES[page])
    return '<style id="rates-ui">' + '\n'.join(layers) + '</style>'


def links(page):
    targets = [FRAME, DRIVERS, MACRO, INDEX, SECTOR]
    if page in (DRIVERS, FLOWS):
        targets = [FRAME, DRIVERS, FLOWS, MACRO]
        if page == DRIVERS:
            targets.extend([INDEX, SECTOR])
    anchors = []
    for target in targets:
        url = target if page == MACRO else '../' + target
        if page in (DRIVERS, FLOWS) and target.startswith('output/'):
            url = Path(target).name
        current = ' aria-current="page"' if page == target else ''
        anchors.append(f'<a href="{url}"{current}>{TITLES[target]}</a>')
    return ''.join(anchors)


def template(page, source):
    source = source.replace('{{styles}}', styles(page))
    if page == FRAME:
        return source
    if page in DOWNLOADS:
        home = '../../index.html' if page == MACRO else '../../../index.html'
        bar = asset('report-bar.html').replace('{{home}}', home).replace('{{download}}', DOWNLOADS[page])
        source = source.replace('{{chapters}}', asset('chapters.js'))
        helpers = asset('report.js')
    else:
        target, caption = ('sources', '数据覆盖') if page == DRIVERS else ('method', '数据与方法')
        bar = asset('data-bar.html').replace('{{target}}', target).replace('{{caption}}', caption)
        helpers = asset('data.js')
    return (source.replace('{{bar}}', bar.strip()).replace('{{links}}', links(page))
            .replace('{{tables}}', asset('tables.js')).replace('{{helpers}}', helpers))
