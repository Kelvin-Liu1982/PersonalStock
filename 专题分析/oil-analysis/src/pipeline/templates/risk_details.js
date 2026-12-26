    const riskInputs={
      commercial:["商业原油库存季节偏离","%"],oecd:["OECD 原油库存同月偏离","%"],
      world:["全球产量三个月变化","%"],spare:["OPEC 剩余产能","百万桶/日"],rigOil:["全球石油钻井半年变化","%"],
      gasUse:["汽油表观需求季节偏离","%"],gasStock:["汽油库存季节偏离","%"],
      processing:["中国日均加工同比","%"],imports:["中国日均进口同比","%"],util:["炼厂开工率季节差","百分点"],
      pmi:["中美欧 PMI 均值距 50","点"],weoRevision:["WEO 当年增长修订","百分点"],
      ovx:["OVX 水平","点"],basis:["Brent−WTI 价差","σ"],term:["Brent 近远月价差","美元/桶"],
      premiumChange:["OVX 五期变化","点"],usd:["广义美元水平 / 20期变化","σ"],
      yield10:["10 年期收益率 20 期变化","百分点"],policy:["有效联邦基金利率 60 期变化","百分点"],
      curve:["长短端利差 20 期变化","百分点"],rv:["20 期实际波动率","%"],jumps:["20 期跳变","次"],
      tail:["最大单日绝对涨跌","%"],acceleration:["短期波动正增量","百分点"]
    };
    function riskDetails(a,rows){
      const v=a.s.risk;
      const states={ok:"有效",lagged:"滞后",forecast:"预测",expired:"过期",conflict:"同源冲突",missing:"缺失",
        insufficient:"样本不足",joint:"合并月",estimate:"预估",unreleased:"未发布",invalid:"日期无效"};
      const root=$("riskItems");
      const box=$("riskRevisions"),r=SNAPSHOT.riskRevisions;
      if(box)box.innerHTML="<summary>历史评分与修订对比</summary><p>"+(STATE!==SNAPSHOT?"临时预览不纳入修订。恢复快照后可对照冻结分。":"暂无对比档案。")+"</p>";
      if(box&&r&&STATE===SNAPSHOT){
        const f=x=>finite(x)?x.toFixed(2):"—";
        const diff=(a,b)=>finite(a)&&finite(b)?(b>a?"+":"")+f(b-a):"—";
        const titles={supply:"供给",demand:"需求",geo:"地缘",macro:"宏观",other:"突发"};
        const row=t=>'<tr><td>'+esc(t.date)+'</td><td>'+esc(t.kind)+'</td><td>'+f(t.first)+'</td><td>'+f(t.revised)+
          '</td><td>'+diff(t.first,t.revised)+'</td><td>'+Object.entries(t.dims).map(([k,p])=>titles[k]+" "+diff(...p)).join("　")+'</td></tr>';
        const changed=r.inputs.map(t=>esc(riskInputs[t.id]?.[0]||t.id)+" "+esc(t.firstPeriod||"缺期")+" → "+esc(t.period||"缺期")+
          "（指标得分 "+f(t.first)+" → "+f(t.revised)+"）").join("　");
        box.innerHTML='<summary>历史评分与修订对比　'+esc(r.asOf)+'　冻结 '+f(r.first)+'　重算 '+f(r.revised)+'　差异 '+diff(r.first,r.revised)+' 分　·　'+r.changes.length+' 个日期有变化</summary>'+
          '<p>按首次发布版本保留总分与五维得分。此前未单独发布的日期采用迁移时的历史基线。重算值仅供对照，临时预览不写入档案。</p>'+
          (changed?'<p>截止日指标变化　'+changed+'</p>':'')+
          (r.changes.length?'<div class="revisionRows"><table><thead><tr><th>行情日期</th><th>冻结依据</th><th>冻结分</th><th>重算分</th><th>差值</th><th>维度得分变化</th></tr></thead><tbody>'+
            [...r.changes].reverse().map(row).join("")+'</tbody></table></div>':'<p>目前没有历史分值差异。</p>');
      }
      const opened=[...root.querySelectorAll("details[open]")].map(q=>q.dataset.dim);
      root.innerHTML=v?.dims?`<div class="card-hd"><h3>五维度风险压力与贡献分解 <small>截至 ${v.asOf} · 覆盖 ${pct(v.coverage)} · 有效 ${v.quality.used} 项 · 滞后 ${v.quality.lagged.length} 项</small></h3><small>展开查看评分依据 · 点击方向进入专题</small></div>
        <div class="rvDim rvTitle"><span>维度</span><span>得分 / 100</span><span>较上期</span><span>权重</span><span>贡献分</span><span>有效指标</span><span>覆盖率</span><span>独立方向 · 不计分</span></div>`+
        rows.map(({key:k,change})=>{
          const d=v.dims[k],active=d.items.filter(t=>t.used),t=a.signals[k];
          const label=!t?"数据不足":k==="supply"?"短期 · "+t.label:k==="demand"?t.label:
            (t.side>0?"偏多":t.side<0?"偏空":"待确认")+(k==="other"&&t.side?"观察":"")+" · "+t.label;
          return `<details data-dim="${k}" ${opened.includes(k)?"open":""}><summary class="rvDim">
            <b>${DIMS[k].name}</b><span class="meter"><i style="--w:${d.score??0}%;--t:${riskLevel(d.score)[1]}"></i><button class="riskLink" data-risk-open="${k}" title="查看${DIMS[k].name}评分趋势">${fmt(d.score)}</button></span><span>${delta(change)}</span><span>${d.weight}%</span><span>${fmt(d.contribution)}</span>
            <span>${active.length} / ${d.items.length}</span><span>${pct(d.coverage)}</span><button class="directionLink" data-tab="${k}">${badge({side:t?.side,label})} ›</button></summary>
            <table><thead><tr>${["指标","观测期","可用日","状态","评分输入","子项得分","维度内权重","有效总权重","贡献分"].map(x=>"<th>"+x+"</th>").join("")}</tr></thead>
            <tbody>${d.items.map(t=>{
              const [name,u]=riskInputs[t.id]||[t.id,""];
              const value=finite(t.value)?fmt(t.value,t.id==="jumps"?0:2)+" "+u+(t.id==="usd"?" / "+pct(t.change20):""):"—";
              return `<tr><td><button class="riskLink" data-input="${t.id}" data-source="${k}">${esc(name)} ›</button></td><td>${esc(t.period||"—")}</td>
                <td>${esc(t.available||"—")}${t.estimated?" *":""}</td><td class="${t.status==="ok"?"":"rvWarn"}">${states[t.status]||"待核验"}</td>
                <td>${value}</td><td>${fmt(t.score)}</td><td>${t.weight}%</td><td>${fmt(t.effectiveWeight)}%</td>
                <td>${t.used&&finite(d.score)?fmt(t.score*t.effectiveWeight/100):"—"}</td></tr>`;
            }).join("")}</tbody></table></details>`;
        }).join("")+`<p class="rnote">* 为估算可用日。滞后项在有效期内仍参与计算。过期、缺失或冲突项剔除后，仅在本维度内重新分配权重。各维度覆盖须达到 50%，且总覆盖达到 80%，才计算综合分。</p>`:"暂无评分明细";
      root.querySelectorAll("[data-input]").forEach(b=>b.onclick=()=>{
        const {input,source}=b.dataset;
        visit(source,...sources[input]);
      });
      root.querySelectorAll("[data-tab]").forEach(b=>b.onclick=e=>{e.preventDefault();switchTab(b.dataset.tab)});
    }
