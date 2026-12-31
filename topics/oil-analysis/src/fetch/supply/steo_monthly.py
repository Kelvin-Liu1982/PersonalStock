"""EIA STEO monthly supply. Fetch one edition, validate it before replacing either panel."""
from collections import Counter
from datetime import date
import hashlib
import json
import math
from pathlib import Path
import urllib.parse

from src import config
from src.common.http import fetch_json_curl
from src.common.progress import emit
from src.paths import DATA_PROCESSED

CACHE = Path(DATA_PROCESSED) / 'steo_monthly.json'
WINDOW_START = "2022-01"
SPARE = "COPS_OPEC"  # Table 3d total, including Middle East and Other
PAGE_SIZE = 5000
SERIES = {"world": "COPR_WORLD", "opec": "COPR_OPEC", "nonOpec": "COPR_NONOPEC"}

# OPEC 11 国分项（脚注 c：阿尔及利亚/刚果/赤道几内亚/加蓬/伊朗/伊拉克/科威特/利比亚/
# 尼日利亚/沙特/委内瑞拉，**不含阿联酋**，≠ MOMR 表 5-7 的 12 国口径）。
# ⚠️ 中文名既是 json 的键、也是前端图例文本（「刚果」2026-10-11 按用户要求简写），
#    改这里必须同步 dashboard.js 的 major 与校验脚本的 EXPECT 键。
OPEC_MEMBERS = [
    ("COPR_SA", "沙特"), ("COPR_IZ", "伊拉克"), ("COPR_IR", "伊朗"), ("COPR_KU", "科威特"),
    ("COPR_VE", "委内瑞拉"), ("COPR_NI", "尼日利亚"), ("COPR_LY", "利比亚"),
    ("COPR_AG", "阿尔及利亚"), ("COPR_CF", "刚果"), ("COPR_EK", "赤道几内亚"),
    ("COPR_GB", "加蓬"),
]

# OPEC+ 里的**非 OPEC** 参与国（DoC，10 国，脚注 b 的 other participants）
DOC_MEMBERS = [
    ("COPR_RS", "俄罗斯"), ("COPR_KZ", "哈萨克斯坦"), ("COPR_MX", "墨西哥"), ("COPR_MU", "阿曼"),
    ("COPR_AJ", "阿塞拜疆"), ("COPR_MY", "马来西亚"), ("COPR_OD", "南苏丹"),
    ("COPR_BX", "文莱"), ("COPR_BA", "巴林"), ("COPR_SU", "苏丹"),
]
DOC_TOTAL = "COPR_OPECPLUS_OTHER"


def _next_month(ym):
    y, m = int(ym[:4]), int(ym[5:7])
    m += 1
    if m > 12:
        y, m = y + 1, 1
    return "%04d-%02d" % (y, m)


def _month_range(start, end):
    """闭区间 [start, end] 的 YYYY-MM 列表。"""
    out, cur = [], start
    while cur <= end:
        out.append(cur)
        cur = _next_month(cur)
        if len(out) > 1200:      # 安全阀，防死循环
            break
    return out


TOTALS = {SERIES['world']: 'steoWorldMonthly', SERIES['opec']: 'steoOpecMonthly',
          SERIES['nonOpec']: 'steoNonOpecMonthly', DOC_TOTAL: 'steoDoCTotal'}
GROUPS = [('steoOpecMembers', OPEC_MEMBERS, 'steoOpecMonthly'),
          ('steoDocMembers', DOC_MEMBERS, 'steoDoCTotal')]
MEMBERS = OPEC_MEMBERS + DOC_MEMBERS
IDS = [*TOTALS, *(sid for sid, _ in MEMBERS), SPARE]


class Pending(ValueError):
    """An older release or incomplete publication, retry later."""


def require(ok, message):
    if not ok:
        raise ValueError(message)


def month(value):
    require(isinstance(value, str) and date.fromisoformat(value+'-01').isoformat()[:7] == value,
            '月份格式异常')
    return value


def fetch():
    start = min(WINDOW_START, config.SPARE_FROM)
    params = [('frequency','monthly'), ('data[0]','value'), ('start',start),
              ('sort[0][column]','period'), ('sort[0][direction]','asc'),
              ('sort[1][column]','seriesId'), ('sort[1][direction]','asc'),
              ('length', PAGE_SIZE), *[('facets[seriesId][]', sid) for sid in IDS]]
    raw = {sid:{} for sid in IDS}
    offset = 0
    while True:
        url = 'https://api.eia.gov/v2/steo/data/?' + urllib.parse.urlencode(
            params + [('offset',offset), ('api_key',config.EIA_KEY)])
        payload = fetch_json_curl(url, timeout=30, tries=2, label=f'EIA STEO 月报 · 第 {offset+1} 行起')
        response = payload.get('response') or {}
        rows = response.get('data')
        require(isinstance(rows,list) and rows, '响应为空或分页中断')
        count = int(response['total'])
        edition = response.get('vintage') or response.get('releaseDate')
        if not offset:
            total, release = count, edition
        require((count,edition)==(total,release) and offset+len(rows)<=total, '分页期间版本或行数变化')
        for row in rows:
            sid, m = row['seriesId'], month(row['period'])
            require(sid in raw and m>=start and m not in raw[sid], '意外序列或重复月份')
            unit = row.get('unit') or row.get('units')
            require(not unit or unit.strip().lower() in
                    ('million barrels per day','millions of barrels per day','million barrels/day',
                     'mb/d','million barrels per day (mb/d)'),
                    'STEO 单位需核对')
            v = row['value']
            try:
                raw[sid][m] = None if v is None else float(v)
            except (ValueError,TypeError):
                raise ValueError(f'{sid} {m} 非数值') from None
        offset += len(rows)
        if offset == total:
            return raw, release


