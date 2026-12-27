"""读 data/ 下按维度拆分的数据源 → 注入 output/index.html 标记块。

数据源（2026-09-12 起，替代原单一主表）：
    data/00_总览.xlsx              元信息 / 顶栏 / HERO / 数据源
    data/NN_<维度名>.xlsx          _维度信息 / _指标现值 / 每个指标一个 sheet（长表）

数据 sheet 长表约定（年份/月份为行，数值为列）：
    第 1 行：指标 | 单位 | 口径 | 频率
    第 2 行：<名称> | <单位> | <口径> | <频率>
    第 3 行：（空行）
    第 4 行：年份 | 数值                        ← 单序列
             年份 | 全社会总量 | 同比增速 | 备注  ← 多序列（可再列若干）
    第 5 行起：2016 | 5.92 | 5.0 | 疫情 …

**多序列规则**（2026-09-15 起）：
- 数据表头行里，除首列（期次）外，**所有纯数值列都算一条序列**，列名即序列名；
  含文本/空值的列（如「备注」）自动跳过。想少画几条就把对应列删掉。
- 副轴（右轴）：元数据里的「副轴」字段可显式列出序列名（逗号分隔）；
  未显式声明时，序列名含「增速 / 占比 / 率」的自动走右轴（画虚线）。
- 可选元数据「数据列」：显式指定要画哪些列（逗号分隔），优先级最高。
- 缺值单元格输出为 `null`，图上按**断线**处理（不会被当成 0 画到底部）。

只替换 /*ELEC_DATA_START*/ … /*ELEC_DATA_END*/ 之间内容，绝不碰 CSS/布局/渲染逻辑。
渲染由 HTML 内的 IIFE 读 window.ELEC_DATA 完成（数据驱动 SVG）。

用法：
    <venv>/bin/python src/build_html.py
"""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from paths import (DATA, SRC, HTML, MARK_START, MARK_END,  # noqa: E402
                   GEO_JSON, GEO_MARK_START, GEO_MARK_END,
                   CHINA_JSON, MAP_MARK_START, MAP_MARK_END)
from policy_impact import load_impact
from pricing import pricing_dashboard
from finance_forecast import dashboard as finance_outlook
from finance import dashboard as finance_dashboard
from price_forecast import dashboard as price_outlook
from transition import dashboard as transition_dashboard
from outlook import dashboard as transition_outlook
from balance import build_balance, MODEL, forecast_data
from xlsx_read import read_workbook  # noqa: E402

META_COLS = ["指标", "单位", "口径", "频率", "副轴", "数据列", "图表类型"]
OVERVIEW = "00_总览.xlsx"
PERIOD_HEADERS = ("期次", "年份", "月份", "季度")   # 季度表头（分电源发电设备利用小时·季度）
NON_SERIES = {"备注", "说明", "数据源", "注"}
RIGHT_AXIS_HINT = re.compile(r"增速|占比|率")

# 月度 sheet 名（去「（月度）」后）-> 年度卡名 的别名映射。
MONTHLY_NAME_ALIAS = {
    # 维度②：月度 sheet 用简洁名，挂到年度卡「全国碳价CEA均价」
    "全国碳价CEA": "全国碳价CEA均价",
}

# 仅指定相邻展示位置。规上工业月报与年度全社会统计不能共用同一序列。
GENERATION_MONTHLY = {
    "全口径发电量": ("全口径发电量", "全口径发电量"),
    "规上发电量": ("规上工业发电量", "规上工业发电量"),
    "分类型全口径发电量": ("分类型发电量", "分类型全口径发电量"),
    "分类型规上发电量": ("分类型规上工业发电量", "分类型规上工业发电量"),
}


def _rows(rows, skip=1):
    for i, r in enumerate(rows):
        if i < skip:
            continue
        yield r


def _first_cell(v):
    return "" if v is None else v


def _tonum(v):
    """单元格值 → float；非数值返回 None。"""
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    if isinstance(v, str):
        s = v.strip().replace(",", "").replace("%", "")
        if not s:
            return None
        try:
            return float(s)
        except ValueError:
            return None
    return None


def _num(v):
    n = _tonum(v)
    return 0.0 if n is None else n


