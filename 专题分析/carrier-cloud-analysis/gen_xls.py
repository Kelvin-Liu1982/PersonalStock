# -*- coding: utf-8 -*-
"""生成《中国三大运营商云业务分析》本地数据源文件（Excel 2003 XML Spreadsheet）。
纯文本 XML、单文件多 Worksheet，可被 Excel / WPS / Numbers / LibreOffice 直接打开。"""
import os
import xml.sax.saxutils as su
import xml.etree.ElementTree as ET

# 基于脚本自身位置定位输出目录，目录迁移后不失效
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(BASE_DIR, "运营商云业务分析_数据源.xls")  # 中间产物，末尾会清理

def cell(v):
    if v is None:
        return '<Cell><Data ss:Type="String"></Data></Cell>'
    if isinstance(v, bool):
        return '<Cell><Data ss:Type="String">%s</Data></Cell>' % v
    if isinstance(v, (int, float)):
        # bool 是 int 子类，已在上文排除
        return '<Cell><Data ss:Type="Number">%s</Data></Cell>' % v
    s = str(v).strip()
    # 只有纯数字（整数或小数，不含任何非数字字符）才使用 Number；日期、≈、>、— 等全部用 String
    if s and (s.replace('.', '', 1).isdigit()):
        return '<Cell><Data ss:Type="Number">%s</Data></Cell>' % s
    return '<Cell><Data ss:Type="String">%s</Data></Cell>' % su.escape(s)

def table(rows, widths=None, header_rows=1):
    col_count = max(len(r) for r in rows) if rows else 0
    row_count = len(rows)
    out = ['<Table ss:ExpandedColumnCount="%d" ss:ExpandedRowCount="%d">' % (col_count, row_count)]
    if widths:
        for w in widths:
            out.append('<Column ss:Width="%d"/>' % w)
    for ri, r in enumerate(rows):
        style = ' ss:StyleID="hdr"' if ri < header_rows else ''
        out.append('<Row%s>%s</Row>' % (style, ''.join(cell(x) for x in r)))
    out.append('</Table>')
    return ''.join(out)

sheets = []
raw_sheets = []
def add(name, rows, widths=None, header_rows=1):
    sheets.append((name, table(rows, widths, header_rows)))
    raw_sheets.append((name, rows, widths, header_rows))

# ---------- 00 说明与口径 ----------
add('00_说明与口径', [
 ['板块', '项目', '内容 / 数值', '单位 / 来源'],
 ['说明', '标题', '中国三大运营商云业务分析 · 本地数据源（五维分析框架）', ''],
 ['说明', '生成日期', '2026-08-20', ''],
 ['说明', '数据基准', '财务表现维度(D2)已更新至 2025 港股年报；其余维度(D1/D3/D4/D5)引用 2024 锚点，可按同法同步', ''],
 ['说明', '重要口径变更', '中国移动 2025 起不再单列"移动云"，改披露"算力服务"(898亿，含移动云+IDC)；2024→2025 不可直接同比', ''],
 ['说明', '利润口径', '三家均未披露云业务独立净利润，利润分析以集团盈利作代理并明确说明', ''],
 ['说明', '数据性质', '图表内嵌示例/锚点数据；标注"估/示例/未披露"者非官方精确披露，正式分析须按《指标口径字典》采集校核', ''],
 ['说明', '合规提醒', '政务云份额不同机构(IDC/信通院/赛迪)口径差异大，避免跨源直接相减；部分收入含集团内交易', ''],
 ['KPI', '天翼云收入(2025)', 1207, '亿元 · 2025年报'],
 ['KPI', '移动·算力服务(2025)', 898, '亿元 · 2025年报'],
 ['KPI', '联通云收入(2025估)', 722, '亿元 · 估算'],
 ['KPI', '政务公有云份额(电信第一)', 26.1, '% · IDC 2024'],
 ['索引', '01_*', '基础设施与底座能力(D1)', ''],
 ['索引', '02_*', '财务表现与市场份额(D2)', ''],
 ['索引', '03_*', '战略定位与目标客群(D3)', ''],
 ['索引', '04_*', '产品矩阵与技术生态(D4)', ''],
 ['索引', '05_*', '组织架构与体制机制(D5)', ''],
 ['索引', '06_*', '指标口径字典', ''],
], widths=[12, 26, 64, 22])

