// 同一计算函数用于用户情景和各历史季度的未修改基准。
function earningsCase(record,p){
 const a=record.anchor;
 const vol=a.vol*(1+p.volume/100);
 const foreign=a.foreign*(1+p.foreign/100);
 const domestic=a.domestic*(1+p.domestic/100);
 const business=foreign*(1-a.domesticShare)+domestic/p.fx*a.domesticShare+a.other;
 const unit=business-p.spread;
 const ebit=vol*unit/10000;
 const pretax=ebit*p.fx+p.residual;
 const parent=pretax*(1-p.tax/100)*(1-p.minority/100);
 return {foreign,domestic,vol,business,unit,ebit,pretax,parent,annual:record.booked+parent*record.remaining};
}
;(()=>{
 const {changes,forecasts,day}=__QUARTERLY__.model;
 const root='#forecastBody',heading=$('#forecast h2 small');
 const opts=['保守','基准','乐观'], edits=new Map();
 const fields=[
   ['foreign','外贸单箱收入环比 %',-99,300],['domestic','内贸单箱收入环比 %',-99,300],
   ['volume','货量环比 %',-99,200],['spread','单箱成本及其他损益 · 美元',0,10000],
   ['fx','汇率 · 元 / 美元',1,20,4],['residual','其他税前损益 · 亿元',-1000,1000],
   ['tax','有效税率 %',0,100],['minority','少数股东损益占比 %',0,100]
 ];
 const outputs=[['foreign','外贸单箱收入 · 美元'],['domestic','内贸单箱收入 · 元'],['vol','货量 · 万 TEU'],['business','航运单箱收入 · 美元'],['unit','单箱 EBIT · 美元'],['ebit','航运 EBIT · 亿美元'],['pretax','集团利润总额 · 亿元'],['parent','季度归母净利润 · 亿元'],['annual','全年归母净利润 · 亿元']];
 const rounded=(x,n=2)=>Number(x.toFixed(n));
 const avg=a=>a.reduce((s,v)=>s+v,0)/a.length;
 const rev=a=>a.slice().reverse();
 const signed=x=>Number.isFinite(x)?(x>0?'+':'')+fmt(x):'—';
 const percent=x=>Number.isFinite(x)?fmt(x)+'%':'—';
 const textLink=(url,name)=>`<a href="${url}" target="_blank" rel="noopener noreferrer">${name} ↗</a>`;
 const note=s=>`<div class="note">${s}</div>`;
 const plot=(group,name,u,data,defs,foot)=>line('#modelPlots',group,name,u,data,defs,foot);
 const fold=title=>`<details class="fold"><summary>${title}</summary><article class="table" id="modelTable"></article></details>`;
 function stats(items){
   return '<div class="cards">'+items.map(([name,v,unit,detail],j)=>`<article style="--c:${colors[j]}"><div class="label">${name}</div><div class="value">${typeof v==='string'?v:fmt(v)}<small>${unit}</small></div><small>${detail}</small></article>`).join('')+'</div>';
 }
 const precision=p=>Object.fromEntries(fields.map(([k,,,,n])=>[k,rounded(p[k],n)]));
 function cases(r){
   heading.textContent=r.base+' → '+r.d+' · '+(r.actual!=null?'历史模拟':'情景测算');
   if(r.reason){
     summary('#forecast',r.cutoff+' · '+r.reason+'，本期不生成测算值。','至少需要 8 个有效环比样本、上季已披露的财报、连续四季利润及阶段汇率。');
     $(root).innerHTML=note('可以在顶部选择其他分析季度，或查看历史回测。');return;
   }
   const a=r.anchor;
   const defaults=[-1,0,1].map(sign=>{
     const p={...r.inputs,foreign:r.inputs.foreign+5*sign,domestic:2*sign,volume:3*sign,spread:a.spread-20*sign};
     return precision(p);
   });
   const values=edits.get(r.d)||defaults.map(x=>({...x}));
   summary('#forecast',`${r.d} 前 ${r.weeks} 期 CCFI 均值较上季 ${delta(r.signal)}，历史系数 ${fmt(r.beta,3)}，默认外贸单箱收入环比 ${delta(r.inputs.foreign)}。`,
    `以 ${textLink(a.url,r.base+' 财报')}（${r.release}）为基期，模拟截点 ${r.cutoff}。CCFI 截至 ${r.lastWeek}，相对上季全季均值计算。用此前 ${r.n} 组完整季度环比做无截距回归。默认内贸占箱量 ${percent(a.domesticShare*100)}，航线外收入 ${fmt(a.other)} 美元 / TEU，均沿用上季。汇率为目标季截至 ${r.fxMonth} 的已发布月均汇率的平均值，每月按次月 15 日起可用。`);
   const head=label=>`<thead><tr><th>${label}</th>${opts.map(x=>'<th>'+x+'</th>').join('')}</tr></thead>`;
   const editor=items=>`<table>${head('可编辑')}<tbody>${items.map(([k,label,min,max])=>`<tr><td>${label}</td>${values.map((p,j)=>`<td><input type="number" required step="any" min="${min}" max="${max}" data-key="${k}" data-col="${j}" value="${p[k]}" title="范围 ${min} 至 ${max}" aria-label="${opts[j]} · ${label}"></td>`).join('')}</tr>`).join('')}</tbody></table>`;
   const {scored,mae}=scores();
   $(root).innerHTML=`<div id="caseCards"></div><div class="cases">
    <article><div class="head"><h3>情景假设</h3><button class="more" id="resetCases">恢复默认</button></div>
    ${editor(fields.slice(0,5))}
    <details class="fold"><summary>高级假设</summary>${editor(fields.slice(5))}</details>
    <div class="note" id="editInfo" aria-live="polite"></div></article>
    <article><div class="head"><h3>${r.d} 测算结果</h3><small>单箱按 TEU · 金额按原币</small></div>
    <table>${head('指标')}<tbody id="earnResults"></tbody></table>
    <div class="fxbar" id="sensitivity"></div></article></div>
    <div class="note">情景区间由输入假设决定，不代表统计置信区间或公司指引。全年按已披露累计加上剩余季度等额外推。</div>
    <details class="fold"><summary>计算方法、全年假设与敏感性</summary>
    <div class="note">外贸和内贸单箱收入按上季货量占比加权，内贸先按汇率换为美元，加航线外收入后扣单箱收入与 EBIT 差额。差额包含营业成本和其他影响 EBIT 的损益。单箱 EBIT × 万 TEU ÷ 10,000 得到航运 EBIT（亿美元）。<br>
    集团利润总额 = 航运 EBIT × 汇率 + 其他税前损益。后者取前四季集团利润总额与折算后航运 EBIT 之差的中位数，合并反映码头、投资、财务、抵销及折算差异。归母 = 利润总额 × (1 − 有效税率) × (1 − 少数股东损益占比)，默认比例按前四季合计数计算。亏损时仍按比例计算，仅作压力测试。<br>
    全年按已披露归母 ${fmt(r.booked)} 亿元 + 本季情景值 × ${r.remaining} 季计算。${r.remaining>1?'后续未披露季度假设与本季相同，未单独预测季节性。':'本季为第四季度。'}默认保守 / 乐观相对基准调整外贸 ±5、内贸 ±2、货量 ±3 个百分点，单箱差额反向调整 20 美元。情景跨度为人工假设，不是置信区间。<br>
    ${textLink('https://fred.stlouisfed.org/series/EXCHUS','美元兑人民币月均汇率')}　${textLink('sse-weekly.html','上海航交所周报')}　输入按显示精度计算，修改仅保留在本页本次打开期间。</div></details>`;
   const inputs=[...document.querySelectorAll('#forecast input')];
   function update(){
     const valid=[true,true,true];
     for(const el of inputs){
       const {key,col}=el.dataset;
       if(!el.validity.valid)valid[col]=false;
       else values[col][key]=el.valueAsNumber;
       el.classList.toggle('changed',values[col][key]!==defaults[col][key]);
     }
     if(valid.every(Boolean))edits.set(r.d,values.map(x=>({...x})));
     const out=values.map((p,j)=>valid[j]?earningsCase(r,p):null);
     const invalid=inputs.find(x=>!x.validity.valid);
     const order=out[0]?.parent<=out[1]?.parent&&out[1]?.parent<=out[2]?.parent;
     $('#editInfo').textContent=invalid?invalid.getAttribute('aria-label')+' 请输入 '+invalid.min+' 至 '+invalid.max+' 的数值。':!order?'当前假设下归母利润未按情景递增，请核对输入。':'蓝字表示已调整。历史回测始终使用原始基准参数。';
     $('#editInfo').classList.toggle('warn',!!invalid||!order);
     $('#earnResults').innerHTML=outputs.map(([k,label])=>`<tr class="${['parent','annual'].includes(k)?'total':''}"><td>${label}</td>${out.map(x=>`<td>${fmt(x?.[k])}</td>`).join('')}</tr>`).join('');
     const x=out[1],p=values[1];
     const profits=out.map(y=>y?.parent);
     const band=valid.every(Boolean)?fmt(Math.min(...profits))+' – '+fmt(Math.max(...profits)):'—';
     $('#caseCards').innerHTML=stats([
       [r.d+' 归母预测',x?.parent,'亿元','基准情景 · 较上季 '+(x?signed(x.parent-r.anchor.parent)+' 亿元':'—')],
       [r.d.slice(0,4)+' 全年归母预测',x?.annual,'亿元','已披露累计 '+fmt(r.booked)+' 亿元'],
       ['季度归母情景区间',band,'亿元','三种情景的最低值与最高值'],
       ['历史平均绝对误差',mae,'亿元','默认基准 · '+scored.length+' 个有效季度']
     ]);
     const sensitivity=(key,v)=>earningsCase(r,{...p,[key]:v}).parent-x.parent;
     $('#sensitivity').innerHTML=x?`<b>基准敏感性</b>　单箱 EBIT +10 美元，航运 EBIT +${fmt(x.vol/1000)} 亿美元。<br>货量 +1%，归母 ${signed(sensitivity('volume',(100+p.volume)*1.01-100))} 亿元。汇率 +0.10，归母 ${signed(sensitivity('fx',p.fx+.1))} 亿元。`:'请补全基准假设。';
   }
   inputs.forEach(el=>el.oninput=update);
   $('#resetCases').onclick=()=>{edits.delete(r.d);cases(r)};
   update();
 }
 function scores(){
   const trials=forecasts.filter(r=>r.d<=report.end).map((r,t)=>{
     const row={d:r.d,t,cutoff:r.cutoff,release:r.release,reason:r.reason};
     if(r.reason||r.actual==null)return row;
     const base=earningsCase(r,precision(r.inputs)).parent;
     const alt=r.effective&&scenario(r,standard(r.effective));
     return {...row,actual:r.actual,previous:r.anchor.parent,base,baseErr:base-r.actual,
       ...(alt?{alt:alt.parent,altErr:alt.parent-r.actual}:{reason:'缺有效运价或燃油窗口'})};
   });
   const scored=trials.filter(x=>Number.isFinite(x.base));
   return {trials,scored,mae:scored.length?avg(scored.map(x=>Math.abs(x.baseErr))):null};
 }
 function backtest(){
   heading.textContent='截至 '+report.end+' · 季度归母';
   const {trials}=scores();
   const common=trials.filter(x=>Number.isFinite(x.alt));
   const n=common.length;
   const metrics=['base','alt'].map((key,i)=>{
     const errors=common.map(x=>Math.abs(x[key+'Err'])).sort((a,b)=>a-b);
     const hits=common.filter(x=>Math.sign(x[key]-x.previous)===Math.sign(x.actual-x.previous)).length;
     const wins=common.filter(x=>Math.abs(x[key+'Err'])<Math.abs(i?x.baseErr:x.altErr)).length;
     return {name:i?'运价成本模型':'基准模型',mae:n?avg(errors):null,
       median:n?(errors[Math.floor((n-1)/2)]+errors[Math.floor(n/2)])/2:null,hits,wins};
   });
   const [a,b]=metrics;
   summary('#forecast',n?`共同回测 ${n} 季，基准模型平均绝对误差 ${fmt(a.mae)} 亿元，运价成本模型 ${fmt(b.mae)} 亿元。`:'当前范围暂无共同回测季度。',
     `各季按第 ${day} 个自然日模拟，最迟截至季末。仅用截点前已披露的上季及更早财报，至少 8 组环比样本，逐季重新估计。实际值按各期公告累计归母差分。两模型使用默认参数，仅比较共同可评分的季度。方向以较上季升降判断，误差相同不计胜出。经营底稿和指数采用当前整理版本。`);
   $(root).innerHTML=(n?'<article id="testMetrics" class="table"></article><div class="grid" id="modelPlots"></div>':'')+
     fold('逐季预测、实际归母与跳过原因 · 共 '+trials.length+' 季')+note('偏差 = 预测 − 实际。正数为高估，负数为低估。历史样本有限，手动调整不会进入回测。');
   if(n){
     table($('#testMetrics'),'同季比较 · 亿元',['模型','平均绝对误差','绝对误差中位数','方向命中率','误差更小的季度'],metrics.map(m=>[m.name,fmt(m.mae),fmt(m.median),percent(100*m.hits/n),m.wins+' / '+n]));
     const data=trials.filter(x=>x.d>=common[0].d).map(x=>x.alt==null?{d:x.d,t:x.t}:x);
     plot('test','归母净利润预测与实际','亿元',data,[['actual','实际',3],['base','基准'],['alt','运价成本',1]],'无共同预测的季度断线');
     plot('test','季度预测偏差','亿元',data,[['baseErr','基准'],['altErr','运价成本',1]],'以当季实际归母为比较基准');
   }
   table($('#modelTable'),'归母净利润 · 亿元',['季度','模拟截点','上季公告日','实际','基准','基准偏差','运价成本','运价成本偏差 / 说明'],
     rev(trials).map(x=>[x.d,x.cutoff,x.release||'—',fmt(x.actual),fmt(x.base),signed(x.baseErr),fmt(x.alt),x.reason||signed(x.altErr)]),8);
 }
 __FORECAST_DRIVERS__
 const views=[cases,drivers,backtest];
 let view=0;
 function render(){
   reset(root);
   views[view](report.forecast);
 }
 choices($('#forecastTabs'),['季度业绩测算','运价与成本驱动','历史回测'],0,i=>{view=i;render()});
 report.on(render);
})();

