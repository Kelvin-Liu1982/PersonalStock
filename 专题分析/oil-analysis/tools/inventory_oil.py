"""只读本地快照和域文件，生成独立的全项目数据目录。无需联网或安装依赖。"""
import json
from pathlib import Path
from html import escape
from collections import Counter

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output"
dataset = ROOT / "data/dataset"
files = {p.name: json.loads(p.read_text(encoding="utf8")) for p in sorted(dataset.glob("*.json"))}
disk = {k:v for domain in files.values() for k,v in domain.items()}
source = (OUT/"crude_oil_dashboard.html").read_text(encoding="utf8")
page, _ = json.JSONDecoder().raw_decode(source.split("const SNAPSHOT = ",1)[1])
end = page["kpis"]["latest_date"]
import sys
sys.path.insert(0,str(ROOT))
from src.pipeline.catalog import catalog
from src.pipeline import schedule as scheduler
rows = catalog(page)

def table(title,headers,body):
    def line(tag,values):
        return '<tr>'+''.join(f'<{tag}>{escape(str(v))}</{tag}>' for v in values)+'</tr>'
    return '<section hidden><p>'+escape(title)+'</p><table><thead>'+line('th',headers)+'</thead><tbody>'+''.join(line('td',r) for r in body)+'</tbody></table></section>'