# ---------- 01 基础设施 D1 ----------
add('01_智算规模_D1', [
 ['运营商', '年份', '类型', '智算规模(EFLOPS)', '口径'],
 ['中国移动', '2025', '自有', 92.5, '年报全年'],
 ['中国移动', '2025', '接入/合作', 0, '—'],
 ['中国移动', '2026', '自有', 107, '预估'],
 ['中国移动', '2026', '接入/合作', 0, '—'],
 ['中国电信', '2025', '自有', 46, '年报全年'],
 ['中国电信', '2025', '接入/合作', 45, '年报全年'],
 ['中国电信', '2026', '自有', 55, '预估'],
 ['中国电信', '2026', '接入/合作', 45, '预估'],
 ['中国联通', '2025', '自有', 45, '年报全年'],
 ['中国联通', '2025', '接入/合作', 0, '—'],
 ['中国联通', '2026', '自有', 60, '预估'],
 ['中国联通', '2026', '接入/合作', 0, '—'],
], widths=[16, 10, 14, 16, 16])

add('01_云网融合能力_D1', [
 ['能力维度', '天翼云', '移动云', '联通云', '说明'],
 ['低时延', 88, 82, 76, '示例评分(0-100)'],
 ['跨域调度', 85, 88, 74, '示例评分(0-100)'],
 ['确定性网络', 82, 78, 72, '示例评分(0-100)'],
 ['SD-WAN', 80, 84, 78, '示例评分(0-100)'],
 ['算网大脑', 90, 86, 75, '示例评分(0-100)'],
], widths=[16, 12, 12, 12, 22])

add('01_东数西算矩阵_D1', [
 ['八大枢纽', '天翼云(电信)', '移动云(移动)', '联通云(联通)', '覆盖等级含义'],
 ['京津冀', 3, 3, 2, '3=自建核心,2=合作,1=规划,0=缺失'],
 ['长三角', 3, 3, 2, ''],
 ['粤港澳', 2, 2, 3, ''],
 ['成渝', 2, 2, 1, ''],
 ['贵州', 2, 1, 1, ''],
 ['内蒙古', 2, 1, 1, ''],
 ['甘肃', 1, 1, 1, ''],
 ['宁夏', 1, 1, 1, ''],
], widths=[14, 16, 16, 16, 30])

# ---------- 02 财务 D2 ----------
add('02_云收入总览_D2', [
 ['运营商', '云/算力收入(亿元)', '集团总营收(亿元)', '收入增速(%)', '占集团营收(%)', '口径/备注'],
 ['天翼云', 1207, 5296, 6.0, 22.8, '2025年报'],
 ['移动·算力服务', 898, 10502, 11.1, 8.6, '2025年报；口径已变更为"算力服务"'],
 ['联通云(估)', 722, 3922, 5.2, 18.4, '2025估算'],
], widths=[16, 18, 18, 14, 16, 34])

add('02_收入增长轨迹_D2', [
 ['年份', '天翼云', '移动云', '联通云', '备注'],
 [2021, 279, 242, 163, ''],
 [2022, 579, 503, 361, ''],
 [2023, 972, 833, 510, ''],
 [2024, 1139, 1004, 686, ''],
 [2025, 1207, 898, 722, '移动2025为"算力服务"口径(原移动云1004)；联通2025估算'],
], widths=[10, 12, 12, 12, 40])

add('02_CapEx_D2', [
 ['运营商', '年份', '总CapEx(亿元)', '算力投资(披露)', '算力投资_数值(亿元)', '算力占比(%)', '算力增速(%)', '备注'],
 ['中国电信', '2025实际', 804, '202', 202, 25.1, '—', ''],
 ['中国电信', '2026规划', 730, '255', 255, 34.9, 26.2, ''],
 ['中国移动', '2025实际', 1509, '≈233', 233, 15.4, '—', ''],
 ['中国移动', '2026规划', 1366, '378', 378, 27.7, 62.4, ''],
 ['中国联通', '2025实际', 542, '未披露', None, '—', '—', '算力未披露'],
 ['中国联通', '2026规划', 500, '>175', 175, '>35', '—', '仅给占比下限'],
], widths=[14, 12, 16, 16, 18, 14, 14, 20])

