const group=['mobile','telecom','unicom'].map(id=>carriers[id]).filter(Boolean);
const rolling=rollingHK(group),periods=rolling.periods;
const money=v=>v==null?'—':v.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const ratio=(n,d)=>n==null||!d?null:n/d*100;
const yoy=m=>m?.growth??(m?.prior?ratio(m.now-m.prior,m.prior):null);
const fields={revenue:'收入',profit:'归属上市公司股东利润',cash:'经营现金流净额'};
const rootPath=path=>'../../'+path;
const cloudTopic=catalog.topics.find(t=>t.id==='carriers')?.branches?.find(b=>b.id==='cloud');
if(cloudTopic) $('#cloud').href=rootPath(cloudTopic.path);
function bar(v,limit=40){
  if(v==null)return '—';
  const cell=el('div',null,'bar');
  const rail=el('span'),color=el('i');
  const width=Math.min(50,Math.abs(v)/limit*50);
  color.style.width=width+'%';
  color.style.left=(v<0?50-width:50)+'%';
  if(v<0)color.className='minus';
  rail.append(color);
  cell.append(rail,el('strong',(v>0?'+':'')+v.toFixed(2)+'%'));
  return cell;
}
const pct=v=>v==null?'—':money(v)+'%';
const signed=v=>v==null?'—':(v>0?'+':'')+money(v);
const diff=(a,b)=>a==null||b==null?null:a-b;
const total=xs=>xs.every(Number.isFinite)?xs.reduce((a,b)=>a+b,0):null;

let single=true;
function previous(p){
  const suffix={H1:'Q1',Q3:'H1',FY:'Q3'}[p.slice(4)];
  return suffix?p.slice(0,4)+suffix:null;
}
function compare(i){
  const p=periods[i],base=single?previous(p):null;
  const labels=single?{Q1:'一季度',H1:'二季度',Q3:'三季度',FY:'四季度'}:
                      {Q1:'一季度',H1:'上半年',Q3:'前三季度',FY:'全年'};
  const label=v=>v.slice(0,4)+' '+labels[v.slice(4)];
  tabs($('#periods'),periods.map(label),i,compare);
  tabs($('#mode'),['累计','单季'],Number(single),n=>{single=!!n;compare(i)});
  $('#range').textContent=label(p)+' · 同比上年同期 · 人民币亿元';
  const records=group.map(c=>quarterMetrics(c,p,base));
  const heads=group.map(c=>link(c.name+' ↗',rootPath(archive(c.key))));
  const rows=[['指标',...heads]];
  const history=['Q1','H1','Q3','FY'].map(s=>p.slice(0,4)+s).filter(v=>periodNumber(v)<=periodNumber(p));
  quarterView(records,label(p)+(single?'单季':'累计'),history);
  const revenues=records.map(r=>r.revenue);
  const sum=total(revenues.map(m=>m?.now));
  for(const [field,title] of Object.entries(fields)){
    const vals=records.map(r=>r[field]);
    rows.push([title,...vals.map(m=>money(m?.now))]);
    const growth=vals.map(yoy);
    rows.push(['同比',...growth.map(v=>bar(v,Math.max(5,...growth.map(Math.abs))))]);
    if(field==='revenue'){
      rows.push(['三家收入占比',...vals.map(m=>pct(ratio(m?.now,sum)))]);
      continue;
    }
    const margin=vals.map((m,j)=>ratio(m?.now,revenues[j]?.now));
    const change=margin.map((v,j)=>diff(v,ratio(vals[j]?.prior,revenues[j]?.prior)));
    const name=field==='profit'?'归属利润率':'经营现金流率';
    rows.push([name,...margin.map(pct)],['同比变化（百分点）',...change.map(signed)]);
  }
  // 利润变化 = 收入变化 × 上年利润率 + 本期收入 × 利润率变化
  const effect=records.map(({revenue:r,profit:m})=>m&&r?.prior?(r.now-r.prior)*m.prior/r.prior:null);
  const delta=records.map(({profit:m})=>diff(m?.now,m?.prior));
  rows.push(['归属利润同比增减额',...delta.map(signed)],['其中 · 收入变化影响',...effect.map(signed)],
    ['其中 · 利润率变化影响',...delta.map((v,j)=>signed(diff(v,effect[j])))]);
  $('#scope').textContent=(base?'本期与上年单季均由同准则累计数相减。':single?'一季度单季与累计相同。':'年初至报告期末累计。')+(base&&!periods.includes(base)?'缺少共同前期，建议切换累计。':'仅使用港股合并口径，缺项不补零。');
  $('#comparison').replaceChildren(table(rows));
  $('#trendYear').textContent=p.slice(0,4)+' 年 · 截至所选期';
  const trend=[['单季同比',...history.map(v=>({Q1:'一季度',H1:'二季度',Q3:'三季度',FY:'四季度'})[v.slice(4)])]];
  for(const [key,name] of Object.entries({revenue:'收入',profit:'归属利润',cash:'经营现金流'})){
    const rates=group.map(c=>history.map(v=>yoy(quarterMetrics(c,v,previous(v))[key])));
    const limit=Math.max(5,...rates.flat().map(Math.abs));
    group.forEach((c,j)=>trend.push([c.name+' · '+name,...rates[j].map(v=>bar(v,limit))]));
  }
  $('#trend').replaceChildren(table(trend));
  const sources=$('#sources');
  sources.replaceChildren();
  let differences=0;
  for(const c of group)for(const p of base?[periods[i],base]:[periods[i]]){
    if(!c.records[p]){sources.append(el('p',c.name+' 缺少 '+p));continue}
    const record=c.records[p],cloud=c.cloud?.[p];
    if(record.excluded){sources.append(el('p',c.name+' '+p+' · '+record.excluded+'，已排除'));continue}
    const block=el('div',null,'source');
    block.append(link(c.name+' · '+p+' 原报告 ↗',rootPath(record.path)));
    if(record.ifrs)block.append(link('港交所 IFRS 公告 ↗',record.ifrs));
    else if(profiles[c.key].find(r=>r.path===record.path)?.pdf)block.append(link('本地 PDF ↗',rootPath(profiles[c.key].find(r=>r.path===record.path).pdf)));
    const audit=[['原表字段','来源位置','本期','上年同期','云专题底稿','本期减底稿']];
    for(const field of Object.keys(fields)){
      const m=record.metrics[field],base=cloud?.[field]!=null?cloud[field]/100:null;
      const delta=m&&base!=null?m.now-base:null;
      if(delta!=null&&Math.abs(delta)>=.005)differences++;
      audit.push([m?.label||fields[field],m?.source||'无可比值',money(m?.now),money(m?.prior),money(base),money(delta)]);
    }
    block.append(table(audit));
    if(cloud)block.append(el('p','云专题底稿 · '+cloud.source+'。'+(cloud.note||''),'note'));
    sources.append(block);
  }
  const summary=$('#ledger summary');
  summary.textContent='来源与口径核对 · '+(differences?differences+' 处金额差异，展开查看':'查看原表、同期值及底稿');
  summary.className=differences?'alert':'';
  sources.prepend(el('p','以下列示各期累计数，主表沿用各公司财报分析，云专题底稿为另一个来源，人民币百万元除以 100。差异可能来自准则、分类或取整，未合并或覆盖。表号按报告 HTML 的表格顺序。','note'));
}
if(periods.length){
  const base=previous(periods.at(-1));
  single=!base||periods.includes(base);
  compare(periods.length-1);
}
else $('#scope').textContent='尚无共同报告期';