def unpack(data):
    """Reconstruct source rows from the published panels, never from legacy partial caches."""
    months = data['steoMonths']
    def pairs(axis, values):
        return {m:v for m,v in zip(axis,values,strict=True) if v is not None}
    raw = {sid:pairs(months,data[key]) for sid,key in TOTALS.items()}
    for key, group, _ in GROUPS:
        for sid, name in group:
            raw[sid] = pairs(months,data[key][name])
    raw[SPARE] = pairs(data['opecSpareMonths'],data['opecSpare'])
    return raw


def assemble(raw):
    require(set(raw)==set(IDS), '序列清单不完整')
    latest = {}
    for sid, rows in raw.items():
        valid = [month(m) for m,v in rows.items() if v is not None]
        require(valid, sid+' 无有效数据')
        require(all(math.isfinite(rows[m]) and rows[m]>=0 for m in valid),sid+' 数值异常')
        latest[sid] = max(valid)
    end = latest[SERIES['world']]
    require(all(latest[sid]==end for sid in [*TOTALS,SPARE]), '产量与剩余产能预测覆盖不一致')
    hist, votes = Counter(latest[sid] for sid,_ in MEMBERS).most_common(1)[0]
    require(votes>=len(MEMBERS)-1 and hist<=end, '分国历史边界冲突')
    issue = _next_month(hist)
    months = _month_range(WINDOW_START,end)
    spare = _month_range(config.SPARE_FROM,end)
    require(hist in months and hist in spare and months[-1]==spare[-1]==end, '覆盖范围异常')
    cut = months.index(hist)+1
    def values(sid, axis):
        result = [raw[sid].get(m) for m in axis]
        require(None not in result, sid+' 月份缺失')
        return result
    panel = dict(steoMonths=months,steoLastHistorical=hist,
                 steoForecastStart=issue if hist<end else None,
                 steoForecastIndex=cut if hist<end else None,
                 opecSpareMonths=spare,opecSpare=values(SPARE,spare))
    for sid,key in TOTALS.items():
        panel[key] = values(sid,months)
    for key, group, total in GROUPS:
        panel[key] = {name:values(sid,months[:cut])+[None]*(len(months)-cut) for sid,name in group}
        for i,m in enumerate(months[:cut]):
            require(abs(sum(v[i] for v in panel[key].values())-panel[total][i])<=0.05,
                    f'{m} {total} 与成员国合计偏差超过 0.05')
    for i,m in enumerate(months):
        require(abs(panel['steoWorldMonthly'][i]-panel['steoOpecMonthly'][i]-
                    panel['steoNonOpecMonthly'][i])<=0.05, m+' 全球产量恒等校验失败')
    return panel


def snapshot(panel, release=None):
    digest = hashlib.sha256(json.dumps(panel,sort_keys=True,allow_nan=False).encode()).hexdigest()
    return dict(issue=_next_month(panel['steoLastHistorical']),release=release,
                basis='分国历史截止次月推定' if not release else 'EIA 发布月份与分国分界核对',
                fingerprint=digest,spareSeries=SPARE,series=len(IDS),data=panel)


def refresh(data, target, log):
    """Never patch individual columns with stale observations."""
    try:
        result = fetch()
        require(result, '未收到数据')
        raw, release = result
        panel = assemble(raw)
        entry = snapshot(panel,release)
        issue = entry['issue']
        if release and month(release[:7])!=issue:
            raise Pending('接口版本与推定报告期不一致')
        if issue!=target or issue<(data.get('steoForecastStart') or '') or (
                panel['steoLastHistorical']<(data.get('steoLastHistorical') or '')):
            raise Pending(f'目标 {target}，推定报告期 {issue}')
        if not panel['steoForecastStart'] or panel['steoMonths'][-1]<data.get('steoMonths',[''])[-1]:
            raise Pending('预测段尚未齐备')
        for axis in ('steoMonths','opecSpareMonths'):
            require(not data.get(axis) or panel[axis][0]<=data[axis][0], '历史覆盖回退')
    except Pending as exc:
        emit('EIA STEO',str(exc),'WARN')
        log['steo']='pending'
        return '待发布'
    except (ValueError, TypeError, AttributeError, KeyError, OverflowError, OSError) as exc:
        emit('EIA STEO',str(exc) if type(exc) is ValueError else type(exc).__name__,'ERROR')
        log['steo']='failed'
        return '失败'
    same = all(data.get(k)==v for k,v in panel.items())
    revision = not same and data.get('steoForecastStart')==issue
    if not same:
        hist = panel['steoLastHistorical']
        data.update(panel,steoWorldMeta=f'EIA STEO COPR_* 原油产量，百万桶/日，历史至 {hist}，{issue} 起为预测。',
                    steoOpecMembersMeta=f'OPEC 11 国（不含阿联酋），历史至 {hist}。',
                    steoDoCMeta=f'DoC 10 国，历史至 {hist}，合计含预测。')
    log['steo']='revised' if revision else 'received'
    log['steoEdition']={k:v for k,v in entry.items() if k!='data'}
    emit('EIA STEO',f'{issue} · 产量 25 项及剩余产能 1 项校验通过 · {entry["fingerprint"][:12]}')
    return '已修订' if revision else None