add('02_市场份额_D2', [
 ['细分市场', '数据时点', '厂商', '份额(%)', '运营商系', '备注'],
 ['公有云 IaaS', '2025H2', '阿里云', 27.9, '否', '基础设施层，最新'],
 ['公有云 IaaS', '2025H2', '华为云', 9.5, '否', ''],
 ['公有云 IaaS', '2025H2', '天翼云', 12.1, '是', '运营商中第三'],
 ['公有云 IaaS', '2025H2', '移动云', 10.1, '是', '反超华为跻身TOP3'],
 ['公有云 IaaS', '2025H2', '腾讯云', 8.0, '否', ''],
 ['公有云 IaaS', '2025H2', '其他', 32.4, '否', ''],
 ['公有云 IaaS', '2024H2', '阿里云', 26.1, '否', '对比期'],
 ['公有云 IaaS', '2024H2', '华为云', 13.2, '否', ''],
 ['公有云 IaaS', '2024H2', '天翼云', 13.1, '是', ''],
 ['公有云 IaaS', '2024H2', '移动云', 9.3, '是', ''],
 ['公有云 IaaS', '2024H2', '腾讯云', 8.1, '否', ''],
 ['公有云 IaaS', '2024H2', '其他', 30.2, '否', ''],
 ['公有云 IaaS+PaaS(估)', '估算', '阿里云', 25.8, '否', '综合能力层，加权估算'],
 ['公有云 IaaS+PaaS(估)', '估算', '华为云', 12.7, '否', ''],
 ['公有云 IaaS+PaaS(估)', '估算', '天翼云', 11.7, '是', ''],
 ['公有云 IaaS+PaaS(估)', '估算', '腾讯云', 9.0, '否', ''],
 ['公有云 IaaS+PaaS(估)', '估算', '移动云', 7.9, '是', ''],
 ['公有云 IaaS+PaaS(估)', '估算', 'AWS', 2.5, '否', '外部'],
 ['公有云 IaaS+PaaS(估)', '估算', '其他', 30.6, '否', ''],
 ['政务云(整体)', '2024', '华为云', 16.5, '否', '含专属云'],
 ['政务云(整体)', '2024', '中国电信', 7.0, '是', '运营商中最高'],
 ['政务云(整体)', '2024', '中国移动', 3.4, '是', ''],
 ['政务云(整体)', '2024', '中国联通', 2.9, '是', ''],
 ['政务云(整体)', '2024', '其他', 69.2, '否', ''],
 ['专属云/私有云(To B)', '2024H1', '天翼云', 21.4, '是', '运营商包揽前三'],
 ['专属云/私有云(To B)', '2024H1', '移动云', 13.9, '是', ''],
 ['专属云/私有云(To B)', '2024H1', '联通云', 12.1, '是', ''],
 ['专属云/私有云(To B)', '2024H1', '其他', 52.6, '否', ''],
], widths=[24, 12, 14, 12, 12, 28])

# ---------- 03 战略 D3 ----------
add('03_战略三维对比_D3', [
 ['运营商', '① 政务公有云市场份额', '② 5G+云网融合行业商用案例(代表)', '③ 头部央国企上云渗透(承接/机会)'],
 ['天翼云(电信)', '26.1%（IDC 2024 政务公有云，第一，连续4年；IaaS/PaaS/SaaS三细分均第一）；承载20+省级、300+地市级政务云',
  '苏州车路云协同无人环卫、沈飞民机5G+AI专网、辽河油田/营口港/海上油气5G专网；覆盖交通/工业/能源',
  '牵头建设国资央企云资源池；运营商系政务/央企数字化增势最突出'],
 ['移动云(移动)', '政务云整体份额约3–4%（IDC 2024，含专属云）；政务公有云未单列披露',
  '利源新能5G-A智慧工厂(效率+30%、制氢+45%)、京沪高铁5G-A智能专网、天工工业互联网(中远海运/温岭泵阀)、牡丹江10家三甲智慧医疗(绽放杯一等奖)',
  '央企上云覆盖率86%（国资委2023）；"移动天工"工业互联网品牌化，覆盖制造/能源/交通央企'],
 ['联通云(联通)', '政务云整体份额约2.9%（IDC 2024）；政务公有云未单列披露',
  '国能汉川5G智慧电厂(5G-A毫米波通感一体，绽放杯全国二等奖)、5G+AI通感一体',
  '联通数科/联通资本支撑；运营商系央国企云主力之一'],
], widths=[16, 40, 46, 40])