def _split_list(s):
    return [x.strip() for x in re.split(r"[,，]", str(s or "")) if x.strip()]


def axis_of(name, right_names):
    if name in right_names:
        return "right"
    return "right" if RIGHT_AXIS_HINT.search(name) else "left"


def read_long(rows):
    """读长表数据 sheet → {name, unit, caliber, labels, series[{name,pts,axis}], pts}。"""
    rows = [list(r) for r in rows]
    if len(rows) < 2:
        return None

    # 元数据：第 1 行表头 + 第 2 行值
    meta_map = {}
    h0 = [str(_first_cell(h)).strip() for h in rows[0]]
    for i, h in enumerate(h0):
        if h in META_COLS and i < len(rows[1]):
            v = rows[1][i]
            if v is not None:
                meta_map[h] = str(v).strip()

    # 数据表头：首列为 期次 / 年份 / 月份 的那一行
    start = None
    for idx, r in enumerate(rows):
        if r and str(_first_cell(r[0])).strip() in PERIOD_HEADERS:
            start = idx
            break
    if start is None:
        return None

    header = [str(_first_cell(v)).strip() for v in rows[start]]
    data = [r for r in rows[start + 1:] if r and r[0] not in (None, "")]
    if not data:
        return None

    labels = [str(_first_cell(r[0])).strip() for r in data]
    right = set(_split_list(meta_map.get("副轴", "")))
    picked = _split_list(meta_map.get("数据列", ""))

    series = []
    for j in range(1, len(header)):
        name = header[j]
        if not name or name in NON_SERIES:
            continue
        if picked and name not in picked:
            continue
        vals = [(r[j] if j < len(r) else None) for r in data]
        present = [v for v in vals if v not in (None, "")]
        nums = [_tonum(v) for v in present]
        if not nums or len(nums) != len(present):
            continue                              # 含非数值 → 不是序列列
        series.append({"name": name,
                       "pts": [_tonum(v) for v in vals],   # 缺值 → null（JS 端断线，不画成 0）
                       "axis": axis_of(name, right)})

    if not labels or not series:
        return None
    # 可选「图表类型」元数据：柱状图/分组柱状图 → "bar"；柱线混合图 → "combo"。
    # 不认识的值按折线处理，避免改坏既有 sheet。
    ctype = meta_map.get("图表类型", "").strip()
    chart_type = ("bar" if ctype in ("柱状图", "分组柱状图", "bar")
                  else "combo" if ctype in ("柱线混合图", "combo") else "")
    return {"name": meta_map.get("指标") or "",
            "unit": meta_map.get("单位", ""),
            "caliber": meta_map.get("口径", ""),
            "labels": labels,
            "series": series,
            "chartType": chart_type,
            "pts": series[0]["pts"]}      # pts 保留，供单序列旧逻辑兜底


def load_overview():
    sheets, source = read_workbook(DATA / OVERVIEW)
    print(f"[build] {OVERVIEW}（读取通道={source}）")

    meta = {}
    for r in _rows(sheets["元信息"]):
        if r[0] is not None:
            meta[str(r[0])] = r[1]

    return meta


MAX_DIM = 5   # 看板维度固定为 01–05；06 通过 load_geo 独立加载


def dim_files():
    """data/ 下 NN_*.xlsx（NN 为两位数字且非 00），按序号排序。"""
    out = []
    for p in sorted(DATA.glob("[0-9][0-9]_*.xlsx")):
        if p.name == OVERVIEW:
            continue
        try:
            n = int(p.name[:2])
        except ValueError:
            continue
        if not (1 <= n <= MAX_DIM):
            print(f"[build] 跳过 {p.name}（专题数据文件，非 01–05 维度）")
            continue
        out.append((n, p))
    return sorted(out)


