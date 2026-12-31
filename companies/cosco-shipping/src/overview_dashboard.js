// 数据状态以打开页面时的上海日期判断，数据本身仍是构建快照。
const snapshot=__QUARTERLY__.asof;
const today=[snapshot,new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date())].sort().at(-1);
;(()=>{
 const {overview,calendar}=__QUARTERLY__;
 const fields=[['营业收入','亿元','rev'],['归母净利润','亿元','np'],['经营现金流净额','亿元','ocf'],['自由现金流','亿元','fcf'],
  ['货运量','万 TEU','vol'],['外贸单箱收入','美元 / TEU','foreign'],['航运单箱 EBIT','美元 / TEU','unit'],['航运 EBIT 利润率','%','margin']];
 const interval=x=>x.start===x.end?x.end:x.start+' — '+x.end;
 choices($('#overviewMode'),['单季','年初至今','滚动四季 TTM'],0,i=>{
   const data=report.scope([overview.single,overview.ytd,overview.ttm][i]).filter(x=>i!==1||x.end.at(-1)===report.end.at(-1));
   const lag=i===1?1:report.lag,label=i===1?'同比':report.label;
   const r=last(data),prior=data.at(-1-lag);
   const yoy=k=>delta(change(r[k],prior?.[k]));
   $('#overview time').textContent=interval(r)+' · '+(i===2&&lag===1?'较上一滚动期':label);
   $('#overview summary b').textContent=['本季要点','累计要点','TTM 要点'][i];
   const profitGap=r.np-r.deduct;
   const warning=Number.isFinite(r.deduct)&&Math.abs(profitGap)>=Math.max(1,Math.abs(r.np)*.1)?` 归母与扣非相差 ${delta(profitGap,' 亿元')}。`:'';
   let headline=`期间归母净利润 ${fmt(r.np)} 亿元，暂无可比期。`;
   if(prior){
     const volume=(r.vol-prior.vol)*(r.unit+prior.unit)/20000;
     const unit=(r.unit-prior.unit)*(r.vol+prior.vol)/20000;
     const total=unit+volume;
     const driver=Math.abs(unit)>=Math.abs(volume)?'单箱盈利':'货量';
     const share=Math.abs(total)>.001&&unit*volume>=0?`${driver}占航运 EBIT 变动的 ${fmt(100*Math.max(Math.abs(unit),Math.abs(volume))/Math.abs(total),1)}%`:
       `货量贡献 ${delta(volume,' 亿美元')}，单箱盈利贡献 ${delta(unit,' 亿美元')}`;
     const flow=prior.fcf>0?`自由现金流 ${yoy('fcf')}`:`自由现金流变动 ${delta(r.fcf-prior.fcf,' 亿元')}`;
     headline=`归母净利润${label} ${yoy('np')}，${share}，${flow}。`;
   }
   summary('#overview',headline+warning,
    `集团毛利率 ${fmt(r.gm)}%，归母净利率 ${fmt(100*r.np/r.rev)}%，扣非归母 ${fmt(r.deduct)} 亿元。外贸单箱按期间外贸美元收入与外贸箱量计算。航运归因采用量价对称分解。`+
    '比较期为 '+(prior?interval(prior):'暂无')+'。迷你图展示'+['最近 12 个单季','各年截至同一季度的累计值','最近 12 个季末的滚动四季值'][i]+'。航运单箱 EBIT 和利润率分别按期间航运 EBIT 除以货量、航运业务收入计算。自由现金流为经营现金流净额减资本开支，未扣除租赁本金。'+
    (i===0?`内贸单箱收入 ${fmt(S.qdom[report.row.t])} 元。`:''));
   cards('#highlights',fields.map(([n,u,k])=>[n,u,data.map(x=>x[k]),k==='margin']),lag,label);
 });

 report.render(()=>{
   const ttm=$('#overviewMode button:last-child');
   ttm.disabled=report.row.t<3;
   ttm.title=ttm.disabled?'未满四个季度':'';
   (ttm.disabled&&ttm.classList.contains('on')?$('#overviewMode button'):$('#overviewMode .on')).click();
 });
 const statuses=['已更新','等待下期','超过周期'];
 const dates=[];
 const date=(y,m,d)=>new Date(Date.UTC(y,m-1,d)).toISOString().slice(0,10);
 const shift=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
 function add(name,end,next,limit,rule){
   const level=!end||today>limit?2:today>=next?1:0;
   dates.push({name,end,level,rule,limit});
 }
 function weekly(name,end,n,grace,rule){
   add(name,end,shift(end,n),shift(end,n+grace),rule);
 }
 function monthly(name,end,day,grace,delay=1){
   const [y,m]=end.split('-').map(Number);
   // 当前值属于 m 月，下一期为 m+1 月，还需加上发布滞后。
   const due=date(y,m+1+delay,day);
   add(name,end,delay===2?date(y,m+2,24):date(y,m+2,Math.max(1,day-2)),shift(due,grace),(delay===1?'次月 ':'隔月 ')+day+' 日前后');
 }
 const fin=last(F.q).period,y=+fin.slice(0,4),q=+fin.at(-1);
 const due=[null,date(y,8,31),date(y,10,31),date(y+1,4,30),date(y+1,4,30)][q];
 add('公司财报',fin,date(y,q*3+4,1),due,'按下一报告期检查');
 const endFor=(a,k)=>a.findLast(x=>Number.isFinite(x[k]))?.d;
 const latestIndex=k=>__QUARTERLY__.rates.findLast(r=>r[k])?.[k].end;
 for(const k of ['scfi','ccfi']){
   const end=latestIndex(k);
   const planned=calendar.find(d=>d>end);
   const next=planned||shift(end,7);
   add(k.toUpperCase(),end,next,shift(next,1),planned?'交易所发布日历':'周频参考');
 }
 weekly('Alphaliner',last(__COST__.fleet).d,7,7,'每周采集');
 weekly('Drewry WCI',latestIndex('wci'),7,3,'每周');
 weekly('Drewry CST',last(P.cst).d,7,3,'每周');
 weekly('红海通航艘数',last(S.rst_dates),14,4,'双周更新');
 const ae=S.rst_dates.filter((d,i)=>Number.isFinite(S.macro_redsea_ae[i])).at(-1);
 if(ae)weekly('亚欧经苏伊士运力',ae,14,14,'非每期披露，按 4 周提醒');
 monthly('全国港口吞吐量',endFor(P.demand,'thru'),5,2,2);
 monthly('中国出口额',endFor(P.demand,'exp'),10,3);
 monthly('分地区出口',endFor(P.demand,'us_y'),15,3);
 monthly('制造业 PMI',last(P.pmi).d,3,3);
 monthly('美元兑人民币',last(__COST__.fx).d,5,3);
 const year=+last(M.years);
 const fuel=last(__QUARTERLY__.model.effective.fuel);
 if(fuel)weekly('新加坡 VLSFO',fuel.d,8,2,'每周五归档，周六起复核');
 else add('新加坡 VLSFO',null,today,today,'周价缺失');
 for(const name of ['Harpex 租船费率','EU ETS 碳价'])add(name,year+' 年',date(year+1,1,1),date(year+2,3,31),'年度近似值 · 每年一季度复核');
 const counts=statuses.map((s,i)=>dates.filter(x=>x.level===i).length);
 $('#freshness summary span').innerHTML=statuses.map((s,i)=>`<em class="state s${i}">${s} ${counts[i]}</em>`).join('')+
  (counts[2]?`<small class="up">待复核 · ${dates.filter(x=>x.level===2).map(x=>x.name).join('、')}</small>`:'')+
  `<small>数据快照 ${snapshot}　·　检查日 ${today}</small>`;
 $('#sourceGrid').innerHTML=dates.sort((a,b)=>b.level-a.level).map(x=>
   `<div><div class="row"><b>${x.name}</b><em class="state s${x.level}">${statuses[x.level]}</em></div><div class="row"><time>${x.end||'—'}</time><small>${x.rule}</small></div><small>复核日 ${x.limit}</small></div>`).join('');
})();
