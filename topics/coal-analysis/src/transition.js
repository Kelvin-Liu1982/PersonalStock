// 07 以 2025 为原点。电量为万亿千瓦时，煤、焦与生铁为万吨。
function coalPath(base,p){
  const generation=base.nonfossil*100/base.nonShare;
  const coal=generation*base.coalShare/100;
  const remaining=generation-base.nonfossil-coal;
  const dry=base.iron*p.coke/1000;
  const fuel=(q,burn)=>q*burn*100*7000/p.heat;
  return Array.from({length:6},(_,n)=>{
    const fraction=n/5;
    const grow=(v,r)=>v*(1+r/100)**n;
    const need=grow(generation,p.growth),clean=grow(base.nonfossil,p.clean),other=grow(remaining,p.otherPower);
    const net=need-clean-other;
    const power=fuel(Math.max(0,net),p.burn+(p.endBurn-p.burn)*fraction)-fuel(coal,p.burn);
    const iron=grow(base.iron,p.iron);
    const coke=iron*(p.coke+(p.endCoke-p.coke)*fraction)/1000;
    const cuse=(coke-dry)*p.ratio;
    const tuse=power+fraction*(p.chemical+p.building+p.other);
    const row={year:base.year+n,generation:need,clean,otherPower:other,coal:Math.max(0,net),
      spill:Math.max(0,-net),power,iron,dry:coke,pci:iron*p.pci/1000,cTotal:base.cokingUse+cuse,tuse,cuse};
    for(const k of ['t','c']){
      const domestic=fraction*(p[k+'New']*p[k+'Run']/100-p[k+'Exit']+p[k+'Reserve']);
      const supply=domestic+fraction*p[k+'Trade'];
      row[k+'dom']=domestic;
      row[k+'supply']=supply;
      row[k+'gap']=supply-row[k+'use'];
      row[k+'fix']=-row[k+'gap'];
    }
    return row;
  });
}