def read_series(sheets, sheet_name, col_name):
    """读月度/季度 sheet 指定数值列的全部 (期次, 值) 序列。找不到返回 []。

    复用 read_long 的列识别约定：表头行首列为 期次/年份/月份，数值列须可转 float。
    """
    rows = sheets.get(sheet_name)
    if not rows:
        return []
    start = None
    for idx, r in enumerate(rows):
        if r and str(_first_cell(r[0])).strip() in PERIOD_HEADERS:
            start = idx
            break
    if start is None:
        return []
    header = [str(_first_cell(v)).strip() for v in rows[start]]
    if col_name not in header:
        return []
    j = header.index(col_name)
    vals = []
    for r in rows[start + 1:]:
        if not r or r[0] in (None, ""):
            continue
        v = _tonum(r[j] if j < len(r) else None)
        vals.append((str(_first_cell(r[0])).strip(), v))
    return [(lab, v) for lab, v in vals if v is not None]


def bind_annual_comparison(chart, rows, peak):
    """2015 年仅供计算基期。保留季节归属、阶段标记与报告版本差异。"""
    head = rows[2]
    data = {str(_first_cell(r[0])): dict(zip(head, r)) for r in rows[3:] if r and r[0]}
    keep = [i for i, year in enumerate(chart["labels"]) if year != "2015"]
    chart["labels"] = [chart["labels"][i] for i in keep]
    for series in chart["series"]:
        series["pts"] = [series["pts"][i] for i in keep]
    chart["pts"] = chart["series"][0]["pts"]

    def column(field):
        return [data[t].get(field) for t in chart["labels"]]

    if peak:
        for series in chart["series"]:
            name = series["name"].split("峰值")[0]
            series["rates"] = [round(v * 100, 4) if v is not None else None
                               for v in column(name + "同比")]
        chart.update(winter=column("冬季"), winterStatus=column("冬季状态"),
                     summerDate=column("夏峰日期"), winterDate=column("冬峰日期"),
                     gap=column("夏减冬（亿千瓦）"), ratio=column("冬夏峰值比"))
    else:
        chart.update(reported=column("报告提升（百分点）"), change=column("相邻年差（百分点）"),
                     base=column("上年可比比重"))


def bind_capacity(chart, sheets, name):
    """保留 2015 年基数在底表中。净增按上期末计算，同比取单独的公布列。"""
    labels = [t for t in chart["labels"] if t != "2015"]
    series = chart["series"]
    for item in series:
        values = dict(zip(chart["labels"], item["pts"]))
        item["pts"] = [values[t] for t in labels]
    chart["labels"] = labels
    chart["pts"] = series[0]["pts"]

    def column(key):
        values = dict(read_series(sheets, name, key))
        return [values.get(t) for t in labels]

    total = name.startswith("全口径")
    for item in series:
        fuel = item["name"]
        if fuel != "同比增速":
            item["rates"] = column("同比增速" if total else fuel + "同比")
            item["net"] = column(fuel + "净增")
    if not total:
        chart["windSolarRates"] = column("风光合计同比")


def read_monthly_col(sheets, sheet_name, col_name):
    """读月度 sheet 指定数值列的 (最新期次, 最新值, 次新值)。不足两期返回 None。"""
    vals = read_series(sheets, sheet_name, col_name)
    if len(vals) < 2:
        return None
    (lab_last, v_last), (_, v_prev) = vals[-1], vals[-2]
    return lab_last, v_last, v_prev


def read_last_point(sheets, sheet_name, col_name="数值"):
    """读 sheet 指定数值列的最新一期 (期次, 值)。无数据返回 None。"""
    vals = read_series(sheets, sheet_name, col_name)
    return vals[-1] if vals else None


def bind_hours(chart, sheets, name):
    """2015 仅作基期。保留空值，禁止用跨期差值替代公布同比。"""
    keep = [i for i, t in enumerate(chart["labels"]) if t != "2015"]
    chart["labels"] = [chart["labels"][i] for i in keep]
    fields = {"change": "同比变化", "factor": "容量因子", "prior": "上年可比",
              "original": "上年原值", "direct": "直接差值"}
    if "季度" in name or "月度" in name:
        fields.update(period="单期估算", periodChange="单期同比估算", periodFactor="单期容量因子")
    for series in chart["series"]:
        prefix = series["name"] if name.startswith("分电源") else ""
        series["pts"] = [series["pts"][i] for i in keep]
        for key, suffix in fields.items():
            values = dict(read_series(sheets, name, prefix + suffix))
            series[key] = [values.get(t) for t in chart["labels"]]
    chart["pts"] = chart["series"][0]["pts"]


