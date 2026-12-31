"""Keep published values separate from as-revised model output."""
from copy import deepcopy
import gzip
import hashlib
import json

NAME='risk_history.json.gz'


def read(root):
    path=root/NAME
    current=root/'current.json'
    expected=json.loads(current.read_text()).get('scoreHistory') if current.exists() else None
    if not path.exists():
        if expected:
            raise ValueError('风险冻结档案缺失')
        return {'points':{},'reports':{},'schema':1}
    raw=path.read_bytes()
    if not expected or hashlib.sha256(raw).hexdigest()!=expected:
        raise ValueError('风险冻结档案校验失败')
    return json.loads(gzip.decompress(raw))


def point(data,i):
    return dict(score=data['composite'][i],dims={k:v[i] for k,v in data['dims'].items()},
                geo=data['geoParts'][i])


def remember(book,data,stamp,version):
    end=data['risk']['asOf']
    for i in data['sessions']['brent']:
        day=data['dates'][i]
        if day not in book['points']:
            book['points'][day]=dict(**point(data,i),at=stamp,origin=version,kind='发布' if day==end else '历史基线')
    book['reports'].setdefault(end,data['risk'])


def encode(book):
    return gzip.compress(json.dumps(book,ensure_ascii=False,allow_nan=False,separators=(',',':')).encode(),mtime=0)


def apply(book,data):
    latest=data['risk']
    end=latest['asOf']
    if book['reports'] and end<max(book['reports']):
        raise ValueError('行情截止日早于已发布评分')
    sessions={data['dates'][i] for i in data['sessions']['brent']}
    if book['points'].keys()-sessions:
        raise ValueError('缺少已冻结的 Brent 观测日')
    changed=[]
    for i in data['sessions']['brent']:
        day=data['dates'][i]
        original=book['points'].get(day)
        if not original:
            continue
        fresh=point(data,i)
        if any(original[k]!=v for k,v in fresh.items()):
            dims={k:[original['dims'][k],v] for k,v in fresh['dims'].items() if original['dims'][k]!=v}
            changed.append(dict(date=day,first=original['score'],revised=fresh['score'],dims=dims,
                                kind=original['kind'],at=original['at'],origin=original['origin']))
        data['composite'][i]=original['score']
        for k,v in original['dims'].items():
            data['dims'][k][i]=v
        data['geoParts'][i]=original['geo']
    original=book['reports'].get(end,latest)
    inputs=[]
    for key,dim in latest['dims'].items():
        old={x['id']:x for x in original['dims'][key]['items']}
        for t in dim['items']:
            prev=old.get(t['id'],{})
            if any(prev.get(k)!=t.get(k) for k in ('period','value','status','score','effectiveWeight')):
                inputs.append(dict(id=t['id'],firstPeriod=prev.get('period'),period=t['period'],
                                   first=prev.get('score'),revised=t['score']))
    data['riskRevisions']=dict(asOf=end,first=original['score'],revised=latest['score'],
                                changes=changed,inputs=inputs)
    data['risk']=deepcopy(original)
    data['kpis']['composite']=original['score']
