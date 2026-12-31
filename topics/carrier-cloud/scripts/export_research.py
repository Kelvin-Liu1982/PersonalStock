"""Extract cached workbook figures and bundle cited documents for the offline dashboard."""
from pathlib import Path
import base64
import json
import re
import xml.etree.ElementTree as ET
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web/src/research"
OUT.mkdir(exist_ok=True)
books = list(ROOT.glob("outputs/*/*.xlsx"))

def workbook(token):
    path, = [p for p in books if token in p.name]
    sheets = {}
    with ZipFile(path) as z:
        strings = [''.join(x.itertext()) for x in ET.fromstring(z.read('xl/sharedStrings.xml'))]
        for i, sheet in enumerate(ET.fromstring(z.read('xl/workbook.xml')).findall('.//{*}sheet'), 1):
            cells = sheets[sheet.get('name')] = {}
            for c in ET.fromstring(z.read(f'xl/worksheets/sheet{i}.xml')).findall('.//{*}c'):
                value = c.findtext('{*}v')
                if value and c.get('t', 'n') == 'n':
                    cells[c.get('r')] = float(value)
                elif value and c.get('t') == 's':
                    cells[c.get('r')] = strings[int(value)]
    return sheets

def dump(name, data):
    (OUT / (name+'.json')).write_text(json.dumps(data, ensure_ascii=False, separators=(',',':')),encoding='utf8')

a, b, c = [workbook('第'+n+'阶段') for n in ('十三','十四','十五')]
companies = []
checks = []
for i,op in enumerate(['电信','移动','联通']):
    base = a['中国'+op]
    internal=a[op+'合并']
    companies.append(dict(name=op,target=base['H41'],
        cloud25=base['C6'],ai25=base['C7'],cloud26=base['D6'],ai26=base['D7'],
        cloudGrowth=a['参数']['C'+str(8+i)],aiGrowth=a['参数']['C'+str(11+i)],
        built=base['H11'],penetration=base['H13'],netShare=base['H17'],
        quotes=[a['基期证据']['CDE'[i]+str(j)] for j in (11,12,13)],
        internal=[internal['G'+str(j)] for j in (7,8,9,10)]))
    for mode in '原试客':
        s = c[mode+op]
        checks.append([[s[col+str(row)] for row in (14,18,19,20,21)] for col in 'CDEFGHIJKLMNO'])

def series(sheet,rows,col='C'):
    return [a[sheet][col+str(j)] for j in rows]

dump('inputs',dict(companies=companies, terms=[b['承担条件']['C'+str(i)] for i in (9,10,11,12,13,14,15,20,21,26)],
    residual=a['寿命参数']['C17'],life=series('寿命参数',[7,8,9,13,14,15,16,18,19]),
    purchase=a['单机回报']['C10'],supply=series('优势参数',[9,10,11,14,20]),
    token=series('付费与交付',[17,21,36]),rates=series('模式回报',[26,27,28,29]),
    light=[series('模式回报',[6,7,8,9],col) for col in 'CDEF'],
    service=series('单客经济性',[6,7,10,11,12,13,14,15,21,25,26],'E'),
    subscription=series('经营驱动',[6,7,9,27]),
    task=series('结果收费',[12,14])+series('每单盈利',[26,29,31])+[a['电信结果']['G11']],
    network=series('参数',[22,24,25,27]), facility=series('合同核验',[6,7,8,9])))
dump('checks',checks)
docs=[]
for i in range(1,16):
    files=list(ROOT.glob(f'PHASE{i}_*.md'))
    content=files[0].read_text() if files else ''
    urls=list(dict.fromkeys(re.findall(r'\[([^\]]+)\]\((https?://[^)]+)\)',content)))
    token={4:'百元盈利',5:'2030业务'}.get(i,'第'+('_ 一 二 三 四 五 六 七 八 九 十 十一 十二 十三 十四 十五'.split()[i])+'阶段')
    assets=[p for p in books if token in p.name]
    if i==3:
        assets.append(ROOT/'PHASE3_PROJECT_EVIDENCE.csv')
        urls=list(dict.fromkeys(urls+[('项目公告 '+str(j+1),u) for j,u in enumerate(dict.fromkeys(re.findall(r'https?://[^"]+',assets[0].read_text())))]))
    if not assets and not content:
        raise ValueError(i)
    docs.append(dict(content=content,links=urls,files=[dict(name=p.name,data=base64.b64encode(p.read_bytes()).decode()) for p in assets]))
dump('docs',docs)
