// 各指标独立刻度，金额差分先还原到百万元，避免拿已取整增速相减。
function quarterMetrics(c,p,base){
  const current=c.records[p]?.metrics||{};
  if(!base)return current;
  const result={};
  if(base!==p.slice(0,4)+({H1:'Q1',Q3:'H1',FY:'Q3'})[p.slice(4)]||!['00941.HK','00728.HK','00762.HK'].includes(c.code))return result;
  for(const key of Object.keys(fields)){
    const a=current[key],b=c.records[base]?.metrics[key];
    if(a&&b)result[key]=Object.fromEntries(['now','prior'].map(k=>[k,(Math.round(a[k]*100)-Math.round(b[k]*100))/100]));
  }
  return result;
}
function quarterRows(records){
  return records.map(({revenue:r,profit:p,cash:c},i)=>{
    const name=group[i].name.replace(/^中国/,'');
    const base={i,name,rev:yoy(r),growth:yoy(p),cash:ratio(c?.now,r?.now)};
    if(!r?.prior||!r.now||!p?.prior)return base;
    const margin=ratio(p.now,r.now),prior=ratio(p.prior,r.prior);
    const sales=(r.now-r.prior)*p.prior/r.prior;
    return {...base,margin,change:margin-prior,sales,efficiency:p.now-p.prior-sales};
  });
}
function quarterView(records,period,history){
  const rows=quarterRows(records);
  const ranks=k=>rows.filter(r=>Number.isFinite(r[k])).sort((a,b)=>b[k]-a[k]);
  const [rev]=ranks('rev'),[top,next,last]=ranks('margin'),[best,,weak]=ranks('growth');
  let lead=period+' · ';
  if(last&&weak){
    lead+=top.name+'每百元收入赚 '+money(top.margin)+' 元，比'+next.name+'多 '+money(top.margin-next.margin)+' 元，两者差距同比'+(top.change>=next.change?'扩大 ':'收窄 ')+money(Math.abs(top.change-next.change))+' 个百分点。';
    lead+=rev.name+'收入增速最高（'+pct(rev.rev)+'），'+(rev===weak?'但归属利润增速最低（'+pct(weak.growth)+'）。':'利润增速最高的是'+best.name+'（'+pct(best.growth)+'）。');
  }else lead+='数据不足，按已披露范围展示，不做三家排名。';
  $('#qLead').textContent=lead;
  const charts=$('#qCharts');
  charts.replaceChildren();
  for(const [key,title] of [['rev','收入同比'],['growth','归属利润同比'],['margin','归属利润率']]){
    const list=ranks(key);
    const panel=el('article');
    const first=list[0],end=list.at(-1);
    panel.append(el('h3',title),el('small',list.length===3?first.name+'与'+end.name+'相差 '+money(first[key]-end[key])+' 个百分点':'可比数据不足'));
    const lo=Math.min(0,...list.map(r=>r[key])),hi=Math.max(0,...list.map(r=>r[key])),span=hi-lo||1;
    for(const r of list){
      const line=el('div',null,'qRow co'+r.i);
      const rail=el('span',null,'qRail'),fill=el('i');
      rail.style.setProperty('--zero',(-lo/span*100)+'%');
      fill.style.left=((Math.min(0,r[key])-lo)/span*100)+'%';
      fill.style.width=(Math.abs(r[key])/span*100)+'%';
      rail.append(fill);
      line.append(el('b',r.name),rail,el('strong',pct(r[key])));
      panel.append(line);
    }
    charts.append(panel);
  }
  const cards=$('#insights');cards.replaceChildren();
  for(const r of rows){
    const article=el('article',null,'co'+r.i);
    article.append(el('h3',group[r.i].name));
    if(r.margin==null)article.append(el('p','未取得该期同口径利润数据。'));
    else{
      const driver=Math.abs(r.sales)>Math.abs(r.efficiency)?'收入':'利润率';
      const label=r.rev>0&&r.growth<0?'增收未增利':r.growth>0&&r.rev<0?'收入下降，利润增长':
        r.growth<0?driver+'下滑拖累利润':driver+'改善带动利润';
      const check=r.change<0?(r.rev>=0?'收入增长尚未抵消利润率下滑，增派需要盈利修复。':
        r===top?'利润率仍领先，需观察领先幅度能否保持。':'收入与利润率同时下降，增派更依赖派息率提高。'):'关注利润增长能否转为现金。';
      article.append(el('strong',label),el('p','收入变化使利润增减 '+signed(r.sales)+' 亿元，利润率变化贡献 '+signed(r.efficiency)+' 亿元。'),
        el('p','利润率同比 '+signed(r.change)+' 个百分点。'+check,'implication'));
    }
    cards.append(article);
  }
  const cash=ranks('cash');
  $('#qCash').textContent='经营现金流率　'+cash.map(r=>r.name+' '+pct(r.cash)).join('  ·  ')+
    (cash.length===3?'。扣除购建及租赁付款后才能判断分红覆盖。':'。'+rows.filter(r=>r.cash==null).map(r=>r.name).join('、')+'缺少同口径现金流数据，未参与该项对比。');
  const path=group.map(c=>history.map(t=>yoy(quarterMetrics(c,t,previous(t)).profit)));
  drawQuarterTrend(path,history);
}
function drawQuarterTrend(path,history){
  const area=$('#qTrend');area.replaceChildren();
  const values=path.flat().filter(Number.isFinite);
  const low=Math.floor(Math.min(-1,...values)/5)*5,high=Math.ceil(Math.max(0,...values)/5)*5;
  const x=i=>history.length===1?50:6+88*i/(history.length-1);
  const y=v=>10+80*(high-v)/(high-low);
  const chart=el('div',null,'qPlot');
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 100 100');svg.setAttribute('preserveAspectRatio','none');
  svg.setAttribute('aria-hidden','true');
  chart.append(svg);
  for(const v of [high,(high+low)/2,low]){
    const mark=el('div',v+'%','qTick');mark.style.top=y(v)+'%';chart.append(mark);
  }
  history.forEach((t,i)=>{
    const lab=el('b',t.slice(0,4)+' Q'+(i+1),'qTickX');lab.style.left=x(i)+'%';chart.append(lab);
  });
  const list=el('div',null,'qDeltas');
  path.forEach((series,i)=>{
    let d='';
    series.forEach((v,j)=>{
      if(!Number.isFinite(v))return;
      d+=(Number.isFinite(series[j-1])?'L':'M')+x(j)+' '+y(v)+' ';
      const point=el('span',null,'qDot co'+i);point.style.left=x(j)+'%';point.style.top=y(v)+'%';
      point.title=group[i].name+' Q'+(j+1)+' '+pct(v);chart.append(point);
    });
    const line=document.createElementNS(svg.namespaceURI,'path');
    line.setAttribute('d',d);line.setAttribute('class','co'+i);svg.append(line);
    const item=el('div',null,'co'+i),v=series.at(-1),prev=series.at(-2);
    const delta=diff(v,prev);
    item.append(el('b',group[i].name),el('span',series.map(pct).join(' → ')),
      el('small',delta==null?series.length===1?'首季基准':'相邻季数据不全':'同比增速较上季'+(delta>=0?'提高 ':'降低 ')+money(Math.abs(delta))+' 个百分点'));
    list.append(item);
  });
  area.append(chart,list);
}
