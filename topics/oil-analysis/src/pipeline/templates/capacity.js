  // Read-only studies. Preserve true zeroes, calendar gaps and the rig definition break.
  const capacity=(()=>{
    const split="2024-01",blue=colors[0],teal=colors[1],orange="#df8731",purple="#8054ca";
    const shift=(m,n)=>monthStart(m+"-01",-n).slice(0,7);
    const mapByMonth=(months=[],values=[])=>new Map(months.map((m,i)=>[m,finite(values[i])?values[i]:null]));
    function calendar(start,end){
      const months=[];
      if(start&&end)for(let m=start;m<=end;m=shift(m,1))months.push(m);
      return months;
    }
    const trim=(dates,end=dates.at(-1))=>periodMonths&&end?dates.filter(m=>m>=shift(end,1-periodMonths)):dates;
    const comparable=(m,p)=>(m<split)===(p<split);
    const move=(series,m,n=1)=>comparable(m,shift(m,-n))?difference(series.get(m),series.get(shift(m,-n))):null;
    function spareData(s=STATE){
      const series=mapByMonth(s.opecSpareMonths,s.opecSpare);
      const months=[...series.keys()].sort(),today=s.kpis.latest_date.slice(0,7);
      const ref=months.findLast(m=>m<=today&&finite(series.get(m)));
      // COPS has no forecast flag. Use the STEO production boundary as a labelled proxy.
      const forecast=s.steoForecastStart||shift(today,1);
      const last=months.findLast(m=>finite(series.get(m)));
      const dates=calendar(months[0],last);
      return {series,today,ref,forecast,last,dates};
    }
    function plot(id,labels,datasets,{scales={},plugins=[],suffix="",title,tip,horizontal=false}={}){
      const ds=datasets.map((d,i)=>{
        const color=d.color||prodColors[i%prodColors.length];
        return d.type==="bar"?{backgroundColor:color,maxBarThickness:40,...d}:
          {type:"line",borderColor:color,backgroundColor:color,borderWidth:2.3,pointRadius:labels.length<2?4:labels.length<=24?2:0,pointHoverRadius:4,fill:false,...d};
      });
      chart(id,{type:horizontal?"bar":"line",data:{labels,datasets:ds},plugins,options:{
        indexAxis:horizontal?"y":"x",responsive:true,maintainAspectRatio:false,animation:false,
        interaction:{mode:"index",axis:horizontal?"y":"x",intersect:false},
        plugins:{legend:{display:false},tooltip:{callbacks:{
          title:items=>title?title(items[0].dataIndex):items[0].label,
          label:tip||(c=>c.dataset.label+"　"+fmtNum(c.raw,2)+suffix)
        }}},scales:{x:{offset:true,grid:{display:false},ticks:xTime(8,labels)},y:{ticks:{maxTicksLimit:7}},...scales}
      }});
    }
    function boundary(labels,at,label,shade=true){
      return {id:"studyBoundary",beforeDatasetsDraw({ctx,chartArea:a,scales:{x}}){
        const i=labels.findIndex(m=>m>=at);
        if(i<0||(!i&&!shade))return;
        const left=i?(x.getPixelForValue(i-1)+x.getPixelForValue(i))/2:a.left;
        ctx.save();
        if(shade){ctx.fillStyle="#fff6e9";ctx.fillRect(left,a.top,a.right-left,a.height);}
        ctx.strokeStyle=orange;ctx.setLineDash([4,3]);ctx.beginPath();ctx.moveTo(left,a.top);ctx.lineTo(left,a.bottom);ctx.stroke();
        ctx.fillStyle="#9d5d12";ctx.font="11px "+Chart.defaults.font.family;
        ctx.fillText(label,Math.min(left+6,a.right-ctx.measureText(label).width-3),a.top+13);ctx.restore();
      }};
    }
    const zeroes={id:"zeroPoints",afterDatasetsDraw(c){
      const {ctx,scales:{x,y}}=c;ctx.save();
      c.data.datasets[0].data.forEach((v,i)=>{
        if(v!==0)return;
        ctx.fillStyle="#bd4b4b";ctx.beginPath();ctx.arc(x.getPixelForValue(i),y.getPixelForValue(0)-3,3,0,2*Math.PI);ctx.fill();
      });
      ctx.restore();
    }};
    /* __CAPACITY_SIGNALS__ */
    const rigNote="2024-01 口径调整，新增沙特 Operating Rigs 307 台，Active Rigs 为 1,695 台，合计较上月增加 263 台。跨断点不计算变化和均线。";
    Object.assign(choices,{spareFuture:"on",spareMode:"level",rigMode:"trend",rigKind:"oil",rigBasis:"all",
      rigScope:"global",geoMode:"trend",geoScale:"level",geoPeriod:"month"});
    const fmt=v=>fmtNum(v,2);
    const pct=(v,base)=>finite(v)&&base>0?100*v/base:null;
    const pctLabel=v=>finite(v)?fmtNum(v,1)+"%":"—";
    const row=(k,v)=>`<div><dt>${k}</dt><dd>${v}</dd></div>`;
    const stat=(name,m,value,unit,body)=>`<aside class="metricBox"><header><small>${name} · ${m}</small></header>
      <strong>${value} <small>${unit}</small></strong>${body}</aside>`;
    const source=text=>`<details class="signalRules"><summary>数据来源与口径</summary><p>${text}</p></details>`;
    function layout(id,key,side,empty=""){
      return `<div class="seasonLayout"><div>${key}<div class="rplot">${empty||'<canvas id="'+id+'"></canvas>'}</div></div>${side}</div>`;
    }
    function zeroRuns(labels,values){
      const spans=[];
      values.forEach((v,i)=>{
        if(v!==0)return;
        if(i&&values[i-1]===0)spans.at(-1).end=labels[i];
        else spans.push({start:labels[i],end:labels[i]});
      });
      return spans.map(p=>p.start+(p.start===p.end?"":" 至 "+p.end)).join("、");
    }
    function spare(){
      const root=$("sparecap"),id="sparePlot";
      chart(id,null);
      const {series,today,ref,forecast,last,dates}=spareData();
      if(!ref){root.innerHTML='<p class="rnote">暂无可用剩余产能参考值。</p>';return;}
      const ratio=choices.spareMode==="ratio",oil=choices.spareMode==="price";
      const world=mapByMonth(STATE.steoMonths,STATE.steoWorldMonthly);
      const rate=m=>pct(series.get(m),world.get(m));
      const val=m=>ratio?rate(m):series.get(m);
      const usable=ratio?dates.filter(m=>m>=STATE.steoMonths?.[0]&&m<=STATE.steoMonths?.at(-1)):dates;
      const historyEnd=ref<forecast?ref:shift(forecast,-1);
      const through=choices.spareFuture==="history"?historyEnd:ref;
      const labels=trim(usable,choices.spareFuture==="off"?ref:historyEnd).filter(m=>choices.spareFuture==="on"||m<=through);
      const values=labels.map(m=>val(m)??null),current=series.get(ref);
      const prices=STATE.brentMonthly||{};
      const price=labels.map(m=>m<=today?prices[m]??null:null);
      const history=usable.filter(m=>m<forecast&&m<today);
      const sample=history.map(val).filter(finite),average=mean(sample);
      const corr=n=>{
        const ms=history.slice(-n);
        if(ms.length!==n||ms.some(m=>!finite(series.get(m))||!finite(prices[m])))return "—";
        const x=ms.map(m=>series.get(m)),y=ms.map(m=>prices[m]);
        return Math.min(Math.max(...x)-Math.min(...x),Math.max(...y)-Math.min(...y))<1e-8?"—":fmt(pearson(x,y));
      };
      const trend=labels.map(m=>m>=forecast?orange:blue);
      const suffix=ratio?"%":" 百万桶/日",runs=zeroRuns(labels,values);
      const datasets=[ratio?{label:"供给缓冲率",data:values,pointBackgroundColor:trend,pointBorderColor:trend,
        segment:{borderColor:c=>trend[c.p1DataIndex],borderDash:c=>labels[c.p1DataIndex]>=forecast?[5,4]:[]}}:
        {type:"bar",label:"剩余产能",data:values,backgroundColor:trend,order:2}];
      const keys=["历史参考","预测参考","零值"],palette=[blue,orange,"#bd4b4b"];
      const scales={y:{min:0,suggestedMax:ratio?1:4.4,title:{display:true,text:ratio?"全球供给缓冲率 (%)":"百万桶/日"}}};
      const risk=buffer();
      if(oil){
        keys.push("Brent 月均价（右轴）");palette.push(purple);
        datasets.push({label:"Brent",data:price,yAxisID:"price",color:purple,pointBackgroundColor:labels.map(m=>m===today?"white":purple),
          pointRadius:labels.map(m=>m===today?4:1)});
        scales.price={position:"right",grid:{display:false},title:{display:true,text:"美元/桶"}};
      }
      const lines=ratio?[average]:oil?[threshold]:[1,threshold,4];
      if(lines.every(finite)){
        lines.forEach((v,i)=>datasets.push({label:ratio?"历史均值":"参考线",data:labels.map(()=>v),
          borderWidth:1.2,borderDash:[5,4],pointRadius:0,color:v===threshold&&!ratio?"#bc5050":teal}));
        if(!ratio&&!oil){keys.push("分区线 1 / 4");palette.push(teal);}
        keys.push(ratio?"历史均值 "+fmt(average)+"%":"缓冲参考线 "+threshold);palette.push(ratio?teal:"#bc5050");
      }
      const low={id:"lowBand",beforeDraw({ctx,chartArea:a,scales:{y}}){
        ctx.save();ctx.fillStyle="#fbe9e999";ctx.fillRect(a.left,y.getPixelForValue(threshold),a.width,a.bottom-y.getPixelForValue(threshold));ctx.restore();
      }};
      const plugins=[boundary(labels,forecast,"预测参考"),zeroes];
      if(!ratio)plugins.unshift(low);
      const change=n=>delta(difference(current,series.get(shift(ref,-n))),3);
      const extra=oil?row("12 个月相关",corr(12))+row("36 个月相关",corr(36)):
        row("历史均值",fmt(average)+(ratio?"%":""))+row("历史分位",pctLabel(rank(val(ref),sample)));
      const side=stat(ratio?"全球供给缓冲率":"OPEC 剩余产能",ref,fmt(val(ref)),ratio?"%":"百万桶/日",
        `<dl>${row("月变化",change(1))}${row("近 3 个月",change(3))}${row("同比变化",change(12))}
          ${ratio?row("剩余产能",fmt(current)):row("缓冲率",pctLabel(rate(ref)))}${extra}</dl>
        <div class="excess">${last>ref?"远期 "+last:"远期未覆盖"}<b>${last>ref?fmt(val(last))+(ratio?"%":""):"—"}</b></div>
        ${bufferPanel(risk)}`);
      const empty=values.some(finite)?"":"当前区间没有同月可比数据。";
      root.innerHTML=`<section class="card study supplyStudy"><div class="card-hd"><h3>OPEC 有效剩余产能 <small>EIA STEO · 参考月 ${ref}</small></h3>
        <div class="prodSwitch">${controls("spareFuture",[["history","仅历史"],["off","至参考月"],["on","含预测"]])}
        ${controls("spareMode",[["level","产能趋势"],["ratio","全球供给缓冲率"],["price","油价对照"]])}</div></div>
        ${layout(id,legend(keys,palette),side,empty)}
        <p class="rnote">口径变更 · 全段采用 OPEC 官方总量 COPS_OPEC。旧版仅计中东，已发布评分与历史研判保留原口径。</p>
        <p class="rnote">${runs?"红点为零值（"+runs+"），缺失留空。":""}按 STEO 全球产量自 ${forecast} 标示预测参考区。${oil&&labels.includes(today)&&finite(prices[today])?today+" Brent 为空心点，按月内已采集价格计算。":""}${oil&&STATE.meta?.brentMonthly?.count?" 月内 "+STATE.meta.brentMonthly.count+" 个报价日，截至 "+STATE.meta.brentMonthly.through+"。":""}
        ${oil?Object.keys(STATE.meta?.brentMonthly?.conflicts||{}).filter(m=>labels.includes(m)).map(m=>m+" 月表与接口有差异，沿用已核验月值。").join(""):""}</p>
        ${source("EIA STEO · Table 3d · COPS_OPEC 为 OPEC 合计（中东及其他地区）。预测分界沿用月报历史截止次月。参考月为行情月及以前最近可用值，可能为预测。历史统计仅含分界前已完成月份。缓冲率分母为 COPR_WORLD。Brent 已结束月份采用 EIA 月频数据，来源冲突时保留已核验月表值。未完月仅平均实际报价，不填充休市日。相关系数只用已完成历史月份，缺样本或无波动时留空。风险分区按低于 1、1 至不足 2、2 至不足 4、4 及以上划分。剩余产能仅计入供给维度，使用预测期前的有效观测。连续月份截至参考月，缺值中断。恢复与远期按参考月后序列估算，产能及变化量单位均为百万桶/日。")}</section>`;
      bind(root,spare);
      if(!empty)plot(id,labels,datasets,{plugins,scales,title:i=>labels[i]+(labels[i]>=forecast?" · 预测参考":"")+(oil&&labels[i]===today?" · 月内均价":""),
        tip:c=>c.dataset.label==="参考线"?null:c.dataset.label+"　"+fmt(c.raw)+(c.dataset.yAxisID==="price"?" 美元/桶":suffix)});
    }
    const kinds={total:"全球合计",oil:"石油钻井",gas:"天然气钻井",other:"其他钻井"};
    const regionNames={"UNITED STATES":"美国","CANADA":"加拿大","Middle East":"中东","Latin America":"拉丁美洲","Europe":"欧洲","Africa":"非洲","Asia-Pacific":"亚太"};
    const countryNames={
      "ALGERIA": "阿尔及利亚",
      "ANGOLA": "安哥拉",
      "ARGENTINA": "阿根廷",
      "AUSTRALIA": "澳大利亚",
      "AUSTRIA": "奥地利",
      "BAHRAIN": "巴林",
      "BANGLADESH": "孟加拉国",
      "BENIN": "贝宁",
      "BOLIVIA": "玻利维亚",
      "BRAZIL": "巴西",
      "BRUNEI DARUSSALAM": "文莱",
      "CAMEROON": "喀麦隆",
      "CANADA": "加拿大",
      "CHAD": "乍得",
      "CHILE": "智利",
      "CHINA OFFSHORE": "中国海上",
      "COLOMBIA": "哥伦比亚",
      "CONGO": "刚果（布）",
      "CONGO, THE DEMOCRATIC REPUBLIC OF THE": "刚果（金）",
      "CROATIA": "克罗地亚",
      "CYPRUS": "塞浦路斯",
      "CZECH REPUBLIC": "捷克",
      "DENMARK": "丹麦",
      "DJIBOUTI": "吉布提",
      "ECUADOR": "厄瓜多尔",
      "EGYPT": "埃及",
      "EQUATORIAL GUINEA": "赤道几内亚",
      "ETHIOPIA": "埃塞俄比亚",
      "FRANCE": "法国",
      "GABON": "加蓬",
      "GERMANY": "德国",
      "GHANA": "加纳",
      "GUYANA": "圭亚那",
      "HUNGARY": "匈牙利",
      "INDIA": "印度",
      "INDONESIA": "印度尼西亚",
      "IRAQ": "伊拉克",
      "ISRAEL": "以色列",
      "ITALY": "意大利",
      "IVORY COAST - COTE D'IVOIRE": "科特迪瓦",
      "JAPAN": "日本",
      "KENYA": "肯尼亚",
      "KUWAIT": "科威特",
      "LIBYA": "利比亚",
      "MALAYSIA": "马来西亚",
      "MEXICO": "墨西哥",
      "MOZAMBIQUE": "莫桑比克",
      "MYANMAR (BURMA)": "缅甸",
      "NAMIBIA": "纳米比亚",
      "NETHERLANDS": "荷兰",
      "NEW ZEALAND": "新西兰",
      "NIGER": "尼日尔",
      "NIGERIA": "尼日利亚",
      "NORWAY": "挪威",
      "OMAN": "阿曼",
      "PAKISTAN": "巴基斯坦",
      "PAPUA NEW GUINEA": "巴布亚新几内亚",
      "PERU": "秘鲁",
      "PHILIPPINES": "菲律宾",
      "POLAND": "波兰",
      "QATAR": "卡塔尔",
      "ROMANIA": "罗马尼亚",
      "SAN TOME PRINCIPE": "圣多美和普林西比",
      "SAUDI ARABIA": "沙特",
      "SERBIA AND MONTENEGRO": "塞尔维亚和黑山",
      "SOMALIA": "索马里",
      "SPAIN": "西班牙",
      "SURINAME": "苏里南",
      "SWITZERLAND": "瑞士",
      "TAIWAN": "台湾地区",
      "TANZANIA": "坦桑尼亚",
      "THAILAND": "泰国",
      "TRINIDAD AND TOBAGO": "特立尼达和多巴哥",
      "TUNISIA": "突尼斯",
      "TURKEY": "土耳其",
      "UAE - ABU DHABI": "阿联酋 · 阿布扎比",
      "UAE - DUBAI": "阿联酋 · 迪拜",
      "UAE - SHARJAH": "阿联酋 · 沙迦",
      "UGANDA": "乌干达",
      "UKRAINE": "乌克兰",
      "UNITED KINGDOM": "英国",
      "UNITED KINGDOM OFFSHORE": "英国海上",
      "UNITED STATES": "美国",
      "VENEZUELA": "委内瑞拉",
      "VIETNAM": "越南",
      "ZIMBABWE": "津巴布韦"
    };
    function rigData(s=STATE){
      const d=s.rigDetail?.months?.at(-1)===s.rigMonths?.at(-1)?s.rigDetail:null,all=mapByMonth(s.rigMonths,s.rigWorld);
      const dates=[...all.keys()].sort();
      const buckets=new Map(),countries=[];
      if(d)for(const c of d.countries){
        const region=regionNames[c.region]||esc(c.region);
        if(!buckets.has(region))buckets.set(region,[]);
        const item={name:countryNames[c.name]||esc(c.name),region,values:c.values};
        buckets.get(region).push(item);countries.push(item);
      }
      function series(kind,group=countries,basis=choices.rigBasis){
        const active=basis==="active";
        const result=kind==="total"&&!active&&group===countries?new Map(all):new Map();
        if(!d||active&&!d.status)return result;
        const index=["oil","gas","other"].indexOf(kind);
        d.months.forEach((m,i)=>{
          let sum=0,found=false;
          for(const item of group){
            const vals=item.values[i];
            if(!vals)continue;
            found=true;
            for(let j=0;j<3;j++)if(index<0||j===index)sum+=vals[j]-(active?vals[j+3]:0);
          }
          if(found)result.set(m,Math.round(sum*10000)/10000);
        });
        return result;
      }
      return {d,dates,buckets,countries,series};
    }
    const basisButtons=d=>d?.status?controls("rigBasis",[["all","官方合计"],["active","仅 Active"]]):"";
    const rigSource=d=>source("Baker Hughes · Worldwide Rig Count，台数为月均值。"+(d?
      "分项使用同一期 WW Monthly 明细（"+d.months[0]+" 至 "+d.months.at(-1)+"），按原精度汇总。"+(d.status?"仅 Active 排除 Operating Rigs，不回填更早月份。":"此期无状态字段。"):"未找到与全球合计匹配的本地月报，暂仅展示全球总量。")+rigNote+rigRules);
    function average(series,m,n){
      const arr=Array.from({length:n},(_,j)=>series.get(shift(m,-j)));
      return comparable(m,shift(m,1-n))&&arr.every(finite)?mean(arr):null;
    }
    const changePct=(map,m,n)=>delta(pct(move(map,m,n),map.get(shift(m,-n))),2,"%");
    function rigStats(data,map,m,kind){
      const basis=choices.rigMode==="long"?"all":choices.rigBasis;
      const v=map.get(m),oil=data.series("oil",data.countries,basis),total=data.series("total",data.countries,basis);
      const dir=Math.sign(move(map,m)||0);
      let run=0;
      if(dir)while(Math.sign(move(map,shift(m,-run)))===dir)run++;
      return stat(kinds[kind],m,fmt(v),"台",
        `<dl>${row("月变化",delta(move(map,m),2))}${row("环比",changePct(map,m,1))}
        ${row("同比",changePct(map,m,12))}${row("石油占比",pctLabel(pct(oil.get(m),total.get(m))))}
        ${row("3 个月均值",fmt(average(map,m,3)))}${row("6 个月均值",fmt(average(map,m,6)))}</dl>
        <div class="excess">${dir>0?"连续增加":dir<0?"连续减少":"本月变化"}<b>${run?run+" 个月":finite(move(map,m))?"持平":"—"}</b></div>
        ${rigPanel(data,map,m,kind,basis)}`);
    }
    let zoom=null;
    function activity(){
      const root=$("rigActivity"),id="rigPlot",data=rigData(),{d}=data;
      chart(id,null);
      if(!d)Object.assign(choices,{rigKind:"total",rigBasis:"all"});
      if(!d?.status)choices.rigBasis="all";
      const long=choices.rigMode==="long",mix=choices.rigMode==="mix";
      const kind=long||mix?"total":choices.rigKind;
      const series=data.series(kind,data.countries,long?"all":choices.rigBasis);
      const keys=[...series.keys()].sort(),end=keys.at(-1);
      if(!end){root.innerHTML='<p class="rnote">暂无可用钻井数据。</p>';return;}
      const full=calendar(keys[0],end);
      let labels=trim(mix?d.months:full),toolbar="",sets=[],leg="",scales={},plugins=[];
      if(long){
        const [a,b]=zoom&&zoom[1]<full.length?zoom:[Math.max(0,full.length-120),full.length-1];
        labels=full.slice(a,b+1);
        toolbar=`<div class="longControls"><button data-zoom="all">全部历史</button><button data-zoom="recent">近十年</button>
          <label>起点 <input type="range" aria-label="起始月份" min="0" max="${full.length-1}" value="${a}"></label>
          <label>终点 <input type="range" aria-label="结束月份" min="0" max="${full.length-1}" value="${b}"></label>
          <b>${labels[0]} 至 ${labels.at(-1)}</b></div>`;
      }
      const m=labels.at(-1),values=labels.map(date=>series.get(date)??null);
      const splitLine={borderColor:c=>labels[c.p1DataIndex]===split?"transparent":blue};
      if(mix){
        const types=["oil","gas","other"];
        sets=types.map((key,i)=>{
          const part=data.series(key);
          return {label:kinds[key],data:labels.map(date=>part.get(date)??null),stack:"total",
            ...(labels.length===1?{type:"bar",maxBarThickness:90}:{fill:i?"-1":"origin",backgroundColor:colors[i]+"66",pointRadius:0})};
        });
        scales.y={stacked:true,beginAtZero:true};
        leg=legend(types.map(k=>kinds[k]));
      }else{
        sets=[{label:kinds[kind],data:values,segment:splitLine}];
        leg=legend(["全球合计 · 官方口径"]);
        if(!long){
          const changes=labels.map(date=>move(series,date));
          const limit=Math.max(1,...changes.filter(finite).map(Math.abs))*1.15;
          sets.push({label:"3 个月均值",data:labels.map(date=>average(series,date,3)),borderDash:[5,4],color:colors[2]},
            {type:"bar",label:"月变化",data:changes,order:2,yAxisID:"change",backgroundColor:barColors(changes)});
          scales.change={position:"right",min:-limit,max:limit,grid:{display:false},ticks:{maxTicksLimit:7,callback:v=>delta(v,1)}};
          leg=legend([kinds[kind]+"（左轴）","3 个月均值","增加（右轴）","减少（右轴）"],[blue,colors[2],gain,loss]);
        }
        plugins.push(boundary(labels,split,"口径调整",false));
      }
      root.innerHTML=`<div class="card-hd"><h3>全球钻井活动与区域分析 <small>Baker Hughes · 月均台数　截至 ${end}</small></h3>
        ${!long&&!mix&&d?controls("rigKind",Object.entries(kinds)):""}</div>
        <div class="weeklyControls">${scopeTabs(d)}${controls("rigMode",[["trend","历史趋势与月变化"],...(d?[["mix","钻井结构"]]:[]),["long","长周期分析"]])}${long?"":basisButtons(d)}</div>
        ${toolbar}${layout(id,leg,rigStats(data,series,m,kind))}
        <p class="rnote">${long?"全球合计全历史单独缩放。":(labels[0]===m?m:labels[0]+" 至 "+m)+"　·　"}${rigNote}</p>${rigSource(d)}`;
      bind(root,rigs);
      root.querySelectorAll("[data-zoom]").forEach(b=>b.onclick=()=>{zoom=b.dataset.zoom==="all"?[0,full.length-1]:null;activity();});
      const sliders=[...root.querySelectorAll("input")];
      sliders.forEach(el=>el.onchange=()=>{zoom=sliders.map(e=>Number(e.value)).sort((a,b)=>a-b);activity();});
      plot(id,labels,sets,{plugins,scales,suffix:" 台"});
    }
    let selected=null,region="中东",focusMonth=null;
    const option=(v,name,current)=>`<option value="${v}"${v===current?" selected":""}>${name}</option>`;
    function geography(){
      const root=$("rigActivity"),id="regionPlot",data=rigData(),{d,buckets}=data;
      chart(id,null);
      if(!d){root.innerHTML='<h3>全球钻井区域分析</h3><p class="rnote">未找到匹配当前期次的本地明细。</p>';return;}
      const names=[...buckets.keys()].sort((a,b)=>Object.values(regionNames).indexOf(a)-Object.values(regionNames).indexOf(b));
      if(!buckets.has(region))region=names[0];
      const active=(selected??names).filter(n=>names.includes(n)),kind=choices.rigKind;
      const trend=choices.geoMode==="trend",country=choices.geoMode==="country",index=choices.geoScale==="index";
      const months=trim(d.months),m=trend?months.at(-1):months.includes(focusMonth)?focusMonth:months.at(-1);
      const n=trend||choices.geoPeriod==="month"?1:12,before=shift(m,-n);
      const changes=n===1?"环比":"同比";
      const areas=names.map(name=>({name,series:data.series(kind,buckets.get(name))}));
      const rows=(country?buckets.get(region).map(c=>({name:c.name,series:data.series(kind,[c])})):areas)
        .map(({name,series})=>({name,series,v:series.get(m),prev:series.get(before),diff:move(series,m,n)}));
      const total=data.series(kind,country?buckets.get(region):data.countries);
      let labels=months,sets=[],toolbar="",leg="",empty="",scales={},horizontal=false,table="";
      if(trend){
        toolbar=`<div class="choices countryPick">${names.map((name,i)=>`<button data-region="${i}" aria-pressed="${active.includes(name)}">${name}</button>`).join("")}
          <button data-preset="all">全选</button><button data-preset="none">清空</button></div>
          ${controls("geoScale",[["level","平台数"],["index","基期 100"]])}`;
        const base=months.length===1?shift(m,-1):months[0];
        sets=areas.filter(r=>active.includes(r.name)).map(({name,series})=>({label:name,color:prodColors[names.indexOf(name)],
          data:months.map(date=>index?pct(series.get(date),series.get(base)):series.get(date)??null)}));
        leg=legend(sets.map(s=>s.label),sets.map(s=>s.color));
        if(!sets.length)empty="请选择至少一个地区。";
        else if(!sets.some(s=>s.data.some(finite)))empty="基期无有效数据，请切换至平台数。";
        else if(months.length===1){
          labels=sets.map(s=>s.label);horizontal=true;
          sets=[{type:"bar",label:index?"指数":"平台数",data:sets.map(s=>s.data[0]),backgroundColor:sets.map(s=>s.color),maxBarThickness:22}];
        }
      }else{
        toolbar=`<div class="geoSelect"><label>比较月份 <select aria-label="钻井比较月份" id="geoDate">${months.slice().reverse().map(x=>option(x,x,m)).join("")}</select></label>
        ${country?'<label>地区 <select aria-label="钻井地区" id="geoArea">'+names.map(x=>option(x,x,region)).join("")+'</select></label>':""}
        <small>对比 ${before}</small></div>${controls("geoPeriod",[["month","环比"],["year","同比"]])}`;
        rows.sort((a,b)=>(b.diff??-Infinity)-(a.diff??-Infinity)||(b.v??0)-(a.v??0));
        if(country){
          table=`<div class="geoTable"><table><thead><tr><th>国家 / 地区</th><th>${m}</th><th>${before}</th><th>${changes}变化</th><th>${changes}增速</th><th>区域占比</th></tr></thead>
            <tbody>${rows.map(r=>`<tr><td>${r.name}</td><td>${fmt(r.v)}</td><td>${fmt(r.prev)}</td><td>${delta(r.diff,2)}</td><td>${changePct(r.series,m,n)}</td><td>${pctLabel(pct(r.v,total.get(m)))}</td></tr>`).join("")}</tbody></table></div>`;
        }else{
          horizontal=true;
          const diffs=rows.map(r=>r.diff);
          labels=rows.map(r=>r.name);
          sets=[{label:changes+"变化",type:"bar",data:diffs,backgroundColor:barColors(diffs),maxBarThickness:22}];
          leg=legend(["增加","减少"],[gain,loss]);
          if(!diffs.some(finite))empty="缺少可比月份，请调整月份或切换比较方式。";
        }
      }
      if(horizontal)scales={x:{beginAtZero:true,grace:"14%",ticks:{maxTicksLimit:7}},y:{ticks:{autoSkip:false},grid:{display:false}}};
      const valid=rows.filter(r=>finite(r.diff)),up=valid.filter(r=>r.diff>0).length,down=valid.filter(r=>r.diff<0).length;
      const leader=rows.filter(r=>finite(r.v)).sort((a,b)=>b.v-a.v)[0];
      const side=stat((country?region:"全球")+" · "+kinds[kind],m,fmt(total.get(m)),"台",
        `<dl>${row("月变化",delta(move(total,m),2))}${row("同比变化",delta(move(total,m,12),2))}
        ${row("环比",changePct(total,m,1))}${row("同比",changePct(total,m,12))}</dl>
        <div class="excess">${leader?.name||"—"}<b>${pctLabel(pct(leader?.v,total.get(m)))}</b></div>
        <p>${country?"区域内":"全球"}平台数最多的${country?"国家或地区":"地区"}及其占比。</p>
        <p>${changes}可比 ${valid.length} 项，增加 ${up} 项，减少 ${down} 项。</p>
        ${regionalReadout(rows,move(total,m,n),changes,kind)}`);
      root.innerHTML=`<div class="card-hd"><h3>全球钻井活动与区域分析 <small>Baker Hughes · 月均台数　截至 ${d.months.at(-1)}</small></h3>
        ${controls("rigKind",Object.entries(kinds))}</div>
        <div class="weeklyControls">${scopeTabs(d)}${controls("geoMode",[["trend","地区趋势"],["changes","区域增减贡献"],["country","国家明细"]])}${basisButtons(d)}</div>
        <div class="prodTools">${toolbar}</div>
        ${country?'<div class="seasonLayout"><div>'+table+'</div>'+side+'</div>':layout(id,leg,side,empty)}
        <p class="rnote">${trend&&index?(months.length===1?"上月":"窗口首月")+"为 100，基期为零或缺失时不展示指数。":""}右侧汇总不随曲线筛选改变。北美拆分为美国与加拿大。明细自 ${d.months[0]} 起，缺失用 — 表示。</p>${rigSource(d)}`;
      bind(root,rigs);
      root.querySelectorAll("[data-region],[data-preset]").forEach(b=>b.onclick=()=>{
        const name=names[b.dataset.region];
        selected=b.dataset.preset?(b.dataset.preset==="all"?names:[]):active.includes(name)?active.filter(v=>v!==name):[...active,name];
        geography();
      });
      if(!trend)$("geoDate").onchange=e=>{focusMonth=e.target.value;geography();};
      if(country)$("geoArea").onchange=e=>{region=e.target.value;geography();};
      if(!country&&!empty)plot(id,labels,sets,{horizontal,scales,plugins:horizontal?[barLabels]:[],suffix:trend&&index?"":" 台"});
    }
    const barLabels={id:"regionalValues",afterDatasetsDraw(c){
      const {ctx,chartArea}=c;
      ctx.save();ctx.font="11px "+Chart.defaults.font.family;ctx.textBaseline="middle";ctx.fillStyle="#334155";
      c.getDatasetMeta(0).data.forEach((bar,i)=>{
        const v=c.data.datasets[0].data[i];if(!finite(v))return;
        const text=choices.geoMode==="trend"?fmt(v):delta(v,2);
        const room=ctx.measureText(text).width+8;
        const right=v>=0?bar.x+room<chartArea.right:bar.x-room<chartArea.left;
        ctx.textAlign=right?"left":"right";ctx.fillText(text,bar.x+(right?5:-5),bar.y);
      });
      ctx.restore();
    }};
    const scopeTabs=d=>d?controls("rigScope",[["global","全球"],["region","区域与国家"]]):"";
    function rigs(){
      if(!rigData().d)choices.rigScope="global";
      const regional=choices.rigScope==="region";
      chart(regional?"rigPlot":"regionPlot",null);
      if(regional)geography();else activity();
    }
    function render(){
      $("lead").innerHTML='<section id="rigActivity" class="card study supplyStudy"></section>';
      spare();rigs();overview();
    }
    return {render,spareData,move,rigData,average,buffer,momentum,synthesis,rigGrade,riskLabel};
  })();
