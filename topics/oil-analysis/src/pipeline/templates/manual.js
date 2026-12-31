(()=>{
  const by=id=>document.getElementById(id),button=by("checkWeek"),line=by("weekProgress");
  const offline=location.protocol==="file:";
  let timer,busy=false,watch=false;
  const api=async(path,opts={})=>{
    const response=await fetch("/api/update/"+path,{cache:"no-store",signal:AbortSignal.timeout(8000),...opts});
    if(!response.ok&&response.status!==409)throw Error("service");
    return response.json();
  };
  function summary(r){
    const box=by("weekResult");
    box.hidden=!r.message;
    if(!r.message)return;
    by("weekTitle").textContent=[r.message,r.at?.slice(0,16).replace("T"," "),r.elapsed!=null?r.elapsed+" 秒":""].filter(Boolean).join("　·　");
    const body=by("weekBody");
    body.replaceChildren();
    if(!r.coverage)return;
    const paragraph=document.createElement("p");
    paragraph.textContent="周报 "+r.previous+" → "+r.period+"　行情 "+r.previousAsOf+" → "+r.asOf+
      "　新增 "+r.weeks.length+" 期　EIA "+r.weekly.length+" 项　日度 "+r.daily.length+
      " 组　评分冻结与八模块研判验证"+r.validation+"　修订 "+r.revisionCount+" 日　研判第 "+r.edition+" 版";
    body.append(paragraph);
    const labels={brent:"Brent",wti:"WTI",dxy:"广义美元",dff:"联邦基金利率",dgs10:"美债十年期",ovx:"OVX",brentTerm:"Brent 期限结构",gas:"汽油零售价",brentCot:"投机持仓"};
    for(const [key,v] of Object.entries(r.coverage)){
      const span=document.createElement("span");
      span.textContent=(labels[key]||key)+"　"+(v.last||"—")+"　新增 "+v.added+" 条";
      body.append(span);
    }
    const jump=document.createElement("button");
    jump.textContent="查看历史研判与变化对比 ↓";
    jump.onclick=()=>{
      const history=by("judgments");
      history.open=true;
      by("jhWeek")?.click();
      history.scrollIntoView({block:"start"});
    };
    body.append(jump);
  }
  async function poll(start=false){
    if(busy)return;
    busy=true;
    clearTimeout(timer);
    if(start){button.disabled=true;line.textContent="正在连接本地服务…"}
    try{
      let state=await api("status");
      if(start&&!state.running){
        await api("weekly",{method:"POST",headers:{"X-Oil-Token":state.token}});
        state=await api("status");
      }
      if(state.running){
        watch=true;
        line.textContent=state.phase+"…";
        button.disabled=true;
        button.textContent="更新中…";
        timer=setTimeout(poll,1400);
        return;
      }
      const r=state.result||{};
      if((watch||start)&&r.status==="success"){
        sessionStorage.setItem("oilUpdated","1");
        location.reload();
        return;
      }
      const done=sessionStorage.getItem("oilUpdated");
      sessionStorage.removeItem("oilUpdated");
      button.disabled=false;
      button.textContent=r.status==="pending"?"↻ 补采缺失数据":r.status==="failed"?"↻ 重新检查":"↻ 检查并更新周报";
      line.textContent="";
      summary(r);
      if(done||watch||start||r.status==="pending"||r.status==="failed")by("weekResult").open=true;
      watch=false;
    }catch{
      line.textContent="请使用项目中的「打开原油研究看板.command」启动本地服务";
      button.disabled=false;
      button.textContent="重新连接";
      if(watch)timer=setTimeout(poll,5000);
    }finally{busy=false}
  }
  button.onclick=()=>{
    if(offline){
      line.textContent="当前为只读文件。双击项目中的「打开原油研究看板.command」，在本地看板执行更新。";
      return;
    }
    poll(true);
  };
  if(offline)button.title="请先双击项目目录中的「打开原油研究看板.command」";
  else if(["127.0.0.1","localhost"].includes(location.hostname))poll();
  else button.hidden=true;
})();