add('03_行业渗透热力_D3', [
 ['行业', '天翼云', '移动云', '联通云', '说明'],
 ['金融', 70, 55, 60, '解决方案渗透率(0-100)，示例数据'],
 ['医疗', 65, 60, 58, ''],
 ['工业', 60, 72, 55, ''],
 ['交通', 68, 66, 70, ''],
 ['政务', 90, 82, 78, ''],
 ['教育', 55, 58, 52, ''],
], widths=[12, 12, 12, 12, 26])

# ---------- 04 产品 D4 ----------
add('04_收入结构_D4', [
 ['运营商', 'IaaS(%)', 'PaaS(%)', 'SaaS(%)', '说明'],
 ['天翼云', 70, 22, 8, '运营商普遍IaaS过重(>70%)，原型示意'],
 ['移动云', 68, 24, 20, ''],
 ['联通云', 72, 20, 8, ''],
], widths=[14, 12, 12, 12, 30])

add('04_自研大模型_D4', [
 ['运营商', '核心AI研发团队人数(人,估)', '行业大模型落地数量(个)', '行业智能体/解决方案数(个)', '备注'],
 ['天翼云', 3200, 110, 350, '团队人数估算(年报不单列)；大模型数110+来自2025年报'],
 ['移动云', 4200, 50, 130, '团队人数估算；大模型数50+来自2025年报'],
 ['联通云', 1800, 30, 60, '团队人数估算；大模型数为估算'],
], widths=[14, 22, 22, 24, 34])

add('04_生态规模_D4', [
 ['运营商', 'ISV合作伙伴数(家)', '生态资本投资估算(亿元)', '战略投资/并购事件数(示意)', '备注'],
 ['天翼云', 4200, 85, 60, '示意/估算，按年报+发布会+企查查采集'],
 ['移动云', 3800, 120, 75, '移动资本投入最积极'],
 ['联通云', 2600, 50, 40, ''],
], widths=[14, 18, 20, 22, 30])

# ---------- 05 组织 D5 ----------
add('05_独立运营时间线_D5', [
 ['年份', '事件', '运营商'],
 [2019, '移动云起步', '移动'],
 [2021, '天翼云科技独立(独立法人，分拆预期)', '电信'],
 [2021, '联通数科成立', '联通'],
 [2023, '天翼云分拆预期', '电信'],
 [2024, '千亿云俱乐部', '移动'],
], widths=[10, 40, 12])

add('05_考核权重_D5', [
 ['运营商', '云/数字化KPI权重(%)', '传统通信KPI权重(%)', '说明'],
 ['电信', 45, 55, '省公司考核权重，示例结构'],
 ['移动', 48, 52, ''],
 ['联通', 42, 58, ''],
], widths=[14, 22, 22, 24])