def policy_tables(sheets):
    """02 的月报、累计公告独立取数，跨月价格按成交量加权。"""
    tables = {}
    for name, fields in [('电力交易', 'date trade use share growth local cross term spot green greenGrowth penetration official prior greenPrior direct tradeGap greenGap'),
                         ('碳市场', 'date tons yuan price close listed block high low cumTons cumYuan cumPrice'),
                         ('绿证', 'date issued available traded single bundled p24 p25 p26')]:
        for period in ('年度', '月度', '累计'):
            if name+period not in sheets:
                continue
            batch = []
            for row in sheets[name+period][3:]:
                if not row[0]:
                    continue
                x = dict(zip(fields.split(),row[:6] if name=='绿证' and period=='年度' else row))
                if name=='电力交易':
                    x['share']=100*x['trade']/x['use']
                    x['penetration']=100*x['green']/x['trade']
                    for k in ('spot','cross'):
                        x[k+'Pct']=100*x[k]/x['trade'] if x[k] is not None else None
                    if x['greenGrowth'] is None:
                        x['greenGrowth']=x['direct']
                elif name=='碳市场':
                    x['price']=x['yuan']/x['tons']
                    x.update(volume=x['tons']/10000,amount=x['yuan']/1e8)
                    if period=='月度':
                        x.update(listed=x['listed']/10000,block=x['block']/10000)
                batch.append(x)
            tables[name+period]=batch
    def running(source, keys):
        out=[]
        for item in tables[source+'月度']:
            cur={'date':item['date']}
            for k in keys:
                cur[k]=item[k]+(out[-1][k] if out else 0)
            if source=='碳市场':
                cur.update(price=cur['yuan']/cur['tons'],close=item['close'])
            out.append(cur)
        tables[source+'累计']=out
    running('碳市场',['tons','yuan','volume','amount','listed','block'])
    running('绿证',['issued','available','traded','single','bundled'])
    for name, fields in [
        ('核心政策跟踪库', 'date topic issuer name plants term impact url'),
        ('煤电容量电价', 'area old fixed minimum floor price ratio kind term source url rule'),
        ('新能源机制电价', 'area batch kind price volume years note url low high terms limits'),
        ('碳配额基准', 'year kind power heat correction exemption url'),
    ]:
        keys = fields.split()
        tables[name] = [dict(zip(keys, row)) for row in sheets[name][3:] if row[0]]
    return tables