def build():
    assert len(disk)==sum(len(d) for d in files.values())
    assert set(disk)<=set(page)
    counts=Counter(row[0] for row in rows)
    daily=sum(r[0]=='周度' and r[2]=='日度' for r in rows)
    weekly=counts['周度']-daily
    schedule=f"""<aside><strong>每周一次 · 跟随 EIA 周度石油报告（WPSR）</strong>
    <span>周批次已接入构建 · 计划时间仅供检查</span>
    <div>周报实际发布后，集中补齐 {daily} 组日度序列自上次成功更新以来的全部观测，同时核对 {weekly} 组周度数据。遇延迟随发布顺延，完成核验后生成本周分析。</div>
    <div>按实际收录的周报期次识别批次，发布日期单独记录。库存按周报所属周展示，行情保留各自观测日，已有日频计算窗口不变。未发布或缺失项标注原期次，补齐后再更新相关判断。</div></aside>"""
    sections=[table('数据频率按来源的观测或报告期次列示。起止为非空观测期或报告期，年度情景按目标年列示。每行可代表一组序列、一个目标年或一版情景。代码路径相对 src/。',['更新计划','数据组','数据频率','本地覆盖','单位','来源与维护入口','主要用途','定位键','口径与限制'],rows).replace('<section hidden>','<section hidden>'+schedule,1)]
    fields=[]
    for f,domain in {**files,'仅页面':{k:v for k,v in page.items() if k not in disk}}.items():
        for k,v in domain.items():
            shape='对象' if isinstance(v,dict) else '数组' if isinstance(v,list) else '标量'
            info='、'.join(v) if isinstance(v,dict) and len(v)<30 else ''
            fields.append((f,k,shape,len(v) if isinstance(v,(dict,list)) else '—',sum(t is not None for t in v) if isinstance(v,list) else '—', '渲染新增' if k not in disk else '一致' if v==page[k] else '构建时变化',info))
    sections.append(table('比较 data/dataset 与 HTML 内嵌 SNAPSHOT。数组非空数含前向填充值，不能当作原生观测数。结构变化也会触发差异。',['文件','顶层键','结构','长度','非空数','页面比对','对象子键（小型对象）'],fields))
    dims={'supply':'供给','demand':'需求','geo':'地缘','macro':'宏观','other':'突发'}
    names='美国商业原油库存 OECD原油库存 全球产量 剩余产能 石油钻井 汽油表观需求 汽油库存 中国加工 中国进口 炼厂开工 PMI 全球增长修订 OVX 现货价差 期限结构 OVX变化 广义美元 十年期利率 政策利率 利差 实现波动率 跳变次数 最大绝对涨跌 短期波动加速度'.split()
    ids='commercial oecd world spare rigOil gasUse gasStock processing imports util pmi weoRevision ovx basis term premiumChange usd yield10 policy curve rv jumps tail acceleration'.split()
    label=dict(zip(ids,names,strict=True))
    items=[]
    for k,group in page['risk']['dims'].items():
        for t in group['items']:
            items.append((dims[k],label[t['id']],t['id'],t.get('period') or '—',t.get('published') or '未记录',t.get('available') or '—','估算' if t.get('estimated') else '已记录' if t.get('published') else '未知',{'ok':'有效','lagged':'滞后'}.get(t['status'],t['status']),round(t['effectiveWeight'],3)))
    assert len(items)==len(set(t[2] for t in items))==24
    sections.append(table('取自页面的 risk.dims。可用日为引擎采用的日期，估算值不代表已核实的实际发布日期。',['维度','指标','ID','采用期','发布日期','可用日','依据','状态','有效权重 %'],items))
    diffs=[k for k in disk if disk[k]!=page[k]]
    notes=[
        ('交易日历',f"页面 Brent 原生 {len(page['geoObservations']['brent'])} 日，sessions.brent 为 {len(page['sessions']['brent'])} 日，近似标志 {page['meta'].get('calendarApprox')}。",'统一读取 geoObservations.brent，核对原生日期及前值后重算收益。'),
        ('派生数据',f"磁盘与页面的差异键 {', '.join(diffs) or '无'}。RV20 分别为 {disk['kpis']['vol20']:.2f}% 和 {page['kpis']['vol20']:.2f}%。",'优先按原生行情复算，校验通过后再让图表与文字共同引用。'),
        ('原始文件','当前预期目录缺失或为空：'+'、'.join(k for k in ['opec_momr','opec_woo','iea_oil','eia_aeo','eia_steo'] if not any((ROOT/'data/raw'/k).glob('*'))),'现存 JSON 可读；补齐来源、报告期和原件索引后再做可复现全量解析。'),
        ('周报','EIA 最新周 '+page['eiaDates'][-1]+'，风险评分商业库存期 '+next(t[3] for t in items if t[2]=='commercial')+'。','按历史时点和最新发布两种视图输出，禁止跨期归因。'),
        ('时点','风险子项估算可用日 '+str(page['risk']['quality']['estimatedAvailability'])+' 项。期限结构来源标注 '+page['brentTermMeta']['last']+'，记录末日 '+max(page['brentTermMeta']['records'])+'。','区分来源日期、有效样本、报告发布、采集与截止时间。'),
        ('构建范围','build 抓线上并读既有 processed，html 离线重算并同步数据、看板、分析和目录；extract 不保证回写全部年度预测。','IEA Oil、EIA AEO 需核对 --write；OPEC WOO 和机构需求修订逐期维护。')]
    sections.append(table('按本次构建快照检查。以下列出本次构建结果及需核对的来源。',['检查项','本地证据','文字生成前的处理'],notes))
    ops=scheduler.read(OUT/'oil_update.json',{})
    monitoring=list(scheduler.inventory(rows,ops))
    sections.append(table('最近检查及成功时间按采集任务列示，原生观测覆盖按数据组列示。计划下次检查 '+ops.get('next','—')+'。手工报告不以接口成功代替新报告收录。',['数据组','模式','任务','观测覆盖','最近检查','最近成功','状态','连续异常','下次动作'],monitoring))
    buttons=''.join(f'<button>{t} · {n}</button>' for t,n in zip(['数据目录','字段核对','评分输入','需处理','更新监控'],map(len,[rows,fields,items,notes,monitoring])))
    stats='更新计划　'+'　·　'.join(f'{k} {v}' for k,v in counts.items())
    header=f'<small>OIL ANALYSIS　 /　 数据审计</small><h1>原油数据全景</h1><p>行情截至 {end}　·　快照生成 {page["meta"]["built"]}　·　{len(files)} 个域文件　·　{len(disk)} 个磁盘顶层字段</p><div>{stats}</div>'
    options='<option value="">全部更新计划</option>'+''.join(f'<option value="{k}">{k} · {v}</option>' for k,v in counts.items())
    options+=f'<option value="日度">周更 · 日度数据 {daily}</option><option value="原周">周更 · 周度数据 {weekly}</option>'
    selector='<select aria-label="筛选更新计划">'+options+'</select>'
    html="""<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>原油数据全景</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f2f6fa;color:#203c54;font:14px/1.6 system-ui;min-width:1140px}
header{background:#12304b;color:white;padding:24px 4%}h1{margin:4px 0;font-size:28px}small,header div{color:#8fdfd3;font-weight:600}p{margin:6px 0 12px}
nav{display:flex;gap:10px;position:sticky;top:0;height:72px;padding:16px 4%;align-items:center;background:#f2f6fa}
button,input,select{border:1px solid #d5e1eb;background:white;padding:9px 15px;border-radius:7px;color:inherit;font-weight:600}
button{cursor:pointer}button.on{color:white;background:#087d77}select{margin-left:auto}input{width:220px}
aside{border-left:4px solid #087d77;border-radius:6px;background:#fff;padding:12px 16px;margin:0 0 14px}
aside strong{font-size:16px;color:#12304b}aside span{float:right;color:#526c82;font-size:13px}
aside div{margin-top:4px}section:first-of-type td:nth-child(3){color:#46647d;white-space:nowrap}
section{margin:0 4% 40px}table{border-collapse:separate;border-spacing:0;width:100%;font-size:13px;background:white}
td,th{padding:11px 12px;border-bottom:1px solid #e1eaf2;text-align:left;overflow-wrap:anywhere}
th{position:sticky;top:72px;background:#dce9f3;white-space:nowrap}td:first-child{color:#06766f;font-weight:650;white-space:nowrap}
td:nth-child(2){font-weight:600;min-width:125px}td{max-width:380px}tr:hover{background:#ecf8f7}section:first-of-type td:nth-child(4){min-width:124px}
</style><header>"""+header+'</header><nav>'+buttons+selector+"""<input placeholder="搜索当前页的指标、来源、字段" type="search" aria-label="搜索"><b></b></nav>"""+''.join(sections)+"""
<script>
const all=q=>Array.from(document.querySelectorAll(q)),tabs=all('button'),parts=all('section'),input=document.querySelector('input');
function show(i){
 tabs.forEach((b,j)=>b.classList.toggle('on',i===j));parts.forEach((s,j)=>s.hidden=i!==j);
 const filter=document.querySelector('select');
 filter.hidden=i!==0;filter.value='';input.value='';
 filter.onchange=input.oninput=()=>{let n=0;for(let row of parts[i].querySelectorAll('tbody tr')){
 const choice=filter.value;
 const match=!choice||(choice==='日度'?row.cells[2].textContent==='日度':
 choice==='原周'?row.cells[2].textContent==='周度':row.cells[0].textContent===choice);
 row.hidden=!match||!row.textContent.toLowerCase().includes(input.value.trim().toLowerCase());if(!row.hidden)n++}
 document.querySelector('nav b').textContent=n+' 条'};input.oninput();window.scrollTo(0,0)}
tabs.forEach((b,i)=>b.onclick=()=>show(i));show(0);
</script></html>"""
    (OUT/'oil_data_inventory.html').write_text(html,encoding='utf8')
    print(f"目录 {len(rows)} 组，字段 {len(fields)} 个，评分子项 {len(items)} 个，磁盘与页面差异 {len(diffs)} 项")
    if diffs:
        raise ValueError("磁盘与页面不一致 " + ", ".join(diffs))

if __name__=='__main__':
    build()
