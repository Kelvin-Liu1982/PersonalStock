// Reconstruct only the editions actually published, in publication order.
const OilHistory=(()=>{
  const tabs={overview:"市场总览",supply:"供给侧",demand:"需求侧",geo:"地缘政治",macro:"宏观金融",other:"其他突发",corr:"关联性",outlook:"未来展望"};
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const unavailable=t=>!t||!t.dates.length||/待核验|暂不判断|缺项|过期|历史对照|数据不足|样本不足|缺失|不可用|暂停方向验证/.test(t.label);
  const valid=t=>!unavailable(t)&&[-1,0,1].includes(t.side);
  const method=(a,b)=>a&&b&&(a.rule!==b.rule||(a.values?.unit&&b.values?.unit&&a.values.unit!==b.values.unit));
  const facts=(a,b)=>!a||!b||!equal(a.dates,b.dates)||!equal(a.values,b.values)||!equal(a.inputs,b.inputs);
  const opinion=(a,b)=>!a||!b||a.side!==b.side||a.label!==b.label;
  function classify(a,b){
    if(!b)return "退出跟踪";
    if(!a)return "首次生成";
    if(method(a,b))return "口径变化";
    if(equal(a,b))return "未变化";
    if(unavailable(b))return unavailable(a)?"仍待核验":"暂停判断";
    if(unavailable(a))return "恢复判断";
    if(valid(a)&&valid(b)){
      if(a.side*b.side===-1)return "方向反转";
      if(a.side!==b.side)return b.side===0?"方向回归中性或分化":"转为明确方向";
      if(a.label!==b.label)return "判断变化";
      return "方向维持";
    }
    return opinion(a,b)?"判断变化":facts(a,b)?"事实更新":"解读更新";
  }
  const weeklyTopic=id=>id.startsWith("week.")||["production.us","gas","demand.util","horizon.0"].includes(id);
  function trigger(tab,id){
    if(weeklyTopic(id))return "下一期 EIA 周报或同周补录";
    if(id.startsWith("oecd"))return "OPEC 月报商业库存表更新";
    if(id==="rig")return "钻井平台月度明细更新";
    if(id.startsWith("production.")||id==="capacity")return "EIA 月度产量或产能数据更新";
    if(tab==="outlook")return id.startsWith("annual.")?"对应机构新年度情景或修订":"机构新报告或同目标年数据修订";
    if(id==="demand.gdp")return "IMF WEO 新一期增长预测";
    if(["china","demand.cnproc","demand.cnimp","demand.pmi"].includes(id))return "对应月度数据公布或修订";
    if(tab==="geo"&&id==="geo.cot")return "CFTC 持仓报告更新";
    if(tab==="macro"||tab==="other"||tab==="corr"||id==="market")return "周批次补入新的有效行情";
    return "相关来源更新、修订或有效性变化";
  }
  function index(entries){
    const series=new Map(),rules={},runs=new Map();
    entries.forEach((e,i)=>{
      const delta={...e.delta};
      for(const [key,list] of series){
        const tab=key.split("/")[0],last=list.at(-1).row;
        if(last&&rules[tab]!==e.methods[tab]&&!(key in delta))delta[key]=last;
      }
      Object.assign(rules,e.methods);
      for(const [key,item] of Object.entries(delta)){
        const tab=key.split("/")[0],list=series.get(key)||[],p=list.at(-1),a=p?.row;
        const row=item?{...item,rule:rules[tab]}:null;
        const gap=row&&a&&weeklyTopic(row.id)&&Math.abs(Date.parse(row.dates[0])-Date.parse(a.dates[0]))>7*86400000;
        const continuous=!gap&&valid(a)&&valid(row)&&a.side===row.side&&!method(a,row);
        const periods=continuous?runs.get(key):new Set();
        runs.set(key,periods);
        if(valid(row))periods.add(JSON.stringify(row.dates));
        list.push({i,row,periods:periods.size,lastValid:valid(a)?p.i:p?.lastValid,
          fact:facts(a,row)?i:p.fact,view:opinion(a,row)||method(a,row)?i:p.view});
        series.set(key,list);
      }
    });
    return series;
  }
  const kinds={"方向变化":["方向反转","转为明确方向","方向回归中性或分化","判断变化"],
    "事实与解读":["方向维持","事实更新","解读更新","期间有变化"],"可用性":["恢复判断","暂停判断","仍待核验","退出跟踪"],"口径变化":["口径变化"],"首次生成":["首次生成"]};
  function compare(series,from,to,scope){
    const result=[];
    for(const [key,list] of series){
      const tab=key.split("/")[0];
      if(scope!=="all"&&scope!==tab)continue;
      const prior=list.findLast(x=>x.i<=from),now=list.findLast(x=>x.i<=to);
      const a=prior?.row,b=now?.row;
      if(!a&&!b)continue;
      const between=list.filter(x=>x.i>from&&x.i<=to);
      let type=classify(a,b);
      if(a&&b&&between.some(x=>!x.row||method(x.row,a)))type=between.some(x=>method(x.row,a))?"口径变化":"恢复判断";
      else if(a&&b&&!unavailable(b)&&between.some(x=>unavailable(x.row)))type="恢复判断";
      else if(type==="未变化"&&between.length)type="期间有变化";
      result.push({key,tab,list,now,a,b,type});
    }
    return result;
  }
  let book,series,tab,scope,from,to,filter="有变化",preview=false;
  const time=stamp=>new Date(stamp).toLocaleString("zh-CN",{hour12:false});
  const at=i=>i==null?"—":time(book.entries[i].at);
  const edition=i=>i<0?"无更早记录":"第 "+(i+1)+" 版 · "+book.entries[i].asOf+" 行情";
  const opts=(items,value)=>items.map(([v,name])=>'<option value="'+esc(v)+'"'+(v===value?' selected':'')+'>'+esc(name)+'</option>').join("");
  const cell=t=>t?'<b>'+esc(t.label)+'</b><small>'+esc(t.dates.join(" / ")||"缺期")+'</small>':"—";
  function detail(x){
    const {a,b,now,list}=x;
    const prev=list.find(t=>t.i===now.lastValid)?.row;
    const note=prev?'上次有效方向 '+esc(prev.label)+' · '+esc(prev.dates.join(" / ")):"";
    const value=t=>t?'<p>'+esc(t.text)+'</p><small>依据 '+esc(t.inputs.join(" · "))+'　规则 '+esc(t.rule)+'</small>':"无对应记录";
    const line=list.filter(t=>t.i<=to).reverse().map(t=>'<li><time>第 '+(t.i+1)+' 版 · '+at(t.i)+'</time><b>'+esc(t.row?.label||"退出跟踪")+'</b><span>'+esc(t.row?.dates.join(" / "))+'</span><span>'+esc(t.row?.text)+'</span></li>').join("");
    return '<section><div class="jhPair"><div><small>对照版 · '+edition(from)+'</small>'+value(a)+'</div><div><small>选定版 · '+edition(to)+'</small>'+value(b)+'</div></div>'+
      '<small>事实更新 '+at(now.fact)+'　判断更新 '+at(now.view)+'　'+note+'</small><small>复核条件 · '+trigger(x.tab,(b||a).id)+'</small>'+
      '<details><summary>历次变化 · 最近在前</summary><ol>'+line+'</ol></details></section>';
  }
  function difference(a,b){
    if(!a||!b||method(a,b)||unavailable(a)||unavailable(b))return "";
    const names={value:"数值",brent:"Brent",rv20:"RV20",price:"价格修订",demand:"需求修订",average:"均值",r:"相关系数",usd:"美元",long:"10Y",short:"DFF",range:"极差",change:"变化量",count:"次数",yoy:"同比",active:"预警数"};
    const key=Object.keys(names).find(k=>Number.isFinite(a.values[k])&&Number.isFinite(b.values[k])&&a.values[k]!==b.values[k]);
    if(!key)return "";
    const units={brent:"美元/桶",price:"美元/桶",demand:"百万桶/日",average:"百万桶/日",range:"百万桶/日",
      rv20:"个百分点",usd:"个百分点",long:"bp",short:"bp",yoy:"个百分点",count:"次",active:"条"};
    const unit=b.id==="week.util"||b.id==="validation"?"个百分点":b.id==="risk"?"分":
      b.values.unit||units[key]||(b.id==="capacity"?"百万桶/日":"");
    const n=b.values[key]-a.values[key];
    return names[key]+" "+(n>0?"+":"")+Number(n.toPrecision(4))+" "+esc(unit);
  }
  function draw(){
    const root=$("judgments"),es=book.entries;
    const rows=compare(series,from,to,scope),changed=rows.filter(x=>x.type!=="未变化");
    const selected=filter==="全部记录"?rows:filter==="有变化"?changed:rows.filter(x=>kinds[filter].includes(x.type));
    const count=kind=>rows.filter(x=>kinds[kind].includes(x.type)).length;
    const versions=es.map((e,i)=>[i,edition(i)]).reverse();
    const e=es[to],base=es[from];
    const focus=changed.filter(x=>kinds["方向变化"].includes(x.type)||kinds["可用性"].includes(x.type)||x.type==="口径变化");
    const highlights=focus.slice(0,3).map(x=>esc((x.b||x.a).name)+" "+esc(x.a?.label||"—")+" → "+esc(x.b?.label||"—")+"（"+x.type+"）").join("　");
    const weekly=es.findLastIndex((v,i)=>i<to&&v.batch&&v.batch!==e.batch);
    const select=(id,name,options,v)=>'<label>'+name+' <select id="jh'+id+'">'+opts(options,v)+'</select></label>';
    const status=from<0?"首次留档 · "+rows.length+" 项，等待下一版对比":changed.length+" 项变化　"+count("方向变化")+" 项判断变化　"+count("可用性")+" 项可用性变化";
    root.querySelector("summary").innerHTML='历史研判与变化对比 <small>'+esc(tabs[scope]||"全部模块")+'　'+status+'　·　共 '+es.length+' 版</small>';
    const trace=i=>i<0?"":'第 '+(i+1)+' 版留档 '+at(i)+'　周报 '+esc(es[i].batch||"—")+'　数据 '+esc(es[i].data.slice(0,10))+'　引擎 '+esc(es[i].engine.slice(0,10));
    root.querySelector("div").innerHTML='<header>'+
      select("Scope","范围",[[ "all","全部模块"],...Object.entries(tabs)],scope)+
      select("To","选定版",versions,to)+select("From","对照版",to?versions.filter(([i])=>i<to):[[-1,"无更早记录"]],from)+
      '<button id="jhWeek" '+(weekly<0?"disabled":"")+'>对比上一周报</button>'+
      select("Filter","显示",["有变化","全部记录",...Object.keys(kinds)].map(k=>[k,k]),filter)+'</header>'+
      (highlights?'<div class="jhHighlights">'+highlights+(focus.length>3?"　另有 "+(focus.length-3)+" 项":"")+'</div>':"")+
      '<aside>'+(preview?"临时预览不写入历史，以下仍为已发布研判。　":"")+esc(trace(to))+'　最新档案复核 '+esc(time(book.review.at))+(base?'<br>'+esc(trace(from)):'<br>仅从首次正式留档开始追踪，不回填历史观点。')+'</aside>'+
      '<div class="jhGrid jhHead"><span>模块与主题</span><span>对照版 · 观测期</span><span>选定版 · 观测期</span><span>变化类型</span><span>连续同向期数</span></div>'+
      selected.map(x=>{
        const {a,b,type,tab,now}=x,t=b||a;
        const hint=a&&b&&facts(a,b)?equal(a.dates,b.dates)?"同观测期更新":"观测期变化":"";
        const cls=type==="方向反转"?"flip":kinds["可用性"].includes(type)?"pause":"";
        return '<details class="jhRow"><summary class="jhGrid"><span>›　'+esc(t.name)+'<small>'+tabs[tab]+'</small></span><span>'+cell(a)+'</span><span>'+cell(b)+'</span><span class="'+cls+'">'+type+'<small>'+[hint,difference(a,b)].filter(Boolean).join(" · ")+'</small></span><span>'+(valid(b)&&b.side!==0?now.periods+" 期":"—")+'</span></summary>'+detail(x)+'</details>';
      }).join("")+(selected.length?"":'<aside>所选范围内没有符合条件的记录。</aside>')+
      '<footer>展开主题可查看两版原文和历次变化。连续期按有效同向的不同观测期组合去重，缺失或规则变化后重新计数。时间按本机时区显示。</footer>';
    $("jhScope").onchange=v=>{scope=v.target.value;draw()};
    $("jhFrom").onchange=v=>{from=+v.target.value;draw()};
    $("jhTo").onchange=v=>{to=+v.target.value;from=to-1;draw()};
    $("jhWeek").onclick=()=>{from=weekly;draw()};
    $("jhFilter").onchange=v=>{filter=v.target.value;draw()};
  }
  function render(key,live){
    const root=$("judgments");
    if(!root)return;
    if(!book){
      book=JSON.parse($("oilArchive").textContent);
      if(!book.entries?.length){root.hidden=true;book=null;return}
      series=index(book.entries);to=book.entries.length-1;from=to-1;
    }
    if(key!==tab){tab=scope=key;filter="有变化"}
    preview=live;draw();
  }
  return {render,index,compare,classify};
})();