def load_data():
    meta = load_overview()

    dims = []
    for n, path in dim_files():
        sheets, source = read_workbook(path)
        if source != "openpyxl":
            print(f"[build] ⚠️ {path.name} 走 {source} 回退通道（样式无法解析）")

        info = {}
        for r in _rows(sheets["_维度信息"]):
            if r[0] is not None:
                info[str(r[0])] = r[1]

        if n==5:
            dims.append(dict(n=5,t=info['维度名称'],focus=info['分析重点'].rstrip('。')+'，模拟未来三年盈利、分红与合理估值。',charts=[],rows=[],
                             finance=dict(finance_dashboard(sheets),forecast=finance_outlook())))
            continue
        rows = []
        for r in _rows(sheets["_指标现值"]):
            if r[0] is None:
                continue
            rows.append([r[0], r[1], int(_num(r[2]))])
        if n==1:
            supply=sheets
        if n==3:
            electr=sheets['终端用能电气化率']
            c=read_long(electr)
            bind_annual_comparison(c,electr,False)
            transition=transition_dashboard(sheets,supply)
            transition['outlook']=transition_outlook()
            dims.append(dict(n=3,t=info['维度名称'],focus=info['分析重点'],charts=[c],
                             rows=[[r[0],str(r[1])+r[2],0] for r in sheets['_指标现值'][1:]],
                             transition=transition))
            continue
        if n==2:
            policy=policy_tables(sheets)
            dims.append(dict(n=2,t=info["维度名称"],focus=info["分析重点"],rows=rows,charts=[],policy=policy,impact=load_impact()))
            continue
        if n==4:
            pricing=pricing_dashboard(sheets,supply,policy)
            pricing['forecast']=price_outlook()
            dims.append(dict(n=4,t=info['维度名称'],focus=info['分析重点'],charts=[],pricing=pricing,
                             rows=[[r[0],str(r[1])+r[2],0] for r in sheets['_指标现值'][1:]]))
            continue

        charts = []
        monthly = {}
        independent = []
        for name in sheets:
            if name.startswith("_") or name=="全社会用电量累计":
                continue
            c = read_long(sheets[name])
            if not c:
                continue
            c["name"] = c["name"] or name
            if (n, name) == (1, "最大负荷及增速"):
                bind_annual_comparison(c, sheets[name], n == 1)
            if n == 1 and "利用小时" in name:
                bind_hours(c, sheets, name)
            if n == 1 and name.startswith(("全口径发电装机", "分类型发电装机")):
                bind_capacity(c, sheets, name)
            demand = name.startswith(("全社会用电量", "分产业用电量", "互联网与充换电", "工业用电量"))
            if n == 1 and (demand or (name.startswith("分类型") and "发电量" in name)):
                # 增量按实际披露值之差计算，规上同比采用统计局可比增速。
                for series in c["series"]:
                    fuel = series["name"]
                    if fuel == "同比增速":
                        continue
                    rate_col = "同比增速" if name.startswith(("全社会用电量", "工业用电量")) else fuel + "同比"
                    rates = dict(read_series(sheets, name, rate_col))
                    prior = dict(read_series(sheets, name, fuel + "上年同期"))
                    history = dict(zip(c["labels"], series["pts"]))
                    series["rates"] = [rates.get(t) for t in c["labels"]]
                    series["changes"] = []
                    for t, value in history.items():
                        base = prior.get(t, history.get(str(int(t[:4]) - 1) + t[4:]))
                        series["changes"].append(None if base is None or value is None
                                                 else round(value - base, 3))
            m = re.match(r"^(.+?)（(月度|季度)）$", name)
            if m:
                if m.group(1) in GENERATION_MONTHLY and m.group(2) == "月度":
                    # 以工作表名为准，兼容旧版 A2、B3 误标的「全口径」。
                    anchor, title = GENERATION_MONTHLY[m.group(1)]
                    c["name"] = f"{title}（月度·{c['unit']}）"
                    c["unit"] = ""
                    c["periodLabel"] = "月度"
                    if "全口径" in m.group(1):
                        c["note"] = c["caliber"] + "，同比采用同一来源的上年同期数据。"
                    else:
                        c["caliber"] = "规模以上工业"
                    if m.group(1) == "规上发电量":
                        for series in c["series"]:
                            if series["name"] in ("全口径发电量", "规上发电量"):
                                series["name"] = title
                        for row in sheets[name]:
                            jan = re.fullmatch(r"(\d{4})-01", str(row[0])) if row else None
                            if jan and any("÷2" in str(cell) for cell in row):
                                c["note"] = f"{jan[1]} 年 1、2 月按两月合计均摊，同比均为两月累计增速。"
                                break
                    independent.append((anchor, c))
                    continue
                key = MONTHLY_NAME_ALIAS.get(m.group(1), m.group(1))
                c["periodLabel"] = m.group(2)   # 按钮文案：月度 / 季度
                monthly[key] = c
            else:
                charts.append(c)

        # 年度｜月度 拆成两张独立卡：月度/季度卡紧跟同名年度卡。
        # .monthly 引用仍保留（校验脚本据此比对月度轴、顶栏绑定也依赖它），前端不再渲染切换按钮。
        # 同口径数据沿用年度卡名。
        for c in list(charts):
            key = c["name"]
            if key not in monthly:
                continue
            mo = monthly[key]
            c["monthly"] = mo
            # 单位并入括号，避免出现「XX（月度）（万亿kWh）」双重括号
            unit = str(mo.get("unit", "") or "").strip()
            label = mo.get("periodLabel", "月度")
            mo["name"] = key + "（" + label + ("·" + unit if unit else "") + "）"
            mo["unit"] = ""
            charts.insert(charts.index(c) + 1, mo)

        for anchor, chart in independent:
            pos = next((i + 1 for i, item in enumerate(charts) if item["name"] == anchor), len(charts))
            charts.insert(pos, chart)

        dims.append({
            "n": int(_num(info.get("序号", n))),
            "t": info.get("维度名称", path.stem[3:]),
            "focus": info.get("分析重点", ""),
            "charts": charts,
            "rows": rows,
        })

    return {"meta": meta, "ticker": [], "dims": dims, "balance": build_balance(), "forecast": forecast_data(MODEL)}