function mountTransition(form){
  const {base,cases}=JSON.parse(form.dataset.model);
  const presets=Object.entries(cases);
  const overview=document.getElementById('overviewCases');
  const root=form.closest('.study');
  const note=document.getElementById('case7');
  const windowNote=document.getElementById('window7');
  const results=root.querySelectorAll('[data-result]');
  const years=document.getElementById('futureYears');
  const deltas=v=>Math.round(Math.abs(v))===0?'0':(v>0?'+':'−')+Math.round(Math.abs(v)).toLocaleString('zh-CN');
  const show=(key,val)=>{
    for(const field of results)if(field.dataset.result===key)field.textContent=val;
  };
  let active=0;
  const bars=(id,items)=>{
    const scale=Math.max(1,...items.map(([,v])=>Math.abs(v)));
    document.getElementById(id).innerHTML=items.map(([name,v])=>{
      const width=Math.abs(v)*49/scale;
      return '<div><span>'+name+'</span><i><b style="left:'+(v<0?50-width:50)+'%;width:'+width+'%;background:'+(v<0?'#ac701b':'#087c7b')+'"></b></i><strong>'+deltas(v)+'</strong></div>';
    }).join('');
  };
  const snapshots=presets.map(([name,p])=>({name,...coalPath(base,p).at(-1)}));
  overview.innerHTML='<div class="scrolltable"><table><thead><tr><th>假设</th><th>动力煤</th><th>炼焦煤</th></tr></thead><tbody>'+
    snapshots.map(r=>'<tr><td>'+r.name+'</td><td>'+deltas(r.tgap)+'</td><td>'+deltas(r.cgap)+'</td></tr>').join('')+'</tbody></table></div>';
  document.querySelectorAll('[data-open-case]').forEach(btn=>btn.onclick=()=>{
    choose(Number(btn.dataset.openCase));
    location.hash='s70';
  });
  function update(){
    const [name,values]=presets[active];
    const params=Object.fromEntries(Object.keys(values).map(k=>[k,form.elements[k].valueAsNumber]));
    const changed=Object.keys(values).some(k=>params[k]!==values[k]);
    const rows=coalPath(base,params),b=rows[0],last=rows.at(-1);
    const ok=form.matches(':valid')&&rows.every(r=>r.cTotal>=0);
    const mode=changed?'自定义':name;
    note.textContent=ok?(mode+' · 假设试算，可在下方调整参数'):'输入缺失、超出范围或用煤量为负，请修正或恢复预设';
    note.classList.toggle('bad',!ok);
    form.querySelectorAll('[data-case]').forEach(btn=>btn.setAttribute('aria-pressed',!changed&&Number(btn.dataset.case)===active));
    for(const field of results)field.textContent='待补';
    for(const k of ['t','c']){
      const comparisons=snapshots.map(r=>[r.name,r[k+'gap']]);
      const shift=comparisons[2][1]-comparisons[0][1];
      const effect=comparisons[1][1]-comparisons[0][1];
      document.getElementById(k+'Finding').textContent='相对基准，替代加快使差额变化 '+deltas(effect)+' 万吨，供给收缩使差额变化 '+deltas(shift)+' 万吨。';
      if(changed&&ok)comparisons.push([mode,last[k+'gap']]);
      bars(k+'Bars',comparisons);
    }
    years.replaceChildren();
    windowNote.textContent='';
    document.getElementById('demandBars').replaceChildren();
    const live=document.getElementById('live7');
    live.hidden=!changed;
    live.querySelector('span').textContent=ok?'差额变化（万吨）　动力煤 '+deltas(last.tgap)+'　炼焦煤 '+deltas(last.cgap):'参数缺失或超出范围，结果待补';
    if(!ok)return;
    for(const k of ['t','c']){
      for(const quantity of ['supply','use','gap','dom','fix'])show(k+quantity,deltas(last[k+quantity]));
      show(k+'sign',Math.abs(last[k+'gap'])<0.5?'基本持平':last[k+'gap']>0?'万吨 · 转松':'万吨 · 转紧');
    }
    for(const key of ['generation','clean','otherPower','coal']){
      show('base'+key,b[key].toFixed(2));
      show(key,last[key].toFixed(2));
    }
    for(const [key,alias] of [['iron','Iron'],['dry','Dry'],['pci','Pci'],['cTotal','Use']]){
      show('base'+alias,Math.round(b[key]).toLocaleString('zh-CN'));
      show(key,Math.round(last[key]).toLocaleString('zh-CN'));
    }
    show('power',deltas(last.power));
    const threshold=(last.generation-last.otherPower-b.coal)/base.nonfossil;
    show('threshold',threshold<0?'无可行值':((threshold**0.2-1)*100).toFixed(2)+'%');
    bars('demandBars',[['电力',last.power],['化工',params.chemical],['建材',params.building],['供热等',params.other]]);
    const peak=k=>rows.reduce((a,r)=>r[k]>a[k]+0.001?r:a,b).year;
    const summary=k=>peak(k)===last.year?'窗口末年最高，拐点待观察':peak(k)+' 年最高';
    windowNote.textContent=mode+'假设下，动力煤需求'+summary('tuse')+'，炼焦煤需求'+summary('cuse')+'。仅表示窗口内结果。';
    if(last.spill>0)windowNote.textContent+='2030 年非煤发电超出需求 '+last.spill.toFixed(2)+' 万亿千瓦时，需调整出力、储能或外送。';
    years.innerHTML='<table><thead><tr><th>年份</th><th colspan="3">动力煤</th><th colspan="3">炼焦煤</th></tr><tr><th>变化</th>'+['消费','可供','差额','消费','可供','差额'].map(s=>'<th>'+s+'</th>').join('')+'</tr></thead><tbody>'+
      rows.map(r=>'<tr><th>'+r.year+'</th>'+['tuse','tsupply','tgap','cuse','csupply','cgap'].map(k=>'<td>'+deltas(r[k])+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  }
  function choose(i){
    active=i;
    for(const [key,value] of Object.entries(presets[i][1]))form.elements[key].value=value;
    update();
  }
  form.querySelectorAll('[data-case]').forEach(btn=>btn.onclick=()=>choose(Number(btn.dataset.case)));
  form.onreset=e=>{e.preventDefault();choose(active)};
  form.onsubmit=e=>e.preventDefault();
  // Inputs belong to the form but are placed beside the relevant operating data.
  root.addEventListener('input',e=>{if(e.target.form===form)update()});
  const footer=document.getElementById('live7');
  const observe=new IntersectionObserver(([entry])=>footer.classList.toggle('atTop',entry.isIntersecting));
  observe.observe(form);
  choose(0);
}
if(typeof document!=='undefined')mountTransition(document.getElementById('scenario7'));