# ---------- 06 指标口径字典 ----------
add('06_指标口径字典', [
 ['维度', '指标', '定义/口径', '单位', '主要来源'],
 ['D1 底座', '智算规模', '自有+接入智能算力，需区分"自建/合作"两口径', 'EFLOPS', '年报/业绩会'],
 ['D1 底座', '云网融合度', '算网大脑就绪、跨域调度时延、确定性网络城市数', '评分/ms/个', '年报/工信部'],
 ['D1 底座', 'IDC机架与布局', '八大枢纽机架数、上架率、AIDC占比', '万架/%', '年报/信通院'],
 ['D2 财务', '云业务收入', '产业数字化中云业务(分IaaS/PaaS/SaaS)', '亿元/%', '年报'],
 ['D2 财务', 'CapEx算力占比', '算力/产业数字化投资÷总资本开支', '%', '年报资本开支表'],
 ['D2 财务', '政务云份额', '政务公有云/专属云/运营服务市场份额', '%', 'IDC/赛迪'],
 ['D3 战略', '政务覆盖', '承载省级/地市级政务云数量', '个', '年报/政府采购网'],
 ['D3 战略', '行业渗透率', '各行业解决方案数/行业收入占比', '个/%', '白皮书/披露'],
 ['D3 战略', '政务公有云份额', '政务公有云(IaaS/PaaS/SaaS)市场占有率，IDC口径', '%', 'IDC政务云报告'],
 ['D3 战略', '5G+云网融合案例', '5G专网/云网融合行业商用标杆项目数(含获奖)', '个', '公司披露/绽放杯'],
 ['D3 战略', '央国企上云渗透', '央企上云覆盖率/国资云使用比例(承接机会)', '%', '国资委/券商'],
 ['D4 产品', '产品结构', 'IaaS:PaaS:SaaS收入结构', '%', '年报/发布会'],
 ['D4 产品', '自研大模型', '核心AI研发团队人数、行业大模型落地数量、行业智能体数', '人/个', '年报/发布会'],
 ['D4 产品', '生态规模', 'ISV合作伙伴数、生态资本投资估算(产业基金/投资并购)', '家/亿元', '企查查/生态大会'],
 ['D5 组织', '独立运营度', '独立法人/分拆上市进展/研发占比', '等级/%', '工商/年报'],
 ['D5 组织', '云KPI权重', '省公司云业务考核权重', '%', '内部制度/调研'],
], widths=[14, 16, 40, 14, 20])

# ---------- 生成 XML ----------
header = (
 '<?xml version="1.0" encoding="UTF-8"?>\n'
 '<?mso-application progid="Excel.Sheet"?>\n'
 '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"\n'
 ' xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"\n'
 ' xmlns:x="urn:schemas-microsoft-com:office:excel">\n'
 ' <Styles>\n'
 '  <Style ss:ID="Default"><Alignment ss:Vertical="Top" ss:WrapText="1"/></Style>\n'
 '  <Style ss:ID="hdr"><Font ss:Bold="1" ss:Color="#FFFFFF"/>'
 '   <Interior ss:Color="#1A6FD4" ss:Pattern="Solid"/>'
 '   <Alignment ss:Vertical="Center" ss:WrapText="1"/></Style>\n'
 ' </Styles>\n'
)
wopts = '<WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><ProtectObjects>False</ProtectObjects><ProtectScenarios>False</ProtectScenarios></WorksheetOptions>'
body = ''.join('<Worksheet ss:Name="%s">%s%s</Worksheet>\n' % (su.escape(n), t, wopts) for n, t in sheets)
xml = header + body + '</Workbook>\n'

with open(OUT, 'w', encoding='utf-8') as f:
    f.write(xml)

# ---------- 校验：解析 + 计数 ----------
ns = '{urn:schemas-microsoft-com:office:spreadsheet}'
tree = ET.parse(OUT)
ws = tree.findall(ns + 'Worksheet')
print('OK: 已生成 %s' % OUT)
print('Worksheet 总数: %d' % len(ws))
for w in ws:
    print('  -', w.get(ns + 'Name'))

# ---------- 同步生成标准 .xlsx（兼容性更好） ----------
XLSX_OUT = OUT.replace('.xls', '.xlsx')

def col_ref(idx):
    """1-based -> Excel 列标 A, B, ..., Z, AA, AB"""
    s = ''
    while idx > 0:
        idx, r = divmod(idx - 1, 26)
        s = chr(65 + r) + s
    return s

def _escape(text):
    if text is None:
        return ''
    return str(text).replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')

def _is_num_x(v):
    if isinstance(v, bool):
        return False
    if isinstance(v, (int, float)):
        return True
    s = str(v).strip()
    if not s:
        return False
    if s.startswith('-'):
        s = s[1:]
    return s.replace('.', '', 1).isdigit()