def inject(data):
    html = HTML.read_text(encoding="utf-8")
    start,end='/*LINKED_START*/','/*LINKED_END*/'
    html=html[:html.index(start)+len(start)]+'\n'+(SRC/'linked.js').read_text()+'    '+html[html.index(end):]
    i = html.find(MARK_START)
    j = html.find(MARK_END)
    if i < 0 or j < 0 or j < i:
        raise SystemExit("[build] 标记块未找到，检查 output/index.html")
    payload = "window.ELEC_DATA = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";"
    new = html[:i + len(MARK_START)] + "\n" + payload + "\n" + html[j:]
    HTML.write_text(new, encoding="utf-8")
    return len(payload)


def load_geo():
    """06 工作簿提供省级指标、机组、基地和通道。仅底图单独加载。"""
    from regional import dashboard
    w, _ = read_workbook(next(DATA.glob('06_*.xlsx')))
    return dashboard(w)


def inject_geo(geo):
    html = HTML.read_text(encoding="utf-8")
    i = html.find(GEO_MARK_START)
    j = html.find(GEO_MARK_END)
    if i < 0 or j < 0 or j < i:
        raise SystemExit("[build] GEO 标记块未找到，检查 output/index.html")
    payload = "window.ELEC_GEO = " + json.dumps(geo, ensure_ascii=False, separators=(",", ":")) + ";"
    new = html[:i + len(GEO_MARK_START)] + "\n" + payload + "\n" + html[j:]
    HTML.write_text(new, encoding="utf-8")
    return len(payload)


def load_map():
    """读 data/china_geo.json（静态中国底图：省级 SVG 路径 + 南海小图 + 投影参数）。"""
    m = json.loads(CHINA_JSON.read_text(encoding="utf-8"))
    print(f"[build] {CHINA_JSON.name}：{len(m.get('provinces', []))} 个省级要素 · "
          f"南海小图 {len(m.get('inset', {}).get('paths', []))} 条路径 · "
          f"主图 {m['proj']['w']}×{m['proj']['h']}")
    return m


def inject_map(m):
    html = HTML.read_text(encoding="utf-8")
    i = html.find(MAP_MARK_START)
    j = html.find(MAP_MARK_END)
    if i < 0 or j < 0 or j < i:
        raise SystemExit("[build] MAP 标记块未找到，检查 output/index.html")
    payload = "window.ELEC_CHINAMAP = " + json.dumps(m, ensure_ascii=False, separators=(",", ":")) + ";"
    new = html[:i + len(MAP_MARK_START)] + "\n" + payload + "\n" + html[j:]
    HTML.write_text(new, encoding="utf-8")
    return len(payload)


def main():
    data = load_data()
    geo = load_geo()
    from governance import publish
    publish(data)
    n = inject(data)
    ng = inject_geo(geo)
    cmap = load_map()
    nm = inject_map(cmap)
    total = sum(len(d["charts"]) for d in data["dims"])
    multi = sum(1 for d in data["dims"] for c in d["charts"] if len(c.get("series", [])) > 1)
    print(f"[build] 注入 {n} 字节（数据）+ {ng} 字节（地理）+ {nm} 字节（底图）→ {HTML}")
    print(f"[build] ticker={len(data['ticker'])} · dims={len(data['dims'])} · "
          f"图表={total}（多序列 {multi}）")
    for d in data["dims"]:
        print(f"         {d['n']:02d} {d['t']}：{len(d['charts'])} 图 / "
              f"{len(d['rows'])} 指标行")
        for c in d["charts"]:
            if len(c.get("series", [])) > 1:
                print(f"              · {c['name']}[{c['unit']}] "
                      + " + ".join(f"{s['name']}({s['axis']})" for s in c["series"]))


if __name__ == "__main__":
    main()