def _row_xml(ri, r, header_rows=1):
    parts = ['<row r="%d" s="%d">' % (ri, 1 if ri <= header_rows else 0)]
    for ci, v in enumerate(r, 1):
        ref = col_ref(ci) + str(ri)
        style = ' s="1"' if ri <= header_rows else ''
        if v is None or str(v).strip() == '':
            parts.append('<c r="%s"%s><v></v></c>' % (ref, style))
        elif _is_num_x(v):
            parts.append('<c r="%s"%s><v>%s</v></c>' % (ref, style, float(v)))
        else:
            parts.append('<c r="%s"%s t="inlineStr"><is><t>%s</t></is></c>' % (ref, style, _escape(v)))
    parts.append('</row>')
    return ''.join(parts)

def _sheet_xml(rows, widths=None, header_rows=1):
    parts = ['<?xml version="1.0" encoding="UTF-8"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">']
    if widths:
        parts.append('<cols>')
        for i, w in enumerate(widths, 1):
            parts.append('<col min="%d" max="%d" width="%d" customWidth="1"/>' % (i, i, w))
        parts.append('</cols>')
    parts.append('<sheetData>')
    for ri, r in enumerate(rows, 1):
        parts.append(_row_xml(ri, r, header_rows))
    parts.append('</sheetData></worksheet>')
    return ''.join(parts)

NS_R = 'http://schemas.openxmlformats.org/package/2006/relationships'
NS_S = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
NS_RPR = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

sheet_entries = []
for idx, (name, _, _, _) in enumerate(raw_sheets, 1):
    sheet_entries.append('<sheet name="%s" sheetId="%d" r:id="rId%d"/>' % (_escape(name), idx, idx + 1))

workbook_xml = '<?xml version="1.0" encoding="UTF-8"?>\n<workbook xmlns="%s" xmlns:r="%s"><sheets>%s</sheets></workbook>' % (NS_S, NS_RPR, ''.join(sheet_entries))

rels_xml = '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="%s">' % NS_R
rels_xml += '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
for idx, _ in enumerate(raw_sheets, 1):
    rels_xml += '<Relationship Id="rId%d" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet%d.xml"/>' % (idx + 1, idx)
rels_xml += '</Relationships>'

root_rels_xml = '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="%s"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' % NS_R

content_types_xml = '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
content_types_xml += '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
content_types_xml += '<Default Extension="xml" ContentType="application/xml"/>'
content_types_xml += '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
content_types_xml += '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
for idx, _ in enumerate(raw_sheets, 1):
    content_types_xml += '<Override PartName="/xl/worksheets/sheet%d.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' % idx
content_types_xml += '</Types>'

styles_xml = '<?xml version="1.0" encoding="UTF-8"?>\n<styleSheet xmlns="%s">' \
             '<fonts count="2"><font><name val="Calibri"/><sz val="11"/></font><font><b/><name val="Calibri"/><sz val="11"/></font></fonts>' \
             '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' \
             '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' \
             '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' \
             '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' \
             '</styleSheet>' % NS_S

import zipfile
with zipfile.ZipFile(XLSX_OUT, 'w', zipfile.ZIP_DEFLATED) as zf:
    zf.writestr('[Content_Types].xml', content_types_xml)
    zf.writestr('_rels/.rels', root_rels_xml)
    zf.writestr('xl/_rels/workbook.xml.rels', rels_xml)
    zf.writestr('xl/workbook.xml', workbook_xml)
    zf.writestr('xl/styles.xml', styles_xml)
    for idx, (name, rows, widths, header_rows) in enumerate(raw_sheets, 1):
        zf.writestr('xl/worksheets/sheet%d.xml' % idx, _sheet_xml(rows, widths, header_rows))

print('OK: 已生成 %s' % XLSX_OUT)
print('Worksheet 总数: %d' % len(raw_sheets))

# ---------- 清理中间产物 .xls，仅保留 .xlsx ----------
if os.path.exists(OUT):
    os.remove(OUT)
    print('已清理中间文件 %s（仅保留 .xlsx）' % os.path.basename(OUT))
