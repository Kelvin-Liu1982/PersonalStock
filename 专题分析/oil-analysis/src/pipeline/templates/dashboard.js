
const SNAPSHOT = __DATA__;
/* 评分 / 预警模型的常量表：由 build_html.py 从 src/config.py + src/score/* 序列化注入。
   页面实时重算（computeDerived）必须复用与 Python 产线完全相同的数值，
   否则同一份数据在「离线快照」与「实时拉取」两种模式下会给出不同分数。
   ⚠️ 禁止在这里或 computeDerived 里再硬编码阈值 —— 一律走 CONST。 */
const CONST = __CONST__;
/* API Key：由 build_html.py 注入（本地免输入，不再显示在界面上）。
   ⚠️ 会随产物一起发布 —— 产物仅限本地/内网使用；若要公开部署，
   必须先改走服务端代理并删除本常量，否则 view-source 即可拿到 Key。 */
const API_KEYS = { fred: "__FRED_KEY__", eia: "__EIA_KEY__" };
/* EIA 周度石油周报序列 id 表：由 build_html.py 从 src/fetch/supply/eia_weekly.py 注入。
   ⚠️ 这里**不再手抄第二份 id 表** —— 抓取侧（python）/ 快照侧 / 实时拉取侧必须同源。
   2026-10-07 的故障就是前端手抄表漏了 `spr`：首屏读快照正常，点「拉取实时」后
   STATE.eia.spr 不存在，该图渲染成空画布「图没了」。新增序列只改 python 的 EIA_SERIES，
   本常量与静态校验 tools/check_eia_series.js 会自动跟上。
   ids: {name: series_id}；million: 原始单位为千桶、需要 /1000 的序列名。 */
const EIA_SERIES = __EIA_SERIES__;
const EIA_MILLION = new Set(EIA_SERIES.million || []);
/* EIA **日度**油价 id 表：由 build_html.py 从 src/fetch/prices.py 注入（2026-10-08 新增）。
   ⚠️ 刻意与上面的 EIA_SERIES（周度）**分成两张表**，不是一个疏漏而是必须的隔离：
   fetchEIA() 用 EIA_SERIES.ids 的 period 并集生成「周轴」weekly / eiaDates，
   一旦把日度价格混进那张表，周轴会从约 2296 个周点膨胀到几千个日点，
   所有周度图的 x 轴会整片塌掉。日度价格只做日轴对齐，绝不参与周轴并集。
   同理 loadLive 的价格通道走 /api/eia 拿这一张表，而周度库存仍走 EIA_SERIES。
   ids: {name: series_id}；fallback: EIA 不可用时回落的 FRED 序列 id。 */
const EIA_PRICE_IDS = __EIA_PRICE_IDS__;
let STATE = SNAPSHOT;
let RANGE = STATE.dates.length;            // 默认近1年
let periodMonths=12;
let currentTab="overview";
const charts = {};
const ecCharts = {};        // ECharts 实例（实验图：制造业 PMI）；与 Chart.js 实例分开管理
// ECharts 不会自动跟随容器尺寸变化（Chart.js 靠 responsive:true 内部处理），需显式 resize
window.addEventListener("resize", function(){
  Object.keys(ecCharts).forEach(function(k){
    const c = ecCharts[k];
    try { if(c && !c.isDisposed()) c.resize(); } catch(e) { /* 面板未渲染时忽略 */ }
  });
});

/* ===== 全局图表视觉规范（一次性统一坐标轴 / 图例 / 提示框 / 动效） ===== */
if(window.Chart){
  Chart.defaults.responsive=true;
  Chart.defaults.maintainAspectRatio=false;
  Chart.defaults.font.family='-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
  Chart.defaults.font.size=12;
  Chart.defaults.color='#64748b';
  // 注意：animation / interaction 不能整体替换（会破坏 Chart.js v4 内部 descriptor → this._fn is not a function），
  // 必须逐属性赋值以保留内部脚本化描述符。
  Chart.defaults.animation.duration=280;
  Chart.defaults.animation.easing='easeOutQuart';
  Chart.defaults.interaction.mode='index';
  Chart.defaults.interaction.intersect=false;
  // 坐标轴：去外框、淡网格、水平刻度
  Chart.defaults.scale.grid.color='#eef2f7';
  Chart.defaults.scale.grid.drawTicks=false;
  Chart.defaults.scale.grid.tickColor='#eef2f7';
  Chart.defaults.scale.border.display=false;
  Chart.defaults.scale.ticks.color='#62758a';
  Chart.defaults.scale.ticks.font={size:11};
  Chart.defaults.scale.ticks.maxRotation=0;
  Chart.defaults.scale.ticks.autoSkip=true;
  Chart.defaults.scale.ticks.maxTicksLimit=10;
  // 图例：点状标记 + 紧凑
  Chart.defaults.plugins.legend.labels.usePointStyle=true;
  Chart.defaults.plugins.legend.labels.boxWidth=8;
  Chart.defaults.plugins.legend.labels.boxHeight=8;
  Chart.defaults.plugins.legend.labels.color='#334155';
  Chart.defaults.plugins.legend.labels.padding=14;
  Chart.defaults.plugins.legend.labels.font={size:11.5,weight:'600'};
  // 提示框：深色圆角 + 点状
  Chart.defaults.plugins.tooltip.backgroundColor='rgba(15,23,42,.92)';
  Chart.defaults.plugins.tooltip.titleColor='#f8fafc';
  Chart.defaults.plugins.tooltip.bodyColor='#e2e8f0';
  Chart.defaults.plugins.tooltip.borderColor='rgba(255,255,255,.14)';
  Chart.defaults.plugins.tooltip.borderWidth=1;
  Chart.defaults.plugins.tooltip.cornerRadius=10;
  Chart.defaults.plugins.tooltip.padding=11;
  Chart.defaults.plugins.tooltip.boxPadding=6;
  Chart.defaults.plugins.tooltip.usePointStyle=true;
  Chart.defaults.plugins.tooltip.titleFont={size:12.5,weight:'700'};
  Chart.defaults.plugins.tooltip.bodyFont={size:12};
}

/* ---------- 水位型序列：轴起点标注插件（review 第 4 条，方案 B） ----------
   背景：库存 / 产量这类「存量水位」序列的波动幅度远小于绝对量级，纵轴常从非 0
   起点（如库欣 400、SPR 280、OECD 1200）。此时若再把曲线下方填成面积，读者会把
   「色块大小」误读成「囤了多少」——而面积在非 0 基线下本就没有量的含义。
   处理：① 去掉这类图的 fill；② 在图内把轴起点画出来并注明「非 0」。
   用法：图表配置里加 `level:true`，渲染器据此关掉 fill 并置 `plugins.baseNote.on`。
   插件只在 y.min > 0 时绘制，故 OPEC 产量 / 剩余产能（本就 0 基线）天然跳过。 */
Chart.register({
  id:"baseNote",
  beforeDatasetsDraw:function(chart){
    const o=chart.options.plugins&&chart.options.plugins.baseNote;
    if(!o||!o.on) return;
    const area=chart.chartArea;
    if(!area) return;
    const ctx=chart.ctx;
    ctx.save();
    ctx.font='10px '+(Chart.defaults.font.family||'sans-serif');
    // 遍历所有 value 轴：双轴图（如 OECD 库存）左右各画一条基线并分别标注，
    // 标签文案按轴位置区分「轴起点 / 右轴起点」，右轴的靠右对齐避免与左轴标签重叠。
    Object.keys(chart.scales).forEach(function(id){
      const sc=chart.scales[id];
      // ⚠️ Chart.js v4 的 scale 实例**没有 .type 属性**（别用 sc.type!=="value" 判断，
      // 会把所有轴都跳过、标注整个不显示）；改用 position 判断值轴。
      if(!sc || (sc.position!=="left" && sc.position!=="right") || !(sc.min>0)) return;
      const yy=sc.getPixelForValue(sc.min);
      if(yy<area.top-1 || yy>area.bottom+1) return;
      ctx.setLineDash([4,3]); ctx.lineWidth=1;
      ctx.strokeStyle=o.color||'#94a3b8';
      ctx.beginPath(); ctx.moveTo(area.left,yy); ctx.lineTo(area.right,yy); ctx.stroke();
      ctx.setLineDash([]);
      const right=(sc.position==="right");
      const label=(right?"右轴起点 ":"轴起点 ")+Math.round(sc.min)+"（非 0）";
      const tw=ctx.measureText(label).width;
      ctx.fillStyle=o.bg||'rgba(255,255,255,.88)';
      ctx.fillRect(right?area.right-tw-8:area.left+2, yy-15, tw+6, 13);
      ctx.fillStyle=o.color||'#94a3b8';
      ctx.textBaseline='bottom'; ctx.textAlign=right?"right":"left";
      ctx.fillText(label, right?area.right-5:area.left+5, yy-3);
    });
    ctx.restore();
  }
});

/* ---------- 末点强调：末点圆点 + 数值气泡（review 第 6 条） ----------
   折线默认 pointRadius:0，读者只能靠右侧轴刻度目测「最新值到底是多少」。
   本插件在最后一个非空点上画一个圆点并贴一枚数值气泡，让最新值在图上有确定位置。
   只在显式 `endTag:{on:true}` 时绘制；多序列图（OPEC 6 国、OECD 双线）不启用，
   否则 7 枚气泡会互相压盖。气泡默认放在点的右侧，贴到绘图区右边界时翻到左侧。 */
Chart.register({
  id:"endTag",
  afterDatasetsDraw:function(chart){
    const o=chart.options.plugins&&chart.options.plugins.endTag;
    if(!o||!o.on) return;
    const area=chart.chartArea;
    if(!area) return;
    const ctx=chart.ctx;
    ctx.save();
    ctx.font='600 10px '+(Chart.defaults.font.family||'sans-serif');
    // 已占用的气泡矩形：同一 x 上有多个数据集时（库欣图 = 库存折线 + 周变动柱）竖向错开，
    // 否则两枚气泡会精确重叠、只能看见后画的那枚。默认空数组 → 单数据集图行为完全不变。
    const placed=[];
    chart.data.datasets.forEach(function(ds,di){
      const meta=chart.getDatasetMeta(di);
      if(!meta||meta.hidden||!meta.data||!meta.data.length) return;
      let pi=-1;
      for(let i=ds.data.length-1;i>=0;i--){ if(ds.data[i]!=null){ pi=i; break; } }
      if(pi<0) return;
      const el=meta.data[pi];
      if(!el) return;
      const x=el.x, y=el.y;
      if(x<area.left-1||x>area.right+1||y<area.top-1||y>area.bottom+1) return;
      // 数据集级覆写：双轴图里「周变动」是派生量，气泡要带正负号、用中性灰，不能套折线的边框色。
      const col=ds.endTagColor||ds.borderColor||o.color||'#0f766e';
      const txt=o.fmt?o.fmt(ds.data[pi])
                     :(ds.endTagFmt?ds.endTagFmt(ds.data[pi]):fmtNum(ds.data[pi],o.n==null?1:o.n));
      ctx.beginPath(); ctx.arc(x,y,3.2,0,Math.PI*2);
      ctx.fillStyle='#ffffff'; ctx.fill();
      ctx.lineWidth=2; ctx.strokeStyle=col; ctx.stroke();
      const bw=ctx.measureText(txt).width+10, bh=15;
      let bx=x+7, by=y-bh/2;
      for(let k=0;k<placed.length;k++){const q=placed[k];
        if(bx<q.x2&&bx+bw>q.x1&&by<q.y2&&by+bh>q.y1) by=q.y2+2;}   // 与已放的气泡竖向错开
      // 气泡默认放末点右侧；右轴刻度画在 chartArea 之外，气泡贴边时会盖住右轴刻度数字
      // （双轴库存图的「+0.9」压住「0」），故把可用右边界外扩一个右轴宽度再判定翻转。
      // 单轴图没有 y1 → rightW=0 → 判定退回流、行为与以前一致。
      const rightW=(chart.scales.y1&&chart.scales.y1.position==="right")?(chart.scales.y1.width||0):0;
      if(bx+bw>area.right+rightW-6) bx=x-7-bw;
      if(bx<area.left) bx=area.left;
      if(by<area.top+1) by=area.top+1;
      if(by+bh>area.bottom-1) by=area.bottom-1-bh;
      ctx.fillStyle=col;
      ctx.beginPath();
      if(ctx.roundRect) ctx.roundRect(bx,by,bw,bh,4); else ctx.rect(bx,by,bw,bh);
      ctx.fill();
      ctx.fillStyle='#ffffff'; ctx.textBaseline='middle'; ctx.textAlign='left';
      ctx.fillText(txt,bx+5,by+bh/2+0.5);
      placed.push({x1:bx,x2:bx+bw,y1:by,y2:by+bh});
    });
    ctx.restore();
  }
});

/* 线图面积填充：默认垂直渐变（顶部浓 → 底部透明）；传 alpha 则返回平铺半透明纯色，用于降低填充视觉权重 */
function vg(ctx, hex, alpha){
  const c=hex.replace('#','');
  const r=parseInt(c.slice(0,2),16),g=parseInt(c.slice(2,4),16),b=parseInt(c.slice(4,6),16);
  if(alpha!=null) return `rgba(${r},${g},${b},${alpha})`;
  const a=ctx&&ctx.chart&&ctx.chart.chartArea;
  if(!a) return hex+'18';
  const grd=ctx.chart.ctx.createLinearGradient(0,a.top,0,a.bottom);
  grd.addColorStop(0,`rgba(${r},${g},${b},.26)`);
  grd.addColorStop(1,`rgba(${r},${g},${b},.01)`);
  return grd;
}

const DIMS = {
  supply:{name:"供给侧",color:"#2563eb",
    groups:[
      {id:"prodcap",title:"产量与产能",desc:"跟踪全球原油产量、OPEC 与非 OPEC 合作国的供给变化及美国周度产量。",charts:[]},
      {id:"sparecap",title:"OPEC 剩余产能缓冲",desc:"观察原油供应中断时的增产空间及其变化。",charts:[]},
      {id:"lead",title:"前瞻性指标",desc:"跟踪上游钻井活动，观察未来原油供应增长潜力。",charts:[]}
    ]},
  demand:{name:"需求侧",color:"#16a34a",
    groups:[
      {id:"gas",title:"美国汽油供需",desc:"结合库存和产品供应量观察汽油市场，表观需求按 EIA 产品供应量计算。",charts:[]},
      {id:"refinery",title:"炼厂运行",desc:"开工率反映美国炼厂运行水平。",charts:[
        {id:"util",title:"美国炼厂开工率",key:"refinery",source:"EIA 周报 PET.WPULEUS3.W，按周报截止日归月。中美对照采用美国月均开工率和中国原油日均加工量，分别使用左右轴。"},
        {id:"crack",title:"美国汽油零售－WTI 价差",key:"crack",source:"FRED GASREGW 周度常规汽油零售价（美元/加仑，沿用至下次更新）× 42 − WTI（美元/桶）。月均按 WTI 交易日计算。"}]},
      {id:"apparent",title:"中国原油加工与进口",desc:"日均量按自然日折算。进口反映采购和到港节奏，需结合加工与库存判断终端消费。",charts:[
        {id:"cnproc",title:"中国原油加工量",key:"cnProc",source:"国家统计局月度数据。1–2 月使用合计量计算联合日均，月总量按两月合计均分估算。"},
        {id:"cnimp",title:"中国原油进口量",key:"cnCrudeImport",source:"海关总署月度数据，预估标记沿用本地数据说明。"}]},
      {id:"macro_leading",title:"宏观先行指标",desc:"观察制造业景气变化和 IMF 对同一目标年度的增长预期修订。",charts:[
        {id:"pmi",title:"制造业 PMI",key:"pmi",ec:true,ecH:320,source:"美国 ISM、中国制造业 PMI、欧元区 HCOB。50 点为荣枯线。"},
        {id:"gdp",title:"全球 GDP 增速预测",key:"woeRev",ec:true,ecH:320,source:"IMF《世界经济展望》{latest}。按 WEO 报告期比较各目标年的增长预测。"}]}
    ]},
  geo:{name:"地缘政治",color:"#dc2626"},
  macro:{name:"宏观金融",color:"#d97706"},
  other:{name:"其他突发",color:"#7c3aed"},
};

/* 防呆：元素缺失时返回 no-op 代理，避免整页渲染崩溃（多为浏览器缓存了旧版本导致）。
   ⚠️ 代理会**静默吞掉**所有读写 —— 连 `if($(id))` 也恒为真（对象是 truthy），
   所以仅靠 console.warn 极易被忽略。故三管齐下：
     ① 每个缺失 id 只在控制台告警一次；
     ② 代理暴露 `__missing` 标记，便于调用方主动识别；
     ③ 页面顶部挂一条可见横幅，直接告诉用户硬刷新。 */
function showMissingBanner(ids){
  let el=document.getElementById("__missbanner");
  if(!el){
    el=document.createElement("div");
    el.id="__missbanner";
    el.style.cssText="position:fixed;left:0;right:0;top:0;z-index:9999;padding:8px 12px;"
      +"background:#dc2626;color:#fff;font:13px/1.5 system-ui,-apple-system,sans-serif;text-align:center";
    (document.body||document.documentElement).appendChild(el);
  }
  el.textContent="页面模板缺少元素 #"+ids.join(", #")+" —— 多半是浏览器缓存了旧版，请硬刷新（Cmd/Ctrl+Shift+R）";
}
function $(id){
  const e=document.getElementById(id);
  if(e)return e;
  if(!window.__miss)window.__miss={};
  if(!window.__miss[id]){
    window.__miss[id]=1;
    console.warn("[dashboard] 缺失元素 #"+id+" — 多半是浏览器缓存了旧版，请硬刷新（Cmd/Ctrl+Shift+R）");
    showMissingBanner(Object.keys(window.__miss));
  }
  return new Proxy({},{get:(t,p)=>{
    if(p==="__missing")return true;
    if(p==="style")return {};
    if(p==="classList")return {add(){},remove(){},toggle(){}};
    if(p==="value")return "";
    return ()=>{};
  },set:()=>true});
}
/* 皮尔逊相关系数（与 src/common/series.py::pearson 同口径：有效配对 < 5 组返回 null）。 */
function pearson(a,b){
  const n=Math.min(a.length,b.length);
  let cnt=0,sx=0,sy=0;
  for(let i=0;i<n;i++){ if(a[i]!=null&&b[i]!=null){ cnt++; sx+=a[i]; sy+=b[i]; } }
  if(cnt<5)return null;
  const mx=sx/cnt,my=sy/cnt;
  let num=0,dx=0,dy=0;
  for(let i=0;i<n;i++){ if(a[i]!=null&&b[i]!=null){ const x=a[i]-mx,y=b[i]-my; num+=x*y; dx+=x*x; dy+=y*y; } }
  dx=Math.sqrt(dx); dy=Math.sqrt(dy);
  return (dx&&dy)?num/(dx*dy):null;
}
/* 对称相关方阵：只算上三角（含对角线）再镜像，pearson 调用 n(n+1)/2 次而非 n² 次。 */
function corrMatrix(list){
  const n=list.length, m=[];
  for(let i=0;i<n;i++){ m.push(new Array(n).fill(null)); }
  for(let i=0;i<n;i++){ for(let j=i;j<n;j++){ const v=pearson(list[i],list[j]); m[i][j]=v; m[j][i]=v; } }
  return m;
}
function lastVal(a){if(!a)return null;for(let i=a.length-1;i>=0;i--)if(a[i]!=null)return a[i];return null;}
function lv2(a){return a?lastVal(a):null;}
/* 末两个非空观测（供 KPI 涨跌方向用）：频率无关的通用口径，周度/月度/预测段都适用。 */
function lastTwo(a){
  if(!a)return [null,null];
  let last=null,prev=null;
  for(let i=a.length-1;i>=0;i--){
    const v=a[i]; if(v==null)continue;
    if(last==null)last=v; else {prev=v;break;}
  }
  return [last,prev];
}
/* 只返回方向标记，不返回变化数值：涨 ▲ / 跌 ▼ / 持平或数据不足 –。
   ⚠️ 颜色沿用项目 A 股惯例：红涨绿跌（库存/产量本身无好坏含义，颜色只表方向）。 */
function dirMark(a){
  const [cur,prev]=lastTwo(a);
  if(cur==null||prev==null)return '<span class="dir flat">–</span>';
  if(cur>prev)return '<span class="dir up">▲</span>';
  if(cur<prev)return '<span class="dir down">▼</span>';
  return '<span class="dir flat">–</span>';
}
function monthStart(day, months){
  const [y,m,d]=day.split("-").map(Number);
  const end=new Date(Date.UTC(y,m-months,0));
  end.setUTCDate(Math.min(d,end.getUTCDate()));
  return end.toISOString().slice(0,10);
}
function displaySessions(s,key){
  const values=key==="dxy"&&s.macroNative?.dxy?.values;
  return values?s.dates.flatMap((d,i)=>Number.isFinite(values[d])?[i]:[]):s.sessions[key]||s.sessions.brent;
}
function baseline(key, period){
  const ix=displaySessions(STATE,key);
  if(!ix.length)return null;
  if(typeof period==="number")return ix.at(-period-1)??null;
  const cutoff=monthStart(STATE.dates[ix.at(-1)],period==="1Y"?12:1);
  return ix.findLast(i=>STATE.dates[i]<=cutoff)??null;
}
function pctChg(a,period="1Y"){
  const key=a===STATE.dxy?"dxy":a===STATE.wti?"wti":"brent";
  const j=baseline(key,period), v=a[displaySessions(STATE,key).at(-1)];
  return j!=null && a[j] && v!=null ? (v/a[j]-1)*100 : null;
}
function updateWindow(months=12){
  const start=monthStart(STATE.kpis.latest_date,months);
  RANGE=months?STATE.dates.length-STATE.dates.findIndex(d=>d>=start):STATE.dates.length;
}
function sliceN(arr,n){if(!arr)return [];return arr.slice(Math.max(0,arr.length-n));}
/* ---------- x 轴时间标签统一格式（全站唯一定义，禁止各处自己 replace） ----------
   规则：年月 → 年/月 各两位  2024-01 → 24/01
        年月日 → 年/月/日 各两位  2024-01-05 → 24/01/05
   非时间标签（年度 2024、月份序号 01、数值轴）原样返回，由调用方决定是否另作处理。 */
function fmtX(v){
  if(typeof v!=="string") return v;
  if(/^\d{4}-\d{2}-\d{2}$/.test(v)) return v.slice(2,4)+"/"+v.slice(5,7)+"/"+v.slice(8,10);
  if(/^\d{4}-\d{2}$/.test(v)) return v.slice(2,4)+"/"+v.slice(5,7);
  return v;
}
// Chart.js x 轴 ticks 配置：n=最大刻度数，lb=标签数组（按 index 取值后走 fmtX），slant=45°倾斜
function xTime(n,lb,slant){
  const t={maxTicksLimit:Math.min(n,7),autoSkip:true,callback:function(value){
    const v=lb?lb[value]:value;
    return typeof v==="string"&&v.length===10&&lb.length<95&&lb[0].slice(0,4)===lb.at(-1).slice(0,4)?v.slice(5).replace("-","/"):fmtX(v);
  }};
  if(slant) Object.assign(t,{maxRotation:45,minRotation:45,autoSkip:true});
  return t;
}
// 带正负号的刻度/读数（右轴「周增减」专用）：0 不加号，避免「+0」这种噪音
function labelSign(v){return (v>0?"+":"")+v;}

/* ---------- 最新值 + 数据截止日（review 第 6 条） ----------
   背景：供给侧各图频率与滞后都不同（EIA 周度 / OPEC 月度 / OECD 月度 / Rig 月度…），
   而页面顶部那条「数据截至 X」只是 Brent 价格序列的末日，与它们无关 —— 读者会把
   OECD（落后 2 个月）误当成当期值。故按图逐个标注。
   口径（2026-10-07 定）：截止日 = 该序列**最后一个非空值对应的日期**，
   不是今天、也不是官方发布日。v 返回 null 时只标日期（合成图无法归属到单一数值）。 */
function fmtNum(v,n){return v==null?"—":v.toLocaleString("en-US",{minimumFractionDigits:n,maximumFractionDigits:n});}
// ⚠️ 值数组与日期数组一律**尾部对齐**：eiaDates 从 1982-08 起共 2296 条，而 eia.cushing
// 只有窗口化的 1007 条；opecMonths 也比 STATE.opec 长。若按下标 0 对齐，库欣会被标成
// 「截至 02/01/11」这种荒谬日期。故统一取 off = d.length - v.length，从尾部对齐。
function asOf(v,d){
  if(d===STATE.dates){
    for(const key of ["dxy","brent","wti"]){
      if(v===STATE[key])return fmtX(d[displaySessions(STATE,key).at(-1)]||"");
    }
    if(STATE!==SNAPSHOT&&[STATE.ovx,STATE.brentCot,STATE.brentTerm].includes(v)){
      return fmtX([d.at(-1),SNAPSHOT.kpis.latest_date].sort()[0]);
    }
  }
  if(!v||!d||!v.length) return "";
  const off=Math.max(0,d.length-v.length);
  for(let i=v.length-1;i>=0;i--) if(v[i]!=null) return fmtX(String(d[i+off]));
  return "";
}
/* ⚠️ eia.* 徽章必须**与曲线同源**：图上画的是原生周度轴（eiaAxis 用 STATE.eiaWeekly + eiaDates），
     徽章也用「周度值 + 周轴」。这里踩过两次坑（2026-10-07）：
       1) 曾用日度数组（STATE.eia[name]）+ 日轴 STATE.dates → 「截至」落到日轴末日
          （SPR 值其实观测于 09-25，却被标成 10-05，等于凭空往后推了 10 天）；
       2) 又改成日度数组 + 周轴 → 离线快照下周轴(1982 起 2296 点)比日轴长，asOf 尾部对齐恰好蒙对；
          但「拉取实时」后周轴塌成十几个点、日轴几百点，off 被 Math.max(0,…) 夹成 0、i+off 越界，
          徽章整片变空。
     周度值长度恒等于 eiaDates（python 侧 build_axes 与前端 fetchEIA 都按同一周网格产出），
     离线/实时两种口径下对齐都成立；eia.* 的取数拿不到周度值时才回退日度数组。 */
const eiaStat=(n,digits)=>({
  v:()=>((STATE.eiaWeekly&&STATE.eiaWeekly[n])||(STATE.eia&&STATE.eia[n])||null),
  d:()=>STATE.eiaDates, n:digits||1
});
const STAT_MAP={
  "eia.prod":        eiaStat("prod",2),
  "eia.cushing":     eiaStat("cushing"),
  "eia.total":       eiaStat("total"),
  "eia.gasSupplied": eiaStat("gasSupplied",2),
  "oecdCrude":       {v:()=>STATE.oecdCrude,                  d:()=>STATE.oecdMonths,     n:0, tag:"原油 "},
  // SPR 图上走原生周度轴画曲线，徽章同源（周度值 + 周轴），截至到最后一个真实观测周
  "eia.spr":         eiaStat("spr"),
};
// 需求侧显示口径。保留原始序列和评分输入，月度窗口按图内最新观测月回溯。
function demandMonths(...axes){
  const months=[...new Set(axes.flat())].sort();
  if(!months.length || !periodMonths)return months;
  const from=monthStart(months.at(-1)+"-01",periodMonths-1).slice(0,7);
  return months.filter(m=>m>=from);
}
function pmiView(){
  const keys=STATE.pmiMonths||[];
  const months=demandMonths(keys.filter((_,i)=>[STATE.pmiUS,STATE.pmiChina,STATE.pmiEuro].some(a=>a?.[i]!=null)));
  const align=a=>months.map(m=>a?.[keys.indexOf(m)]??null);
  return {months,us:align(STATE.pmiUS),cn:align(STATE.pmiChina),eu:align(STATE.pmiEuro)};
}
function monthlyMean(dates,values,indices){
  const rows=new Map();
  for(const i of indices){
    if(!dates[i]||!Number.isFinite(values?.[i]))continue;
    const day=dates[i], m=day.slice(0,7);
    const r=rows.get(m)||{sum:0,n:0};
    r.sum+=values[i]; r.n++;
    r.value=r.sum/r.n;
    r.day=day;
    r.caption=m>=STATE.kpis.latest_date.slice(0,7) && Number(day.slice(8))<monthDays(m)
      ?"月内截至 "+day:m+" 月均";
    rows.set(m,r);
  }
  return rows;
}
function retailView(){
  const ix=(STATE.sessions?.wti||[]).filter(i=>Number.isFinite(STATE.crack?.[i]));
  return {ix,rows:monthlyMean(STATE.dates,STATE.crack,ix)};
}
function utilizationView(){
  const dates=STATE.eiaDates||[];
  const rows=monthlyMean(dates,STATE.eiaWeekly?.util,dates.keys());
  // 与已有月度序列覆盖起点一致，允许新周报延伸到下一月。
  const start=STATE.usUtilMonths?.[0];
  for(const m of rows.keys())if(m<start)rows.delete(m);
  return rows;
}
function monthDays(m){
  const [year,month]=m.split("-").map(Number);
  return new Date(Date.UTC(year,month,0)).getUTCDate();
}
function chinaRates(processing,s=STATE){
  const keys=(processing?s.cnProcMonths:s.cnImportMonths)||[];
  const values=(processing?s.cnProc:s.cnImport)||[];
  const rows=new Map();
  for(const m of [...keys].sort()){
    const total=values[keys.indexOf(m)];
    if(!Number.isFinite(total))continue;
    const joint=processing && ["01","02"].includes(m.slice(5));
    const estimate=!processing && /2026-03\/04\/05 为预估值/.test(s.cnImportMeta) && /^2026-0[345]$/.test(m);
    let tons=total,days=monthDays(m);
    if(joint){
      const other=m.slice(0,5)+(m.endsWith("01")?"02":"01");
      const v=values[keys.indexOf(other)];
      if(!Number.isFinite(v))continue;
      tons+=v; days+=monthDays(other);
    }
    const value=tons/days;
    const detail=(joint?"1–2 月合计 ":"月总量 ")+tons.toFixed(1)+" 万吨 / "+days+" 天";
    const label=value.toFixed(2)+" 万吨/日"+(joint?"（1–2 月合并）":estimate?"（预估）":"");
    rows.set(m,{value,total,detail,label,joint,estimate});
  }
  return rows;
}
function demandStat(key){
  if(key==="pmi"){
    const months=STATE.pmiMonths||[];
    return [STATE.pmiUS||[],STATE.pmiChina||[],STATE.pmiEuro||[]].map((a,i)=>{
      const j=a.findLastIndex(Number.isFinite);
      return ["美","中","欧元区"][i]+(j<0?" —":" "+a[j].toFixed(1)+" 点 · "+months[j]);
    }).join("　");
  }
  if(key==="woeRev"){
    const series=weoLines(STATE);
    const i=(STATE.imfWoeMonths||[]).findLastIndex((_,j)=>series.some(t=>Number.isFinite(t.data[j])));
    return i<0?"暂无期次":STATE.imfWoeMonths[i]+" 期 · "+series.map(t=>t.year+" 年 "+fmtNum(t.data[i],1)+"%").join("　");
  }
  if(key==="crack"){
    const r=[...retailView().rows.values()].at(-1);
    return r?r.value.toFixed(2)+" 美元/桶 · "+r.caption:"暂无数据";
  }
  if(key==="refinery"){
    const us=[...utilizationView().values()].at(-1);
    const cn=[...chinaRates(true)].at(-1);
    return "美 "+(us?us.value.toFixed(1)+"% · "+us.caption:"—")+"　中 "+(cn?cn[1].label+" · "+cn[0]:"—");
  }
  if(key==="cnCrudeImport"){
    const cn=[...chinaRates(false)].at(-1);
    return cn?cn[1].label+" · "+cn[1].detail+" · "+cn[0]:"暂无数据";
  }
  return "";
}
function statText(key){
  const s=STAT_MAP[key];
  if(!s) return demandStat(key);
  const ds=s.d()||[];
  const vs=s.v?s.v():null;            // 可能为 null（合成图只标日期）
  const probe=s.probe?s.probe():null; // 找末点用的探针数组，缺省用值数组本身
  const arr=(probe&&probe.length)?probe:(vs||[]);
  if(!ds.length||!arr.length) return "";
  const off=Math.max(0,ds.length-arr.length);
  let i=-1;
  for(let k=arr.length-1;k>=0;k--){ if(arr[k]!=null){ i=k; break; } }
  if(i<0||i+off>=ds.length) return "";
  const v=vs?vs[i]:null;              // ⚠️ vs 可能为 null，不能写 vs[i]（会抛 "reading 'i'"）
  const d=(s.prep||"截至 ")+fmtX(String(ds[i+off]));
  return (v!=null?(s.tag||"")+fmtNum(v,s.n||0)+" · ":"")+d;
}
function fillStats(){
  document.querySelectorAll(".cstat").forEach(function(el){
    el.textContent=statText(el.getAttribute("data-stat"))||"";
  });
}
// 按起始日期截取展示窗口：from 形如 "2024-01"（月）或 "2024-01-01"（日），
// 缺省时仍走 所选日期 的滚动窗口（windowDates/sliceN 的既有行为）。
// 说明：底层数据一律从 config.START_DATE(2024-01-01) 抓全量，RANGE 只控制可见区间，
// 因此这里不需要重新抓数，只需放开窗口即可回溯到 2024 年 1 月。
function sliceFrom(arr, from){
  if(!arr || !arr.length) return [];
  if(!from) return sliceN(arr, RANGE);
  const all=STATE.dates||[];
  let i=all.findIndex(d=>typeof d==="string" && d>=from);
  if(i<0) i=0;
  const off=Math.max(0, all.length-i);          // 从序列末尾往前数 off 个点
  return arr.slice(Math.max(0, arr.length-off));
}
// 取序列并按窗口裁剪（from 为空则回落 所选日期）
function gsFrom(key, from){ const s=getSeries(key); return from?sliceFrom(s,from):sliceN(s,RANGE); }
// 生成「整齐且严格等距」的 y 轴范围：返回 {min,max,stepSize}；数据不足返回 null。
// 做法：先按 padRatio 向两侧留白，再把 min/max 吸附到整齐步长（1/2/2.5/5/10 x 10^k）的整数倍。
// 这样轴的两个端点都落在刻度上，含首尾在内的每一格间距完全相同（否则端点落在刻度之间会首尾格偏窄）。
function niceYScale(arr,padRatio,maxTicks){
  const v=(arr||[]).filter(x=>x!=null&&isFinite(x));
  if(v.length<2) return null;
  let mn=Math.min.apply(null,v), mx=Math.max.apply(null,v);
  const pad=(mx-mn)*(padRatio||0);
  mn=mn-pad; mx=mx+pad;
  if(Math.min.apply(null,v)>=0 && mn<0) mn=0;          // 非负序列不穿 0
  const span=mx-mn;
  if(!(span>0)) return null;
  const raw=span/Math.max(1,((maxTicks||6)-1));
  const mag=Math.pow(10,Math.floor(Math.log(raw)/Math.LN10));
  const frac=raw/mag;
  const step=(frac<=1?1:frac<=2?2:frac<=2.5?2.5:frac<=5?5:10)*mag;
  const q=Math.max(0,Math.round(-Math.log(step)/Math.LN10))+1;   // 步长小数位，消除浮点尾巴
  const lo=Math.floor(mn/step)*step, hi=Math.ceil(mx/step)*step;
  return {min:parseFloat(lo.toFixed(q)),max:parseFloat(hi.toFixed(q)),stepSize:parseFloat(step.toFixed(q))};
}
function windowDates(){return sliceN(STATE.dates,RANGE);}
// 兼容顶层键与嵌套键（如 "eia.cushing"）
function getSeries(key){if(key==null)return null;if(key.indexOf(".")<0)return STATE[key];let o=STATE;for(const p of key.split(".")){o=o==null?null:o[p];}return o;}
// 原生周度与日度共用分析起点，全部模式保留完整周度历史。
function eiaI0(){
  if(!periodMonths||!STATE.eiaDates?.length)return 0;
  const start=monthStart(STATE.kpis.latest_date,periodMonths);
  const i=STATE.eiaDates.findIndex(d=>d>=start);
  return i<0?STATE.eiaDates.length:i;
}
// EIA 序列优先使用「原生周度坐标轴」（如已拉取），否则回退日度轴；实时拉取后周轴自动延伸
function eiaAxis(key, opt){
  if(!key||key.indexOf("eia.")!==0)return null;
  const name=key.split(".")[1];
  if(STATE.eiaDates&&STATE.eiaDates.length&&STATE.eiaWeekly&&STATE.eiaWeekly[name]){
    const i0=eiaI0(opt);
    return {dates:STATE.eiaDates.slice(i0), data:STATE.eiaWeekly[name].slice(i0)};
  }
  return null;
}
/* ---------- KPI row ---------- */
/* __RISK_ENGINE__ */
const DRIVER_WEIGHTS=Object.fromEntries(Object.entries(RiskRules.weights).map(([key,w])=>[key,w/100]));
function riskLevel(v){
  if(v==null)return ["缺失","#64748b"];
  if(v<33)return ["低","#0f766e"];
  if(v<55)return ["中","#37649a"];
  if(v<75)return ["偏高","#b45309"];
  return ["高","#b53535"];
}
function delta(v,n=1,suffix=""){
  return v==null?"—":(v>0?"+":"")+v.toFixed(n)+suffix;
}
function sparkline(a,color){
  const data=a.filter(Number.isFinite);
  if(data.length<2)return "";
  const low=Math.min(...data),span=Math.max(...data)-low;
  const points=data.map((v,i)=>[i*72/(data.length-1),span?26-24*(v-low)/span:14].join(",")).join(" ");
  return `<svg viewBox="0 0 72 28" aria-hidden="true"><polyline stroke="${color}" stroke-width="1.8" stroke-linejoin="round" fill="none" points="${points}"/></svg>`;
}
function renderKPIs(a){
  const cards=[
    ["brent","Brent 布伦特","美元/桶","#225dcc"],
    ["wti","WTI 西德州","美元/桶","#00877e"],
    ["spread_bw","Brent−WTI","美元/桶"],
    ["dxy","广义美元指数","点"],
    ["vol20","20 日历史波动率","年化"],
    ["composite","综合风险","分"]
  ];
  $("kpis").innerHTML=cards.map(([key,title,unit,color])=>{
    const O=Research.overviewData,ix=a.rows[key],v=ix.at(-1)?.v;
    const risk=key==="composite",vol=key==="vol20",relative=O.rel.has(key);
    const [level,tint]=riskLevel(v);
    function change(period){
      const diff=O.move(a,key,period==="1M"?1:period==="1Y"?12:period,typeof period==="string");
      const label=delta(diff,2,relative?"%":vol?"pp":"");
      return `<b class="${diff>0?"up":diff<0?"down":""}">${label}</b>`;
    }
    const when=ix.at(-1)?.d||"缺失";
    return `<button class="kpi" data-metric="${key}" title="参考日期 ${when} · 近 30 个观测日走势 · pp 表示百分点">
      <div class="l">${title}<small>${unit}</small></div>
      <div class="quote"><strong style="color:${risk?tint:"var(--ink)"}">${fmtNum(v,vol?1:2)}${vol&&v!=null?"%":""}</strong>
      ${sparkline(ix.slice(-30).map(t=>t.v),risk?tint:color||"#627d99")}</div>
      <small>${when} ${risk?" · "+level:O.status(ix.at(-1)?.d,a.end)==="待核验"?"待核验":""} ›</small><div class="moves">1D ${change(1)}<span>5D ${change(5)}</span></div>
      <div class="moves">1M ${change("1M")}<span>1Y ${change("1Y")}</span></div>
    </button>`;
  }).join("");
}
function renderOverview(){
  const O=Research.overviewData,a=O.model();
  renderKPIs(a);
  const rows=O.drivers(a),jumps=a.shock.latest?.count??"—";
  const range=O.windowOf(a,"brent",periodMonths);
  $("scope").textContent=(range.length?"Brent "+range[0].d+" 至 "+range.at(-1).d:"Brent 原始日期缺失")+"　·　卡片为固定周期，迷你图为最近 30 期";
  $("calendar").textContent="风险按 Brent 观测日计算　·　快照生成 "+SNAPSHOT.meta.built;
  Research.overview(rows,jumps,a);
}

/* ---------- Dimension panels ---------- */
/* 维度页尾：解释该维度指标与油价的关联口径（cfg.footer 可选，缺省则不渲染） */
function esc(v){
  return String(v==null?"":v).replace(/[&<>"']/g,function(c){
    return ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c];
  });
}

function dimFooter(cfg){
  const f=cfg.footer;
  if(!f||!f.items||!f.items.length)return "";
  const lis=f.items.map(t=>`<li>${t}</li>`).join("");
  const src=f.src?`<div class="ftsrc">${f.src}</div>`:"";
  // 用维度色做强调色（--fc）与左边框，五个维度复用同一套样式
  const col=cfg.color||"var(--other)";
  return `<div class="dfoot" style="--fc:${col};border-left-color:${col}"><h4>${f.title||"指标与油价的关联"}</h4><ul>${lis}</ul>${src}</div>`;
}

function buildPanels(){
  for(const key of Object.keys(DIMS)){
    const cfg=DIMS[key];
    if(key==="geo"||key==="macro"||key==="other")continue;
    if(key==="demand"){ Research.demand.build(cfg); continue; }
    if(cfg.groups){
      // 分组渲染（如 供给侧 拆成 产量与产能 / 库存指标 / 前瞻性指标）
      const lastMonth=(STATE.steoMonths&&STATE.steoMonths.length)?STATE.steoMonths[STATE.steoMonths.length-1]:"-";
      const lastRig=(STATE.rigMonths&&STATE.rigMonths.length)?STATE.rigMonths[STATE.rigMonths.length-1]:"-";
      const lastOecd=(STATE.oecdMonths&&STATE.oecdMonths.length)?STATE.oecdMonths[STATE.oecdMonths.length-1]:"-";
      const lastSpr=(STATE.usSprMonths&&STATE.usSprMonths.length)?STATE.usSprMonths[STATE.usSprMonths.length-1]:"-";
      const lastSpare=(STATE.opecSpareMonths&&STATE.opecSpareMonths.length)?STATE.opecSpareMonths[STATE.opecSpareMonths.length-1]:"-";
      let groupsHtml="";
      for(const g of cfg.groups){
        if(["prodcap","sparecap","lead"].includes(g.id)){
          groupsHtml+=`<div class="subgroup"><div class="subhead"><span class="subnum">${g.title}</span><span class="subdesc">${g.desc}</span></div><div id="${g.id==="prodcap"?"production":g.id}"></div></div>`;
          continue;
        }
        const cards=g.charts.map(c=>{
          const boxId="box_"+key+"_"+g.id+"_"+c.id;
          const note=c.note?`<div class="note" style="border:none;background:none;padding:6px 0">${c.note.replace(/\{lastMonth\}/g,lastMonth).replace(/\{lastRig\}/g,lastRig).replace(/\{lastOecd\}/g,lastOecd).replace(/\{lastSpr\}/g,lastSpr).replace(/\{lastSpare\}/g,lastSpare)}</div>`:"";
          return `<div class="card"><h3>${c.title}<span class="cstat" data-stat="${c.key}"></span></h3><div class="box" id="${boxId}"></div>${note}</div>`;
        }).join("");
        groupsHtml+=`<div class="subgroup"><div class="subhead"><span class="subnum">${g.title}</span>`+(g.desc?`<span class="subdesc">${g.desc}</span>`:"")+`</div><div class="${g.charts.length>1?'grid2':'grid1'}">${cards}</div></div>`;
      }
      $("p_"+key).innerHTML=`
        ${key==="supply"?'<section class="card study" id="supplyHorizon"></section>':`<div class="card">
          <h3><span class="dot" style="background:${cfg.color}"></span>${cfg.name} · 关键指标</h3>
          <div class="dimkpi" id="dk_${key}"></div>
        </div>`}
        ${groupsHtml}
        ${dimFooter(cfg)}
        ${cfg.note?`<div class="note">${cfg.note}</div>`:""}`;
      continue;
    }
    const thirdHtml = cfg.third ? `<div class="card" style="margin-top:14px"><h3>${cfg.third.title}</h3><div class="box"><canvas id="t_${key}"></canvas></div></div>` : "";
    const mainHtml = cfg.main ? `<div class="card"><h3>${cfg.main.title}</h3><div class="box"><canvas id="m_${key}"></canvas></div></div>` : "";
    const subHtml = cfg.sub ? `<div class="card"><h3>${cfg.sub.title}</h3><div class="box" id="s_${key}"></div></div>` : "";
    $("p_"+key).innerHTML=`
      <div class="card">
        <h3><span class="dot" style="background:${cfg.color}"></span>${cfg.name} · 关键指标</h3>
        <div class="dimkpi" id="dk_${key}"></div>
      </div>
      ${(cfg.main||cfg.sub)?`<div class="grid2">${mainHtml}${subHtml}</div>`:""}
      ${thirdHtml}
      ${cfg.note?`<div class="note">${cfg.note}</div>`:""}`;
  }
  $("supplyHorizon").insertAdjacentHTML("afterend",`
    <div class="subgroup">
      <div class="subhead"><span class="subnum">库存指标</span>
        <span class="subdesc">跟踪美国原油库存与 OECD 商业库存，观察累库和去库的季节性变化。</span></div>
      <section class="card study" id="season_supply"></section>
      <section class="card study" id="oecdStudy"></section>
    </div>`);

}

/* ---------- 维度主图 / 副图：按 type 查表渲染 ----------
   原先 renderDimCharts 里是两条长 if-else 链（main 3 支 / sub 5 支），
   新增一种图必须去改那个 200 行的函数。现拆成两张表：
     MAIN_RENDERERS  维度主图（按 cfg.main.type 查）
     SUB_RENDERERS   维度副图（按 cfg.sub.type 查）
   都不命中时各自走 __default__（通用单序列折线）。
   另抽出 axisLineChart —— 「优先 EIA 原生周轴、否则窗口日轴」的单线画法，
   原先在 main / sub / third 三处各写了一遍。 */
function axisLineChart(canvasId, item, col, dates, opt){
  opt=opt||{};
  const a=axisLineData(item.key, dates, opt.eiaOpt);
  const tickN=a.ea?(opt.tickEa||12):(opt.tickBase||8);
  charts[canvasId]=new Chart($(canvasId),{type:"line",data:{labels:a.labels,datasets:[
    {label:item.title.split(" ")[0],data:a.data,borderColor:col,borderWidth:2,fill:true,backgroundColor:(ctx)=>vg(ctx,col),tension:.25,pointRadius:0}]},
    options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},
      scales:{x:{grid:{display:false},ticks:xTime(tickN,a.labels)},y:{grid:{color:"#eef2f7"}}}}});
}

const MAIN_RENDERERS = {
  __default__: function(p){
    const {mkey,cfg,col,dates}=p;
    axisLineChart(mkey, cfg.main, col, dates, {});
  }
};

const SUB_RENDERERS = {
  // 月度聚合 bar
  bar: function(p){
    const {key,cfg,col,dates}=p;
    const d=sliceN(getSeries(cfg.sub.key),RANGE);
    const byMonth={};dates.forEach((dt,i)=>{const mk=dt.slice(0,7);if(d[i]!=null){if(!byMonth[mk])byMonth[mk]={s:0,n:0};byMonth[mk].s+=d[i];byMonth[mk].n++;}});
    const mk=Object.keys(byMonth).sort();const mv=mk.map(m=>(byMonth[m].s/byMonth[m].n));
    const sbox=$("s_"+key);
    if(charts["s_"+key])charts["s_"+key].destroy();
    sbox.innerHTML="<canvas id='sc_"+key+"'></canvas>";
    charts["s_"+key]=new Chart($("sc_"+key),{type:"bar",data:{labels:mk,datasets:[{data:mv,backgroundColor:col+"cc",borderRadius:4,maxBarThickness:48}]},
      options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},
        scales:{x:{grid:{display:false},ticks:Object.assign(xTime(10,mk),{font:{size:10}})},y:{grid:{color:"#eef2f7"}}}}});
  },
  // type === "line"（如 全美商业原油库存）
  __default__: function(p){
    const {key,cfg,col,dates}=p;
    const sbox=$("s_"+key);
    if(charts["s_"+key])charts["s_"+key].destroy();
    sbox.innerHTML="<canvas id='sc_"+key+"'></canvas>";
    axisLineChart("sc_"+key, cfg.sub, col, dates, {tickBase:10});
  }
};

function renderDimCharts(key){
  const cfg=DIMS[key];
  const from=null, dates=windowDates();
  // 分组维度（如供给侧拆成多个子分组）优先走 renderSupplyChart
  if(cfg.groups){
    for(const g of cfg.groups){
      for(const c of g.charts){ renderSupplyChart(key, g, c, cfg.color, dates); }
    }
    return;
  }
  const mkey="m_"+key;
  if(charts[mkey])charts[mkey].destroy();
  const col=cfg.color;
  // 维度无 headline（如 需求侧 已将汽油供应移入「表观消费指标」）时 cfg.main 为空，仅渲染 sub/分组
  if(cfg.main){
    (MAIN_RENDERERS[cfg.main.type]||MAIN_RENDERERS.__default__)({key:key,mkey:mkey,cfg:cfg,col:col,dates:dates,from:from});
  }
  // sub（仅当维度配置了 sub 时才渲染）
  if(cfg.sub){
    (SUB_RENDERERS[cfg.sub.type]||SUB_RENDERERS.__default__)({key:key,cfg:cfg,col:col,dates:dates,from:from});
  }
  // third（可选，如 美国原油产量，与主线图同款周度行图）
  if(cfg.third){
    const tkey="t_"+key;
    if(charts[tkey])charts[tkey].destroy();
    axisLineChart(tkey, cfg.third, col, dates, {});
  }
}

/* 数据区域缩放滑块（type=slider）：在图下方挂一个双滑块，拖动选择可见区间。
   说明：chartjs-plugin-zoom 只提供拖拽/滚轮/双指缩放，没有 slider 组件；
   这里用两个原生 input[type=range] 叠放实现，零新增依赖、离线可用。
   用法：图表配置加 dataZoom:true，并在 moveSource(box) 之后调用 mountDataZoom(box, chart, labels)。
   现状：PMI 图已改走 ECharts（自带 dataZoom slider），当前无图表设置 dataZoom:true，
   本函数保留作为 Chart.js 回落路径的可用能力。 */
function mountDataZoom(box, chart, labels){
  const n=(labels&&labels.length)||0;
  if(!n||n<3) return;
  const MIN_GAP=1;                       // 至少保留 2 个点，避免两个滑块完全重叠后无法再分开
  const parent=box.parentNode;
  // 幂等：清除上一次渲染留下的滑块，避免重绘时重复
  parent.querySelectorAll(".dz").forEach(function(el){el.remove();});
  const full=chart.data.datasets.map(function(ds){return ds.data.slice();});

  const wrap=document.createElement("div");
  wrap.className="dz";
  wrap.innerHTML=
    '<div class="dz-track"><div class="dz-sel"></div></div>'+
    '<input class="dz-in dz-a" type="range" min="0" max="'+(n-1)+'" step="1" value="0" aria-label="区间起始">'+
    '<input class="dz-in dz-b" type="range" min="0" max="'+(n-1)+'" step="1" value="'+(n-1)+'" aria-label="区间结束">'+
    '<div class="dz-lab"><span class="dz-s"></span><span class="dz-e"></span></div>';
  parent.insertBefore(wrap, box.nextSibling);

  const sel=wrap.querySelector(".dz-sel");
  const labS=wrap.querySelector(".dz-s"), labE=wrap.querySelector(".dz-e");
  const a=wrap.querySelector(".dz-a"), b=wrap.querySelector(".dz-b");

  function apply(){
    let i0=parseInt(a.value,10), i1=parseInt(b.value,10);
    if(!(i1-i0>=MIN_GAP)) return;
    sel.style.left=(i0/(n-1)*100)+"%";
    sel.style.width=((i1-i0)/(n-1)*100)+"%";
    labS.textContent=fmtX(labels[i0]);
    labE.textContent=fmtX(labels[i1]);
    chart.data.labels=labels.slice(i0,i1+1);
    chart.data.datasets.forEach(function(ds,k){ ds.data=full[k].slice(i0,i1+1); });
    chart.update("none");
  }
  a.addEventListener("input",function(){
    if(parseInt(a.value,10) > parseInt(b.value,10)-MIN_GAP) a.value=String(Math.max(0,parseInt(b.value,10)-MIN_GAP));
    apply();
  });
  b.addEventListener("input",function(){
    if(parseInt(b.value,10) < parseInt(a.value,10)+MIN_GAP) b.value=String(Math.min(n-1,parseInt(a.value,10)+MIN_GAP));
    apply();
  });
  // 两个 range 叠放时后写的默认在上层。按指针落点把「更近的那个滑块」提到上层，
  // 避免窗口很窄、两个滑块靠在一起时抓错滑块。
  wrap.addEventListener("pointerdown",function(ev){
    const r=wrap.getBoundingClientRect();
    const px=(ev.clientX-r.left);
    const x=Math.max(0,Math.min(r.width,px))/r.width*(n-1);
    const dA=Math.abs(x-parseInt(a.value,10)), dB=Math.abs(x-parseInt(b.value,10));
    a.style.zIndex = dA<dB ? 3 : 2;
    b.style.zIndex = dA<dB ? 2 : 3;
  });
  apply();
}

/* ===== ECharts 实验图：制造业 PMI 中 / 美 / 欧 =====
   为什么单独走 ECharts：下面这批组件 Chart.js 没有原生对应（chartjs-plugin-zoom 也只提供
   拖拽/滚轮缩放，没有 slider），换成 ECharts 后均是一等公民：
     · axisPointer     十字对齐参考线（横竖双向 + 轴上跟随标签）
     · markPoint       自动标记每条曲线的最大 / 最小值
     · dataZoom        紧贴 x 轴的底部滑块（slider）+ 图内滚轮/拖拽（inside）
     · markLine        50 荣枯线虚线
     · tooltip         多线 axis 联动
   三条线用不同颜色区分（蓝=美国 ISM / 红=中国 PMI / 橙=欧元区 HCOB），不再用 visualMap / markArea。 */
function renderPmiEcharts(box, id, c){
  const {months,us,cn,eu}=pmiView();
  if(!months.length){ box.innerHTML="<div class='note'>PMI 数据缺失</div>"; return; }
  if(c.ecH) box.style.height=c.ecH+"px";   // 底部要放 dataZoom 滑块，比常规图高一些
  box.innerHTML="<div id='ec_"+id+"' class='ecbox'></div>"+(c.source?("<div class='src'>"+c.source+"</div>"):"");
  const el=$("ec_"+id);
  if(!el || !window.echarts) return;
  if(ecCharts[id]){ ecCharts[id].dispose(); delete ecCharts[id]; }

  const all=[].concat(us,cn,eu).filter(function(v){return v!=null;});
  const yMin=Math.floor(Math.min(50,...all)-1);
  const yMax=Math.ceil(Math.max(50,...all)+1);
  const mkPt=function(){
    return {symbolSize:34,symbolOffset:[0,-2],
      label:{fontSize:9,color:"#fff",fontWeight:"600",
        formatter:function(p){return p.value!=null?Number(p.value).toFixed(1):"";}},
      data:[{type:"max",name:"最大"},{type:"min",name:"最小"}]};
  };
  // 三条线用不同颜色 + 不同线型（颜色为主、线型为辅，便于色弱辨识）
  const line=function(name,data,color,type,symbol){
    return {name:name,type:"line",data:data,smooth:true,symbol:symbol,symbolSize:5.5,
      itemStyle:{color:color},lineStyle:{width:2.5,color:color,type:type},
      emphasis:{focus:"series",lineStyle:{width:3.5}},
      markPoint:months.length>1?mkPt():undefined};
  };
  const opt={
    animation:true,animationDuration:720,animationEasing:"cubicOut",
    backgroundColor:"transparent",
    grid:{left:46,right:20,top:46,bottom:68},
    legend:{data:["美国 ISM","中国 PMI","欧元区 HCOB"],top:6,left:0,
      itemWidth:18,itemHeight:9,itemGap:14,textStyle:{fontSize:11,color:"#334155"}},
    tooltip:{trigger:"axis",
      axisPointer:{type:"cross",crossStyle:{color:"#94a3b8",width:1},
        label:{backgroundColor:"#334155",fontSize:10}},
      backgroundColor:"rgba(15,23,42,.92)",borderWidth:0,borderRadius:8,padding:[8,12],
      textStyle:{color:"#f8fafc",fontSize:11.5},
      valueFormatter:function(v){return v==null?"-":Number(v).toFixed(1)+" 点";}},
    xAxis:{type:"category",data:months,boundaryGap:false,
      axisTick:{alignWithLabel:true},
      axisLine:{lineStyle:{color:"#e4e9f0"}},
      // x 轴标签统一格式：2024-01 → 24/01（fmtX 为全站唯一定义）
      axisLabel:{fontSize:10,color:"#94a3b8",interval:"auto",hideOverlap:true,
        formatter:function(v){return fmtX(v);}}},
    yAxis:{type:"value",min:yMin,max:yMax,
      splitLine:{lineStyle:{color:"#eef2f7"}},
      axisLabel:{fontSize:10,color:"#94a3b8"},
      axisLine:{show:false},axisTick:{show:false}},
    dataZoom:[
      {type:"inside",xAxisIndex:0,zoomOnMouseWheel:true,moveOnMouseMove:true},
      {type:"slider",xAxisIndex:0,height:18,bottom:16,borderColor:"#e4e9f0",
        fillerColor:"rgba(15,118,110,.10)",
        handleStyle:{color:"#0f766e",borderColor:"#0f766e"},
        moveHandleStyle:{color:"#cbd5e1"},
        dataBackground:{lineStyle:{color:"#cbd5e1",width:1},areaStyle:{color:"#eef2f7"}},
        selectedDataBackground:{lineStyle:{color:"#0f766e",width:1},areaStyle:{color:"rgba(15,118,110,.14)"}},
        labelFormatter:function(v,vs){return fmtX(vs);},
        textStyle:{fontSize:10,color:"#94a3b8"}}
    ],
    series:[
      Object.assign(line("美国 ISM",us,"#2563eb","solid","circle"),{
        markLine:{silent:true,symbol:"none",
          data:[{yAxis:50,label:{formatter:"荣枯线 50",position:"insideEndTop",fontSize:10,color:"#64748b"},
                 lineStyle:{color:"#64748b",type:"dashed",width:1.5}}]}}),
      line("中国 PMI",cn,"#dc2626","dashed","rect"),
      line("欧元区 HCOB",eu,"#d97706","dotted","triangle")
    ]
  };
  ecCharts[id]=echarts.init(el);
  ecCharts[id].setOption(opt);
}

/* IMF《世界经济展望》逐期 GDP 增速修正 —— 与「未来展望」的 outlook1/3/5（IEA OMR /
   OPEC MOMR / EIA STEO 逐期需求增速修正）同构，但 WEO 是**季度**频率（1/4/7/10 月四期），
   且纵坐标是「增速 %」而非「增量 mb/d」。
   x 轴 = 期次，两条线 = 当年 / 次年；另画一条「上年实际」基准参考线，
   因为替换掉的旧柱状图原本承担的就是「实际 vs 预期」的对照，这条线把它接住。
   最新一点的 Δ（较上一期）放进 tooltip —— 折线本身已经能看出方向，Δ 只做精确读数。 */
function weoLines(s){
  return Object.keys(s).filter(k=>/^imfWoe\d{4}Growth$/.test(k)).sort().map((k,i)=>({
    year:k.slice(6,10),data:s[k],color:["#0d9488","#7c3aed","#2563eb","#b45309"][i%4]
  }));
}
function renderWoeRevisions(box, id, c){
  const months=(STATE.imfWoeMonths||[]).slice();
  const lines=weoLines(STATE);
  if(!months.length){ box.innerHTML="<div class='note'>IMF WEO 期次数据缺失</div>"; return; }
  if(c.ecH) box.style.height=c.ecH+"px";
  // 上年实际值基准线：取 gdpActual 为真的最后一格（当前即 2025 = 3.5）
  let base=null, baseYear="";
  const gy=STATE.gdpYears||[], gv=STATE.gdpValues||[], ga=STATE.gdpActual||[];
  for(let i=0;i<gy.length;i++){ if(ga[i] && gv[i]!=null){ base=gv[i]; baseYear=gy[i]; } }
  const vals=lines.flatMap(t=>t.data).filter(function(v){return v!=null;});
  if(base!=null) vals.push(base);
  if(!vals.length){ box.innerHTML="<div class='note'>IMF WEO 期次数据缺失</div>"; return; }
  box.innerHTML="<div id='ec_"+id+"' class='ecbox'></div>"+(c.source?("<div class='src'>"+c.source+"</div>"):"");
  const el=$("ec_"+id);
  if(!el || !window.echarts) return;
  if(ecCharts[id]){ ecCharts[id].dispose(); delete ecCharts[id]; }
  const yMin=Math.floor((Math.min.apply(null,vals)-0.2)*10)/10;
  const yMax=Math.ceil((Math.max.apply(null,vals)+0.2)*10)/10;
  const arrs=lines.map(t=>t.data);
  const mkPt=function(){
    return {symbolSize:30,symbolOffset:[0,-2],
      label:{fontSize:9,color:"#fff",fontWeight:"600",
        formatter:function(p){return p.value!=null?Number(p.value).toFixed(1):"";}},
      data:[{type:"max",name:"最高"},{type:"min",name:"最低"}]};};
  const line=function(name,data,color,type){
    return {name:name,type:"line",data:data,smooth:true,symbol:"circle",symbolSize:6,
      itemStyle:{color:color},lineStyle:{width:2.5,color:color,type:type},
      emphasis:{focus:"series",lineStyle:{width:3.5}},
      endLabel:{show:true,distance:6,fontSize:10,fontWeight:600,color:color,
        formatter:function(pp){return pp.value!=null?Number(pp.value).toFixed(1):"";}},
      markPoint:mkPt()};};
  const opt={
    animation:true,animationDuration:720,animationEasing:"cubicOut",
    backgroundColor:"transparent",
    grid:{left:46,right:30,top:46,bottom:46},
    legend:{data:lines.map(t=>t.year+" 增速预测"),top:6,left:"center",
      itemWidth:18,itemHeight:9,itemGap:16,textStyle:{fontSize:11,color:"#334155"}},
    tooltip:{trigger:"axis",
      axisPointer:{type:"cross",crossStyle:{color:"#94a3b8",width:1},
        label:{backgroundColor:"#334155",fontSize:10}},
      backgroundColor:"rgba(15,23,42,.92)",borderWidth:0,borderRadius:8,padding:[8,12],
      textStyle:{color:"#f8fafc",fontSize:11.5},
      formatter:function(ps){
        if(!ps||!ps.length) return "";
        let s="WEO "+String(ps[0].name)+" 期";
        ps.forEach(function(q){
          if(q.value==null) return;
          const arr=arrs[q.seriesIndex]||[];
          const prev=(q.dataIndex>0&&arr[q.dataIndex-1]!=null)?arr[q.dataIndex-1]:null;
          const d=(prev==null)?"":("（较上期 "+((q.value-prev>0?"+":"")+(q.value-prev).toFixed(1))+" pp）");
          s+="<br/>"+q.marker+q.seriesName+"："+Number(q.value).toFixed(1)+" % "+d;
        });
        return s;
      }},
    xAxis:{type:"category",data:months,boundaryGap:false,
      axisTick:{alignWithLabel:true},
      axisLine:{lineStyle:{color:"#e4e9f0"}},
      axisLabel:{fontSize:10,color:"#94a3b8",interval:0,hideOverlap:true,
        formatter:function(v){return fmtX(v);}}},
    yAxis:{type:"value",min:yMin,max:yMax,name:"% 同比",
      nameTextStyle:{fontSize:10,color:"#94a3b8",align:"left"},
      splitLine:{lineStyle:{color:"#eef2f7"}},
      axisLabel:{fontSize:10,color:"#94a3b8"},
      axisLine:{show:false},axisTick:{show:false}},
    series:lines.map((t,i)=>Object.assign(line(t.year+" 增速预测",t.data,t.color,i?"dashed":"solid"),
      i?{}:{markLine:{silent:true,symbol:"none",data:base==null?[]:[{yAxis:base,
        label:{formatter:baseYear+" 实际 "+base.toFixed(1)+"%",position:"insideEndTop",
               fontSize:10,color:"#64748b"},lineStyle:{color:"#64748b",type:"dashed",width:1.5}}]}}))
  };
  ecCharts[id]=echarts.init(el);
  ecCharts[id].setOption(opt);
}

/* ---------- 图表挂载样板（原先在每个分支里重复 8 次以上） ----------
   canvasBox(id,c)             生成 .box 的 innerHTML（canvas + 可选 .src）
   moveSource(box)             把 .src 移到 .box 外面（幂等，重绘不重复）
   axisLineData(key,dates,opt) 单序列取轴：优先 EIA 原生周轴，否则窗口日轴 */
// 「合计走右轴 + 国别走左轴 + 右侧标注槽」的公共绘制插件（含合计气泡）。
// 2026-10-08 抽出：原供 OPEC 12 国图使用。2026-10-09 OPEC 图改走 makeInlineTailPlugin（删合计线/右轴）
// 后，本函数已不再被任何图调用，暂留作可复用工具（如需恢复右侧槽式标注可直接复用）。
// ⚠️ pluginId 每张图必须不同 —— Chart.js 按 id 注册插件，同 id 会互相覆盖。
// ⚠️ 绘制回调一律包 try/catch：Chart.js 的绘制回调里抛异常会打断 rAF 动画帧循环，
//    元素坐标被永久冻结在动画中途（实测：整张图所有线塌到底部 0–2.5 区间、标签完全不画，
//    而 scales.y.min/max 看着一切正常，极易误判成数据错）。
function makeOpecTailPlugin(pluginId, major, opt){
  opt = opt || {};
  const GAP = opt.gap || 12.5, col = opt.col, note = opt.note || "合计(右轴)";
  return {
    id:pluginId,
    afterDatasetsDraw:function(chart){
      try{ drawTail(chart); }catch(e){ if(window.console)console.warn(pluginId+" 绘制失败",e); }
      function drawTail(chart){
      const area=chart.chartArea, ctx=chart.ctx;
      if(!area) return;
      const items=[];
      let tMeta=null;
      chart.data.datasets.forEach(function(ds,di){
        const meta=chart.getDatasetMeta(di);
        if(!meta||meta.hidden) return;
        let k=-1;
        for(let i=ds.data.length-1;i>=0;i--) if(ds.data[i]!=null){k=i;break;}
        if(k<0||!meta.data[k]) return;
        const rec={px:meta.data[k].x, py:meta.data[k].y, v:ds.data[k]};
        if(ds.yAxisID==="y2"){ tMeta=rec; }
        else{
          const nm=major.filter(m=>m[1]===ds.label)[0];
          if(nm) items.push({py:rec.py, ly:rec.py, v:rec.v, col:ds.borderColor, t:nm[1]});
        }
      });
      ctx.save();
      ctx.font='600 10px '+(Chart.defaults.font.family||'sans-serif');
      ctx.textBaseline='middle'; ctx.textAlign='left';
      // 扇出：自上而下保证相邻标签至少 GAP 间距；随后自底回推，避免整体顶出画布
      items.sort(function(a,b){return a.py-b.py;});
      for(let i=0;i<items.length;i++) items[i].ly=Math.max(items[i].ly, i?items[i-1].ly+GAP:area.top+6);
      let lim=area.bottom-4;
      for(let i=items.length-1;i>=0;i--){ items[i].ly=Math.min(items[i].ly,lim); lim=items[i].ly-GAP; }
      items.forEach(function(it){ it.ly=Math.max(it.ly,area.top+6); });
      const lx=area.right+14;            // 引线水平肩起点（已让开右轴刻度宽度）
      items.forEach(function(it){
        ctx.beginPath(); ctx.arc(it.px,it.py,2.6,0,Math.PI*2);
        ctx.fillStyle='#ffffff'; ctx.fill(); ctx.lineWidth=1.8; ctx.strokeStyle=it.col; ctx.stroke();
        ctx.beginPath(); ctx.globalAlpha=.7;
        ctx.moveTo(it.px,it.py); ctx.lineTo(it.px+5,it.ly); ctx.lineTo(lx,it.ly);
        ctx.lineWidth=1; ctx.strokeStyle=it.col; ctx.stroke(); ctx.globalAlpha=1;
        ctx.fillStyle=it.col;
        ctx.fillText(it.t+" "+(typeof it.v==="number"?it.v.toFixed(2):"—"), lx+4, it.ly+0.5);
      });
      // 右轴说明：只留首尾两个刻度（中间空出来给末端标注），故在其下方补一句说明这条轴只服务合计线
      if(tMeta){
        ctx.fillStyle='#94a3b8'; ctx.font='500 9px '+(Chart.defaults.font.family||'sans-serif');
        ctx.fillText(note, area.right+2, area.top+13);
        const txt="合计 "+(typeof tMeta.v==="number"?tMeta.v.toFixed(2):"—");
        ctx.font='600 10px '+(Chart.defaults.font.family||'sans-serif');
        const bw=ctx.measureText(txt).width+10, bh=15;
        let bx=tMeta.px-8-bw;                 // 默认放末点左侧（绘图区右上部是空的）
        if(bx<area.left+2) bx=tMeta.px+8;
        if(bx+bw>area.right) bx=area.right-bw;
        let by=tMeta.py-bh/2;
        if(by<area.top+1) by=area.top+1;
        if(by+bh>area.bottom-1) by=area.bottom-1-bh;
        ctx.fillStyle=col; ctx.beginPath();
        if(ctx.roundRect) ctx.roundRect(bx,by,bw,bh,4); else ctx.rect(bx,by,bw,bh);
        ctx.fill();
        ctx.fillStyle='#ffffff'; ctx.textAlign='left';
        ctx.fillText(txt,bx+5,by+bh/2+0.5);
      }
      ctx.restore();
      }
    }
  };
}

/* 末端内联标签插件：把每个序列末点（最新值）直接标在绘图区内、紧贴末点，
   不占用右侧标注槽（与 makeOpecTailPlugin 的「右侧独立列」相反）。
   国家/序列名由顶部 Chart.js 图例承担；末点只保留数值，避免标签过长溢出。
   ⚠️ 适用场景：单左轴、多序列末点同 x（最右月），标签按 y 扇出错行、限定在 plot 内；
      若右侧空间不足则把标签翻到末点左侧（右对齐），保证不溢出画布。 */
function makeInlineTailPlugin(pluginId, major){
  return {
    id:pluginId,
    afterDatasetsDraw:function(chart){
      try{ drawTail(chart); }catch(e){ if(window.console)console.warn(pluginId+" 绘制失败",e); }
      function drawTail(chart){
        const area=chart.chartArea, ctx=chart.ctx;
        if(!area) return;
        const items=[];
        chart.data.datasets.forEach(function(ds,di){
          const meta=chart.getDatasetMeta(di);
          if(!meta||meta.hidden) return;
          if(ds.yAxisID==="y2") return;          // 本图无右轴；保险跳过
          let k=-1;
          for(let i=ds.data.length-1;i>=0;i--) if(ds.data[i]!=null){k=i;break;}
          if(k<0||!meta.data[k]) return;
          const nm=major.filter(m=>m[1]===ds.label)[0];
          if(!nm) return;
          items.push({px:meta.data[k].x, py:meta.data[k].y, v:ds.data[k],
                      col:ds.borderColor, t:nm[1]});
        });
        if(!items.length) return;
        ctx.save();
        ctx.font='600 10px '+(Chart.defaults.font.family||'sans-serif');
        ctx.textBaseline='middle';
        // 扇出：垂直错行防重叠，限定在绘图区内
        const GAP=12.5;
        items.sort(function(a,b){return a.py-b.py;});
        for(let i=0;i<items.length;i++) items[i].ly=Math.max(items[i].py, i?items[i-1].ly+GAP:area.top+6);
        let lim=area.bottom-4;
        for(let i=items.length-1;i>=0;i--){ items[i].ly=Math.min(items[i].ly,lim); lim=items[i].ly-GAP; }
        items.forEach(function(it){ it.ly=Math.max(it.ly,area.top+6); });
        // 末点同 x：无右侧标注槽，故标签一律贴在末点左侧（右对齐），保证不溢出绘图区
        items.forEach(function(it){
          const txt=(typeof it.v==="number"?it.v.toFixed(2):"—");
          const w=ctx.measureText(txt).width;
          let lx=it.px-6, align='right';
          // 白心圆点
          ctx.beginPath(); ctx.arc(it.px,it.py,2.6,0,Math.PI*2);
          ctx.fillStyle='#ffffff'; ctx.fill(); ctx.lineWidth=1.8; ctx.strokeStyle=it.col; ctx.stroke();
          // 引线（dot → label 起点，仅 2px 短肩，不拉到右侧槽）
          ctx.beginPath(); ctx.globalAlpha=.7;
          ctx.moveTo(it.px,it.py); ctx.lineTo(align==='left'?lx-2:lx+2, it.ly);
          ctx.lineWidth=1; ctx.strokeStyle=it.col; ctx.stroke(); ctx.globalAlpha=1;
          // 文字（白描边保证压线仍可读）
          ctx.fillStyle=it.col; ctx.textAlign=align;
          ctx.lineWidth=3; ctx.strokeStyle='#ffffff'; ctx.lineJoin='round';
          ctx.strokeText(txt, lx, it.ly);
          ctx.fillText(txt, lx, it.ly);
          ctx.textAlign='left';
        });
        ctx.restore();
      }
    }
  };
}

function canvasBox(id, c){
  return "<canvas id='cv_"+id+"'></canvas>"+(c.source?("<div class='src'>"+c.source+"</div>"):"");
}
function moveSource(box){
  const parent=box.parentNode;
  const src=box.querySelector('.src');
  // 幂等：清除上一次渲染已移到 .box 外部的旧 .src，避免重绘时重复
  parent.querySelectorAll('.src').forEach(el=>{ if(el!==src) el.remove(); });
  if(src) parent.insertBefore(src, box.nextSibling);
}
/* 双格 ECharts 图统一版式（2026-10-10）：nonopecdoc 与 opec 两张月图**并排显示在同一行**，
   两图的 grid 必须逐像素一致（用户要求：y 轴上下对齐、整轴高度一样）。
   ⚠️ 上格 top=44 是给 OPEC 的两行图例预留的——Non-OPEC 只有单行图例，多出的留白是对齐的代价；
   若日后把 OPEC 图例压回一行，两处可同时收到 ~26。
   grid 数组每次渲染都深拷贝：避免两个 ECharts 实例共享同一引用、被 setOption 归一化时互相污染。 */
const EC2_H=400;   // 两张双格图统一总高（px）
// 上下两格**等高**（2026-10-10 追加：用户要求两个 y 轴高度差不多）：
// H 400 - 图例 44 - 下边距 48 = 308，留 18px 间隙 → 每格 145px。
// ⚠️ 下格 145px 仍够放 OPEC 的 8 条末点标签（moveOverlap shiftY 需 8×12≈96px）。
const ec2Grid=function(){
  return [{left:52,right:64,top:44,height:145},{left:52,right:64,top:207,bottom:48}]
         .map(function(g){return Object.assign({},g);});
};
function axisLineData(key, dates, opt){
  const ea=eiaAxis(key, opt);
  return ea?{labels:ea.dates,data:ea.data,ea:true}
           :{labels:dates,data:sliceN(getSeries(key),dates.length),ea:false};
}

/* ---------- 供给侧 / 需求侧 / 其他突发 的单图渲染器注册表 ----------
   分派顺序：先按 c.key、再按 c.type 查表，都不命中走 __default__（通用折线）。
   先 key 后 type 是有意的：crack 与 gdp 的 type 同为 "bar"，只能靠 key 区分。
   新增一种图表只需往这里加一项，不必再改动 renderSupplyChart 本身。 */
/* 线图左轴配置：__default__ 与 linebar（双轴）共用，保证同一序列在两种画法下刻度口径一致。
   c.yPadding 为「相对数据范围的比例」（默认 0 = 沿用 Chart.js 自动缩放）；niceY 走 niceYScale 取整刻度。 */
function lineYAxis(c, d){
  const ylabel = c.key==="vol20"?"%":c.key==="eia.gasSupplied"?"百万桶/日":(c.key && c.key.indexOf("prod")>=0) ? "百万桶/日" : "百万桶";
  const yOpt={grid:{color:"#eef2f7"},title:{display:!!ylabel,text:ylabel}};
  if(c.niceY){
    const ns=niceYScale(d, c.yPadding||0, c.yTicks||6);
    if(ns){yOpt.min=ns.min;yOpt.max=ns.max;yOpt.ticks={stepSize:ns.stepSize};}
  } else if(c.yPadding && c.yPadding>0){
    const vals=d.filter(v=>v!=null);
    if(vals.length){
      const minV=Math.min(...vals), maxV=Math.max(...vals);
      const pad=(maxV-minV)*c.yPadding;
      yOpt.min=minV>=0?Math.max(0,minV-pad):minV-pad; // 非负序列不穿 0
      yOpt.max=maxV+pad;
    }
  }
  return yOpt;
}

/* ---------- 事件竖线插件（Chart.js 内联插件）----------
   在折线图上按日期标注事件，视觉语言与 Non-OPEC DoC 图的 ECharts markLine 完全一致：
   灰色虚线（#64748b / 1.4px / 5-4 虚线）+ 顶部标签（#475569 / 10px / 600）。
   仅当 c.events 配置存在时返回插件，对其它图零副作用。
   c.events = [{date:"2026-10-07", label:"Isaias 停产 10/07"}, ...]
   ⚠️ x 定位按**真实日期在相邻周网格间线性插值**，而非吸附到最近标签——
   否则 10-07 与 10-11 这种相邻事件会落在同一根周网格、两根线重叠。 */
function makeEventVlines(c){
  const evs=(c&&c.events)||[];
  if(!evs.length) return null;
  return {
    id:"eventVlines_"+(c.id||"x"),
    afterDatasetsDraw(chart){
      const labels=chart.data.labels||[];
      const x=chart.scales&&chart.scales.x;
      const area=chart.chartArea;
      if(!labels.length||!x||!area) return;
      const ctx=chart.ctx;
      // 按真实日期插值出 x 像素：落在相邻两标签之间时线性内插，区间外的事件不显示
      function pxForDate(dateEv){
        const tEv=Date.parse(dateEv);
        if(isNaN(tEv)||tEv<Date.parse(labels[0])||tEv>Date.parse(labels.at(-1))) return null;
        const n=labels.length;
        if(n===1) return x.getPixelForValue(0);
        const first=Date.parse(labels[0]), last=Date.parse(labels[n-1]);
        if(!isNaN(first)&&tEv<=first) return x.getPixelForValue(0);
        if(!isNaN(last)&&tEv>=last) return x.getPixelForValue(n-1);
        for(let i=0;i<n-1;i++){
          const a=Date.parse(labels[i]), b=Date.parse(labels[i+1]);
          if(isNaN(a)||isNaN(b)) continue;
          if(tEv>=a&&tEv<=b){
            const pa=x.getPixelForValue(i), pb=x.getPixelForValue(i+1);
            const t=(b===a)?0:(tEv-a)/(b-a);
            return pa+(pb-pa)*t;
          }
        }
        return null;
      }
      evs.forEach(function(ev){
        const xp=pxForDate(ev.date);
        if(xp==null||isNaN(xp)) return;
        ctx.save();
        ctx.strokeStyle="#64748b"; ctx.lineWidth=1.4; ctx.setLineDash([5,4]);
        ctx.beginPath(); ctx.moveTo(xp, area.top); ctx.lineTo(xp, area.bottom); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle="#475569"; ctx.font="600 10px -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif";
        ctx.textAlign="center"; ctx.textBaseline="top";
        const lx=Math.max(area.left+24, Math.min(area.right-24, xp));
        ctx.fillText(ev.label, lx, area.top+4);
        ctx.restore();
      });
    }
  };
}

const SUPPLY_RENDERERS = {
  // 制造业 PMI：中/美/欧 多线（月度）
  // 走 ECharts 的原因：Chart.js 无 markPoint / dataZoom(slider) 原生组件，
  // 这些是「极值自动标注 + 底部滑块缩放」的一等公民能力（本图不再用 visualMap / markArea）。
  pmi: function(p){
    const {box,id,c}=p;
    if(c.ec && window.echarts){ renderPmiEcharts(box, id, c); moveSource(box); return; }  // c.ec 关闭时的 Chart.js 回落路径
    const {months,us,cn,eu}=pmiView();
    const ud=months.map((m,i)=> us[i]!=null?us[i]:null);
    const cd=months.map((m,i)=> cn[i]!=null?cn[i]:null);
    const ed=months.map((m,i)=> eu[i]!=null?eu[i]:null);
    box.innerHTML=canvasBox(id,c);
    const datasets=[
      {label:"美国 ISM",data:ud,borderColor:"#2563eb",borderWidth:2.5,fill:false,tension:.25,pointRadius:2},
      {label:"中国 PMI",data:cd,borderColor:"#dc2626",borderWidth:2.5,fill:false,tension:.25,pointRadius:2},
      {label:"欧元区 HCOB",data:ed,borderColor:"#d97706",borderWidth:2.5,fill:false,tension:.25,pointRadius:2},
      {label:"荣枯线 50",data:months.map(()=>50),borderColor:"#64748b",borderWidth:1.5,borderDash:[6,4],fill:false,pointRadius:0,tension:0,order:99}
    ];
    charts[id]=new Chart($("cv_"+id),{type:"line",data:{labels:months,datasets},
      options:{responsive:true,maintainAspectRatio:false,
        plugins:{legend:{display:true,labels:{boxWidth:12,font:{size:10}}},
          tooltip:{callbacks:{label:cx=>cx.dataset.label+"："+(cx.parsed.y!=null?cx.parsed.y.toFixed(1):"-")+" 点"}}},
        scales:{x:{grid:{display:false},ticks:xTime(12,months)},
          y:{grid:{color:"#eef2f7"},title:{display:true,text:"PMI 点（50=荣枯线）"},suggestedMin:44,suggestedMax:56,grace:"5%"}}}});
    moveSource(box);
    if(c.dataZoom) mountDataZoom(box, charts[id], months);
  },
  // IMF《WEO》全球 GDP 增速「逐期修正」（季度，1/4/7/10 月四期 × 当年/次年两条线）
  // ⚠️ 2026-10-13 替换掉原来的「全球 GDP 增速预期（年度，实际/预期分色）」柱状图 ——
  //    旧图只画最新一期的 2024–2027 四个柱子，看不到 IMF 一年四期的修订过程；
  //    新图把「水平」换成「路径」，2025 实际值改用基准参考线接住（见 renderWoeRevisions）。
  //    gdpYears / gdpValues / gdpActual 仍保留在 STATE（KPI 芯片「全球GDP预期」读 gdpValues[2]），
  //    且已改为由 pmi_gdp.py 的 WOE_VINTAGES 期次矩阵派生，不再单独硬编码。
  woeRev: function(p){
    const {box,id,c}=p;
    // 页尾 {latest} 占位符 → 由数据派生的最新期次标签（如「2026 年 10 月 13 日更新（WEO October 2026）」）。
    // ⚠️ 2026-10-13 的教训：此前页尾把期次写死在 dashboard.js，改了数值却漏改文案。
    //    现在期次矩阵是唯一事实源，这里只做一次占位符替换，任何期次都不会再出现"数值新、文案旧"。
    const meta=(STATE.imfWoeMeta&&typeof STATE.imfWoeMeta==="object")?STATE.imfWoeMeta:{};
    const cc=Object.assign({},c,{source:(c.source||"").replace("{latest}",meta.latestLabel||"最新期次")});
    if(cc.ec && window.echarts){ renderWoeRevisions(box, id, cc); moveSource(box); return; }
    // ECharts 未加载时的回落：Chart.js 双线图（保底可用，不白屏）
    const months=(STATE.imfWoeMonths||[]).slice();
    const lines=weoLines(STATE);
    box.innerHTML=canvasBox(id,cc);
    charts[id]=new Chart($("cv_"+id),{type:"line",data:{labels:months,datasets:lines.map((t,i)=>({label:t.year+" 增速预测",data:t.data,borderColor:t.color,
        borderWidth:2.5,borderDash:i?[6,4]:[],fill:false,tension:.2,pointRadius:3}))},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:"index",intersect:false},
      plugins:{legend:{display:true,labels:{boxWidth:12,font:{size:10}}},
        tooltip:{callbacks:{label:cx=>cx.dataset.label+"："+(cx.parsed.y!=null?cx.parsed.y.toFixed(1):"-")+" %"}}},
      scales:{x:{grid:{display:false},ticks:xTime(8,months)},
        y:{grid:{color:"#eef2f7"},title:{display:true,text:"% 同比"}}}}});
    moveSource(box);
  },
  crack: function(p){
    const {box,id,c,col}=p;
    const {rows}=retailView();
    const mk=demandMonths([...rows.keys()]),mv=mk.map(m=>rows.get(m).value);
    box.innerHTML=canvasBox(id,c);
    charts[id]=new Chart($("cv_"+id),{type:"bar",data:{labels:mk,datasets:[{data:mv,backgroundColor:col+"cc",borderRadius:4,maxBarThickness:48}]},
      options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{callbacks:{label:cx=>"零售－WTI "+cx.parsed.y.toFixed(2)+" 美元/桶 · "+rows.get(mk[cx.dataIndex]).n+" 个交易日"}}},
        scales:{x:{grid:{display:false},ticks:Object.assign(xTime(10,mk),{font:{size:10}})},y:{grid:{color:"#eef2f7"},title:{display:true,text:"$/bbl"}}}}});
    moveSource(box);
  },
  // 炼厂开工率（美国）/ 原油加工量（中国）：双轴
  refinery: function(p){
    const {box,id,c,col}=p;
    const us=utilizationView(),cn=chinaRates(true);
    const months=demandMonths([...us.keys()],[...cn.keys()]);
    const ud=months.map(m=>us.get(m)?.value??null);
    const cd=months.map(m=>cn.get(m)?.value??null);
    const hasCn=cd.some(v=>v!=null);
    box.innerHTML=canvasBox(id,c);
    const datasets=[{label:"美国炼厂开工率 (%)",data:ud,borderColor:col,borderWidth:2.5,fill:false,tension:.25,pointRadius:3,yAxisID:"y"}];
    if(hasCn){datasets.push({label:"中国加工量 (万吨/日)",pointStyle:months.map(m=>cn.get(m)?.joint?"rectRot":"circle"),data:cd,borderColor:"#0891b2",borderWidth:2,fill:false,tension:.25,pointRadius:3,yAxisID:"y1"});}
    charts[id]=new Chart($("cv_"+id),{type:"line",data:{labels:months,datasets},
      options:{responsive:true,maintainAspectRatio:false,interaction:{mode:"index",intersect:false},
        plugins:{legend:{display:true,labels:{boxWidth:12,font:{size:10}}},
          tooltip:{callbacks:{label:cx=>{
            const m=months[cx.dataIndex];
            if(cx.dataset.yAxisID==="y"){
              const r=us.get(m);
              return "美国 "+r.value.toFixed(1)+"% · "+r.n+" 周均值 · 末周 "+r.day;
            }
            const r=cn.get(m);
            return ["中国 "+r.label,r.detail];
          }}}},
        scales:{x:{grid:{display:false},ticks:xTime(12,months)},
          y:{position:"left",grid:{color:"#eef2f7"},title:{display:true,text:"%"},suggestedMin:80,suggestedMax:100},
          y1:{position:"right",grid:{display:false},title:{display:hasCn,text:"万吨/日"},display:hasCn}}}});
    moveSource(box);
  },
  __default__: function(p){
    const {box,id,c,col,dates,fillFn,xTicks}=p;
    // 其他突发维度：区间随 ALL/1y 切换（dates 已是相应窗口）；其余维度维持 所选日期
    const r = (p.key==="other") ? dates.length : RANGE;
    let plotDates, d;
    if(c.key && c.key.indexOf("eia.")===0){
      const ea=eiaAxis(c.key, c);
      plotDates=ea?ea.dates:dates; d=ea?ea.data:sliceN(getSeries(c.key),r);
    } else {
      plotDates=dates; d=sliceN(getSeries(c.key),r);
    }
    const yOpt=lineYAxis(c,d);
    box.innerHTML=canvasBox(id,c);
    // 所有时间轴统一走 fmtX：年月 → 24/01，年月日 → 24/01/05
    const xTickCfg=xTicks(plotDates===dates?8:12, plotDates);
    const vlines=makeEventVlines(c);
    charts[id]=new Chart($("cv_"+id),{type:"line",data:{labels:plotDates,datasets:[
      {label:c.title.split(" ")[0],data:d,borderColor:col,borderWidth:2,fill:!c.level,backgroundColor:fillFn,tension:.25,pointRadius:0}]},
      options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},baseNote:{on:!!c.level},
        endTag:{on:true,n:(c.key==="eia.prod"||c.key==="eia.gasSupplied")?2:1}},
        scales:{x:{grid:{display:false},ticks:xTickCfg},y:yOpt}},
      plugins: vlines?[vlines]:[]});
    moveSource(box);
  }
};

/* ---------- 空数据守卫 ----------
   2026-10-07 故障：SPR 图「首屏正常、点『拉取实时』后整张图空白」。
   根因是前端序列 id 表漏了 spr，实时拉取后 STATE.eia.spr 不存在，
   eiaAxis() 回退 null → __default__ 用空数组当数据集 → 画布什么都没画（静默空白）。
   这类失败之前只能靠肉眼发现、靠猜，现在统一兜底：
   渲染后若某个图**所有数据集的非空点数都是 0**，就销毁图表、换成明确的占位文案。
   ⚠️ 必须在 fn(p) 之后跑（Chart 建好才知道数据）；且必须 destroy 旧实例，
      否则 resize / 绘制插件还会往已经从 DOM 摘掉的 canvas 上画。 */
function guardEmpty(id, c){
  const ch=charts[id];
  if(!ch)return;
  let nn=0;
  ((ch.data&&ch.data.datasets)||[]).forEach(function(ds){
    ((ds&&ds.data)||[]).forEach(function(v){ if(v!=null && !isNaN(v)) nn++; });
  });
  if(nn>0)return;
  try{ ch.destroy(); }catch(e){}
  delete charts[id];
  const box=$("box_"+id);
  const key=(c&&c.key)||"";
  if(box) box.innerHTML="<div class='nodata'>本图暂无数据"+
    (key?("<span>序列 \u201C"+key+"\u201D 在当前数据源里取不到值</span>"):"")+
    "</div>";
  // 诊断按 key 分流：eia.* 才是「序列可能漏登记」的场景（2026-10-07 SPR 故障），
  // 其余（vol20 / 事件条等）大多只是窗口内确实没有事件/样本不足，别把人往 EIA 上带偏。
  const hint = key.indexOf("eia.")===0
    ? " 若发生在「拉取实时」之后：检查 src/fetch/supply/eia_weekly.py 的 EIA_SERIES 是否已包含该序列、"+
      "以及构建产物里的 EIA_SERIES 常量是否与之一致（跑 node tools/check_eia_series.js）。"
    : " 常见原因：当前窗口内没有事件 / 样本不足（如 vol20 需要 CONST.volWindow 个交易日）。";
  console.error("[dashboard] 图 "+id+" 数据为空（key="+(key||"-")+"），已渲染占位提示。"+hint);
}

/* 分组单图渲染入口：只负责准备上下文并查表，具体画法都在 SUPPLY_RENDERERS 里。 */
function renderSupplyChart(key, g, c, col, dates){
  const id=key+"_"+g.id+"_"+c.id;
  const box=$("box_"+id);
  if(!box)return;
  if(charts[id])charts[id].destroy();
  const p={
    box:box, id:id, c:c, col:col, dates:dates, key:key,
    // 面积填充：供给图通过 c.fillAlpha 开启轻量化纯色，未配置则回落默认垂直渐变
    fillFn:(ctx)=>vg(ctx,col,c.fillAlpha),
    // 传 lb（标签数组）即自动挂 fmtX 回调，统一走 x 轴时间格式
    xTicks:(n,lb)=>xTime(n,lb,c.xSlant)
  };
  const fn=SUPPLY_RENDERERS[c.key] || SUPPLY_RENDERERS[c.type] || SUPPLY_RENDERERS.__default__;
  fn(p);
  guardEmpty(id, c);   // 统一兜底：宁可显示「暂无数据」，也不要一张什么都没有的空白画布
}

/* __RESEARCH__ */

/* ---------- master render (lazy: only build active tab at init) ---------- */
function renderTop(){
  $("asof").textContent=(STATE===SNAPSHOT?"快照模式":"更新后")+" · 行情截至 "+STATE.kpis.latest_date;

}
function renderScope(){
  const outlook=currentTab==="outlook";
  $("periods").hidden=outlook;
  $("calendar").textContent=(outlook?"预测按报告期展示":STATE.meta.calendarApprox?"旧快照按工作日近似，含部分节假日":"按原始观测日计算")+"　·　快照生成 "+SNAPSHOT.meta.built;
  const periods=[[1,"1M"],[3,"3M"],[6,"6M"],[12,"1Y"],[36,"3Y"],[0,"全部"]];
  if(["supply","demand"].includes(currentTab)||periodMonths===60)periods.splice(-1,0,[60,"5Y"]);
  $("periods").innerHTML=periods.map(([m,t])=>
    `<button aria-pressed="${periodMonths===m}" onclick="setRange(${m})">${t}</button>`).join("");
  const dates=windowDates();
  $("scope").textContent=outlook?"机构预测 · 报告月与目标年度分别列示":
    "日线 "+dates[0]+" 至 "+STATE.kpis.latest_date+
    (currentTab==="supply"?"　·　库存周线、产量、剩余产能及钻井历史跟随区间，季节性与预测独立显示":
    currentTab==="demand"?"　·　日周趋势跟随区间，月度趋势按各图末月回溯，季节性与 WEO 独立显示":
    currentTab==="corr"?"　·　区间按配对终点筛选，滚动统计可引用起点前数据":
    currentTab==="other"?"　·　按 Brent 有效观测日统计":
    currentTab==="macro"?"　·　图表跟随区间，右侧显示最新观测，变化按有效观测期计算":
    currentTab==="geo"?"　·　趋势按原生观测日展示，季节性独立显示，右侧为最新读数":
    currentTab==="overview"?"　·　卡片显示固定周期变化，曲线为近 30 个观测日":"");
}
function renderTab(key){
  renderScope();
  Research.analysis.render(key,STATE);
  if(typeof OilHistory!=="undefined")OilHistory.render(key,STATE!==SNAPSHOT);
  if(key==="overview"){renderOverview();return;}
  if(DIMS[key]){
    if(key==="geo"||key==="macro"||key==="other"){Research[key].render();return;}
    if(key==="demand"){Research.demand.render();return;}

    renderDimCharts(key);
    if(key==="supply")Research.season(key);
    if(key==="supply"){Research.oecd();Research.production();Research.capacity.render();}
  }
  else if(key==="corr"){ Research.correlation(); }
  else if(key==="outlook"){ Research.forecast(); }
  // 卡片徽章在 buildPanels 时已建好 DOM，但值随数据刷新变化 → 每次渲染后重填
  fillStats();
  $("p_"+key).querySelectorAll(".src").forEach(el=>{
    if(el.querySelector("details"))return;
    const details=document.createElement("details"),summary=document.createElement("summary");
    summary.textContent="数据来源与说明";
    details.append(summary,...el.childNodes);
    el.append(details);
  });
}
function renderAll(){
  updateWindow(periodMonths);
  renderTop();
  renderTab(currentTab);   // 懒渲染：初始化只构建当前激活维度，其余切到时再渲染
}

function setRange(months){
  periodMonths=months;
  renderAll();
}
function switchTab(key,el){
  currentTab=key;
  window.scrollTo({top:0,behavior:"instant"});
  document.querySelectorAll("#tabs button").forEach(b=>b.classList.remove("on"));
  if(el){el.classList.add("on");}
  else{const tb=document.querySelector('#tabs button[data-d="'+key+'"]');if(tb)tb.classList.add("on");}
  document.querySelectorAll(".panel").forEach(p=>p.classList.remove("on"));
  $("p_"+key).classList.add("on");
  renderTab(key);   // 切到该维度/视图时再构建图表，避免一次性渲染全部面板拖慢加载
}

document.addEventListener("click",e=>{
  const key=e.target.closest("[data-risk-open]")?.dataset.riskOpen;
  if(key&&DRIVER_WEIGHTS[key]){e.preventDefault();Research.visit("overview","home_riskTrend",{homeScope:key,dimMode:"trend"});}
});

/* ---------- live fetch ---------- */
async function loadLive(){
  const key=(API_KEYS.fred||"").trim();
  if(!key){$("status").textContent="未配置 FRED API Key（src/config.py 或环境变量 FRED_KEY）";return;}
  if(window.location.protocol==="file:"){$("status").textContent="离线模式，请通过本地服务更新";return;}
  $("status").textContent="拉取实时数据中…";
  /* 2026-10-22 故障隔离（此前 FRED 一挂就 throw，价格与 EIA 周度根本没机会执行）：
     三个源各自独立 try/catch —— FRED 宏观 / 价格 / EIA 周度。
     任一源失败只让它自己取不到数据（记入 failed），后续源照常拉取、照常渲染，
     状态栏标注缺失项。仅当「日期轴完全建不出来」（油价全无）才算整次失败。 */
  const failed=[];
  const noteFail=(s)=>{if(failed.indexOf(s)<0)failed.push(s);};
  const stale=[];
  const noteStale=(s)=>{if(stale.indexOf(s)<0)stale.push(s);};
  // 2026-10-08：价格（Brent/WTI）改走 **EIA 日度**。FRED 的 DCOILBRENTEU/DCOILWTICO
  // 是 EIA 这两条的转载（同值），但 FRED 每周才批量补更一次 —— 价格若仍走 FRED，
  // 「拉取实时」会拿回比快照更旧的数据。FRED 这里只留宏观与汽油价。
  const ids={dxy:"DTWEXBGS",dff:"DFF",dgs10:"DGS10",gas:"GASREGW"};
  // ---- 源 1：FRED 宏观与汽油价（失败 → 仅该源缺失，继续） ----
  let map={};
  try{
    const fr=await fetch(`/api/fred?key=${encodeURIComponent(key)}&ids=${Object.values(ids).join(",")}&start=__START_DATE__`);
    const fj=await fr.json();
    if(!fr.ok||fj.error)throw new Error(fj.error||("FRED代理错误 "+fr.status));
    map=fj.map||{};
  }catch(e){
    console.warn("[dashboard] FRED 宏观拉取失败，该组序列回落快照：",e);
    // 快照回落（与 computeDerived 里 EIA 周度的「底稿」同思路）：
    // crack = 汽油零售价×42 − WTI，而汽油零售价只走 FRED（GASREGW）。若这里把 map 留空，
    // 拉取「成功」后 gas 全 null → crack 全 null → guardEmpty 判「本图暂无数据」
    // （2026-10-22 FRED 维护期实测，用户截图）。按日期把 SNAPSHOT 宏观序列填回 map，
    // 派生链（crack / z 分数 / 相关矩阵）照常工作；状态栏以「=快照」标注非实时。
    const S=(typeof SNAPSHOT!=="undefined"&&SNAPSHOT)||{};
    const sd=S.dates||[];
    for(let i=0;i<sd.length;i++){
      for(const k in ids){
        const v=S[k]?S[k][i]:null;
        if(v!=null){ (map[sd[i]]=map[sd[i]]||{})[ids[k]]=v; }
      }
    }
    noteStale("FRED宏观");
  }
  // ---- 源 2：价格（EIA 日度，内部失败回落 FRED；两者都空 → 仅该源缺失，继续） ----
  const eiakey=(API_KEYS.eia||"").trim();
  let pm={__src:""};
  try{
    pm=await fetchPrices(eiakey,key);
  }catch(e){
    console.warn("[dashboard] 价格拉取失败（仅该源缺失）：",e);
    noteFail("油价");
  }
  if(!Object.keys(pm.brent||{}).length)noteFail("油价");
  if(!Object.keys(pm.wti||{}).length)noteFail("WTI");
  for(const k in ids){
    if(Object.values(map).some(row=>row?.[ids[k]]!=null))continue;
    const a=SNAPSHOT[k]||[];
    if(!a.some(Number.isFinite)){noteFail(k);continue;}
    SNAPSHOT.dates.forEach((d,i)=>{
      if(a[i]!=null)(map[d]??={})[ids[k]]=a[i];
    });
    noteStale(k);
  }

  // Merge partial native responses before alignment. Never infer native dates from filled arrays.
  for(const k of ["dxy","dff","dgs10"]){
    if(stale.includes("FRED宏观")||stale.includes(k))continue;
    const old=SNAPSHOT.macroNative?.[k]?.values||{};
    const latest=Object.keys(map).filter(d=>Number.isFinite(map[d]?.[ids[k]])).sort().at(-1);
    if(!latest||latest<Object.keys(old).sort().at(-1))noteStale(k);
    for(const [d,v] of Object.entries(old))(map[d]??={})[ids[k]]??=v;
  }
  // 日期轴 = FRED 并集 ∪ EIA 日度价格日期。
  // ⚠️ 必须按 START_DATE 过滤：EIA 序列从 2006 年起，不过滤会把日轴拉长 20 年
  //    （python 侧 prices._fetch_eia_daily 有同样的过滤，两边要一起保留）。
  const dset=new Set();
  for(const d in map) if(d>="__START_DATE__") dset.add(d);
  for(const k of ["brent","wti"]) for(const d in (pm[k]||{})) if(d>="__START_DATE__") dset.add(d);
  let dates=Array.from(dset).sort();
  // 日期轴是各序列的并集，末尾常有 1~2 天只有个别序列（如 DFF / OVX）已发布、
  // 而 Brent / WTI 尚未出数。在这种"补尾日"上算出的分数是残缺的

  // 与快照口径保持一致：裁掉尾部 Brent 仍为空的日期，"截至"即最后一个有真实行情的日子。
  while(dates.length && !(pm.brent&&pm.brent[dates[dates.length-1]]!=null)) dates.pop();
  // 只有「日期轴建不出来」才是整次失败：没有油价就没有行情轴，无法派生任何分数。
  // 有别于单源缺失 —— 此时其余源已照常取到，故在状态栏点名，而不是整页报错。
  if(!dates.length){
    console.error("[dashboard] 无法构建日期轴：油价为空",failed);
    $("status").textContent="拉取失败：未取到油价，无法构建日期轴"
      +(failed.length?"（失败源："+failed.join("/")+"）":"");
    return;
  }
  try{
    // 与 Python src/common/series.py::align 同口径：前向填充（轴首端未知区间保留 null）。
    // ⚠️ 不做填充会让周度序列（GASREGW 每周一更新）在日轴上约 80% 为空，
    //    进而使 crack 在 252 日窗口内的有效样本 < SCORE_MIN_PERIODS(60)，
    //    z-score 置 null → 供给/需求维度塌回中性 50，综合分严重失真。
    const ffill=a=>{let last=null;return a.map(v=>{if(v!=null)last=v;return last;});};
    const get=s=>ffill(dates.map(d=>map[d]&&map[d][ids[s]]!=null?map[d][ids[s]]:null));
    const getP=k=>ffill(dates.map(d=>pm[k]&&pm[k][d]!=null?pm[k][d]:null));
    const sessions={};
    for(const k of ["brent","wti","dxy"]){
      const days=(stale.includes("FRED宏观")||stale.includes("dxy")) && k==="dxy"
        ?new Set(SNAPSHOT.sessions.dxy.map(i=>SNAPSHOT.dates[i])):null;
      sessions[k]=dates.flatMap((d,i)=>(days?days.has(d):k==="dxy"?map[d]?.[ids[k]]!=null:pm[k]?.[d]!=null)?[i]:[]);
    }
    const macroNative={};
    for(const k of ["dxy","dff","dgs10"]){
      const old=SNAPSHOT.macroNative?.[k]||{};
      const raw=stale.includes("FRED宏观")||stale.includes(k)?[]:
        Object.keys(map).filter(d=>Number.isFinite(map[d]?.[ids[k]])&&d<=dates.at(-1)).sort();
      const values={...old.values,...Object.fromEntries(raw.map(d=>[d,map[d][ids[k]]]))};
      macroNative[k]=!raw.length||raw.at(-1)<Object.keys(values).sort().at(-1)?
        {...old,values,cached:true}:{values,cached:false,source:"API",success:new Date().toISOString().slice(0,10)};
    }
    const series={dates,sessions,macroNative,calendarApprox:(stale.includes("FRED宏观")||stale.includes("dxy"))&&SNAPSHOT.meta.calendarApprox,brent:getP("brent"),wti:getP("wti"),dxy:get("dxy"),dff:get("dff"),dgs10:get("dgs10"),gas:get("gas")};
    // ---- 源 3：EIA 周度（库存/产量；失败 → 仅该源缺失，仍有价格与宏观可渲染） ----
    let eia=null;
    if(eiakey){
      try{eia=await fetchEIA(eiakey,dates);}
      catch(e2){console.warn("[dashboard] EIA 周度拉取失败（仅该源缺失）",e2);noteFail("EIA周度");}
    }
    // OPEC 月度原油产量（来自 MOMR PDF，静态嵌入快照），无需实时拉取；computeDerived 回落 SNAPSHOT 取值。
    if(!eia?.dates?.length){eia=null;noteStale("EIA周度");}
    else for(const k of Object.keys(EIA_SERIES.ids)){
      if(!eia.weekly[k]?.some(Number.isFinite))noteFail(k);
    }
    STATE=computeDerived(series,eia);
    STATE.kpis.latest_date=dates[dates.length-1];STATE.kpis.n=dates.length;

    renderAll();
    $("status").textContent=(stale.length||failed.length?"部分更新":"行情已更新")+"（截至 "+dates[dates.length-1]+"）"
      +" · 地缘及报告沿用快照"+(eia?" · 含EIA":"")+(pm.__src?" · 油价"+pm.__src:"")
      +(stale.length?" · "+stale.join("/")+"=快照":"")
      +(failed.length?" · ⚠ 缺失："+failed.join("/"):"");
  }catch(e){
    // 三个拉取源已各自隔离，走到这里只会是派生/渲染异常，故不再笼统报「拉取失败」。
    console.error("[dashboard] 派生/渲染异常：",e);
    const msg=(e&&e.message)!=null?e.message:String(e);
    // 具体错误详情保留在 Console，避免状态栏被长错误撑爆
    const isRespErr=/json|response|unexpected\s+token|parse|syntax/i.test(msg);
    $("status").textContent="渲染失败："+(isRespErr?"响应解析异常":msg);
  }
}
/* 拉 Brent / WTI **日度**价：优先 EIA 日度，失败整体回落 FRED。
   与 python src/fetch/prices.py::fetch() 同策略：
   ⚠️ 任一条拿不到就**两条一起**回落 —— 两条同源，只回落一条会让 BW 价差
      变成「新 vs 旧」的假价差，回落后也要先清掉 EIA 的残留避免混源。
   ⚠️ /api/eia 返回 {series_id:{date:value}}，/api/fred 返回 {date:{series_id:value}}，
      两个代理的嵌套顺序相反，别照抄。
   返回对象里的 __src 仅用于状态栏标注，不参与序列计算。 */
async function fetchPrices(eiakey,fredkey){
  const out={__src:""};
  const ids=(EIA_PRICE_IDS&&EIA_PRICE_IDS.ids)||{};
  const fb=(EIA_PRICE_IDS&&EIA_PRICE_IDS.fallback)||{};
  const lastDate=o=>{const ks=Object.keys(o||{}).sort();return ks.length?ks[ks.length-1]:null;};
  // 两序列最小末日：EIA 的 WTI(RWTC) 发布常比 Brent 晚，只看 brent 会误判「已最新」
  const pairEdge=o=>{const a=lastDate(o&&o.brent),b=lastDate(o&&o.wti);return (a&&b)?(a<b?a:b):null;};
  // 取 FRED 回落价（brent/wti），供「较新者优先」对比；失败返回 null
  async function fredPrices(){
    if(!fredkey||!Object.keys(fb).length) return null;
    try{
      const r2=await fetch(`/api/fred?key=${encodeURIComponent(fredkey)}&ids=${Object.values(fb).join(",")}&start=__START_DATE__`);
      const j2=await r2.json();
      if(!r2.ok||j2.error) return null;
      const m=j2.map||{}; const o={};
      for(const k in fb){
        const sid=fb[k];const s={};
        for(const d in m){if(m[d]&&m[d][sid]!=null)s[d]=m[d][sid];}
        o[k]=s;
      }
      return o;
    }catch(e){console.warn("[dashboard] FRED 价格回落失败",e);return null;}
  }
  if(eiakey&&Object.keys(ids).length){
    try{
      // ⚠️ 2026-11-27：**不带 &length**。实测 EIA 的 length 参数返回陈旧分页且慢 10 倍
      //    （length=1500 约 22s、末日停在 11-17；无 length 2s 返回全量 5000 条、末日最新）。
      //    前端下方按 __START_DATE__ 过滤即可。
      const r=await fetch(`/api/eia?key=${encodeURIComponent(eiakey)}&ids=${Object.values(ids).join(",")}`);
      const j=await r.json();
      if(r.ok&&!j.error){
        const raw=j.map||{};
        for(const k in ids) out[k]=raw[ids[k]]||{};
        if(Object.keys(out.brent||{}).length&&Object.keys(out.wti||{}).length){
          // 「较新者优先」：EIA 可能返回陈旧副本；对比 FRED 的两序列最小末日，
          // FRED 更新则整体改用 FRED（同值同源，brent/wti 不混用）。
          const eiaEdge=pairEdge(out);
          const fp=await fredPrices();
          const fredEdge=fp?pairEdge(fp):null;
          if(fredEdge&&eiaEdge&&fredEdge>eiaEdge){
            for(const k in fb) delete out[k];
            for(const k in fb) out[k]=fp[k];
            out.__src="FRED回落";
            return out;
          }
          out.__src="EIA日度";return out;
        }
      }
    }catch(e){console.warn("[dashboard] EIA 价格拉取失败，回落 FRED",e);}
  }
  for(const k in fb) delete out[k];
  const fp=await fredPrices();
  if(fp){for(const k in fb) out[k]=fp[k];out.__src="FRED回落";return out;}
  return out;
}
async function fetchEIA(key,dates){
  // id 表来自构建注入的 EIA_SERIES（python 唯一事实源），与 python 抓取同口径：
  // 缺一个序列 = 实时拉取后该图空白，所以这里绝不允许再手抄一份。
  // ⚠️ 这张表**只放周度序列**：日度油价在 EIA_PRICE_IDS，混进来会把周轴撑成日轴。
  const ids=EIA_SERIES.ids;
  const r=await fetch(`/api/eia?key=${encodeURIComponent(key)}&ids=${Object.values(ids).join(",")}`);
  const j=await r.json();
  if(!r.ok||j.error)throw new Error(j.error||("EIA代理错误 "+r.status));
  const raw=j.map||{};
  // 原生周度坐标轴：EIA 库存/产量均为「周报、每周更新一次」。所有序列共享同一周度网格
  const seen=new Set(); const eiaDates=[];
  for(const k in ids){ const m=raw[ids[k]]||{}; for(const p of Object.keys(m)) if(!seen.has(p)){seen.add(p);eiaDates.push(p);} }
  eiaDates.sort();
  const map={}; const weekly={};
  for(const k in ids){
    const m=raw[ids[k]]||{};
    // 日度对齐（前向填充）：供 KPI使用
    const arr=[];let last=null;
    for(const d of dates){if(m[d]!=null)last=m[d];arr.push(last);}
    // util（%）不在 EIA_MILLION 里 = 不除 1000，与 python MILLION_UNITS 同口径
    map[k]=EIA_MILLION.has(k)?arr.map(v=>v==null?null:v/1000):arr;
    // 原生周度（仅真实点，不做前向填充）：供图表「周轴」使用，实时拉取后会自动延伸
    weekly[k]=eiaDates.map(d=> m[d]!=null ? (EIA_MILLION.has(k)? m[d]/1000 : m[d]) : null);
  }
  // 派生序列（python eia_weekly.build_axes 同口径，见 DERIVED）：
  //   含SPR原油总库存 = 全美商业原油(ex-SPR) + SPR。不单独 fetch，靠恒等推出，
  //   免得「同一事实抄两处」再出现静默失效（2026-10-07 那次的根因）。
  // 快照态由 python 算、实时态由这里算，两边都必须有，否则开页拉取后该键会消失。
  if(map.total&&map.spr)map.gross=map.total.map((v,i)=>(v==null||map.spr[i]==null)?null:v+map.spr[i]);
  if(weekly.total&&weekly.spr)weekly.gross=weekly.total.map((v,i)=>(v==null||weekly.spr[i]==null)?null:v+weekly.spr[i]);
  return {map, dates:eiaDates, weekly};
}
function resetSnapshot(){STATE=SNAPSHOT;renderAll();$("status").textContent="已恢复快照";}

/* ---------- JS-side derive (mirror python) ---------- */
function computeDerived(S, EIA){
  const {dates}=S;const n=dates.length;
  // ⚠️ 2026-10-11「OPEC 原油产量」图换源（MOMR 表 5-7 12 国 → STEO 表 3d 11 国）后，
  //    旧键 opecMonths/opecMonthly/opecMonthlyCountries 已随 build_dataset 移除；
  //    图与徽章现走 steoMonths / steoOpecMonthly / steoOpecMembers（见下方 STEO 块）。
  // ⚠️ 2026-10-11「OPEC 原油产量」与「Non-OPEC DoC 原油产量」双图换源（MOMR → STEO 表 3d）：
  //    旧键 opecMonths/opecMonthly/opecMonthlyCountries 与 nonOpecDoCMonths/nonOpecDoCTotal/
  //    nonOpecDoCCountries 已随 build_dataset 移除；两图现走下方 steoOpecMembers / steoDocMembers
  //    （合计使用 steoOpecMonthly / steoDoCTotal，按历史月截断）。
  // 全球月度（EIA STEO 官方 API 的 COPR_* 序列，月度 2022-01~2027-12 共 72 个月；
  // 2026-10-10 起由**季度**改**月度**，2026-10-16 起由「手工下载 base tables xlsx」改为
  // **实时 API**（随 dataset 步骤刷新，旧季度键已整体移除）。
  const steoMonths=(S.steoMonths&&S.steoMonths.length)?S.steoMonths:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.steoMonths)||[];
  const steoWorldMonthly=(S.steoWorldMonthly&&S.steoWorldMonthly.length)?S.steoWorldMonthly:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.steoWorldMonthly)||[];
  const steoOpecMonthly=(S.steoOpecMonthly&&S.steoOpecMonthly.length)?S.steoOpecMonthly:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.steoOpecMonthly)||[];
  const steoNonOpecMonthly=(S.steoNonOpecMonthly&&S.steoNonOpecMonthly.length)?S.steoNonOpecMonthly:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.steoNonOpecMonthly)||[];
  // 预测边界：forecastStart="2026-10" / forecastIndex=57（由 API 分国行最后非空月
  // = lastHistorical 2026-09 推导，不再依赖 xlsx 的 Dates 表）。
  // ⚠️ 标量 0 是合法值，判空必须用 !=null，不能写成 (S.x||...) —— 那会把 0 吞掉。
  const _sc=(k)=>(S[k]!=null)?S[k]:((typeof SNAPSHOT!=="undefined"&&SNAPSHOT[k]!=null)?SNAPSHOT[k]:null);
  const steoForecastStart=_sc("steoForecastStart"), steoForecastIndex=_sc("steoForecastIndex");
  const steoLastHistorical=_sc("steoLastHistorical");
  const steoWorldMeta=(S.steoWorldMeta&&S.steoWorldMeta.length)?S.steoWorldMeta:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.steoWorldMeta)||"";
  // OPEC 11 国分项（EIA STEO API 的 COPR_* 序列；2026-10-11 起供「OPEC 原油产量」图）。
  // {中文名: [72 值]}，与 steoMonths 同轴；分国行仅历史段有值（预测月为 null）。
  const steoOpecMembers=(S.steoOpecMembers&&Object.keys(S.steoOpecMembers).length)?S.steoOpecMembers:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.steoOpecMembers)||{};
  // OPEC+ 非 OPEC 参与国（DoC）10 国分项 + 合计（EIA STEO API 的 COPR_* 序列；
  // 2026-10-11 起供「Non-OPEC DoC 原油产量」图）。{中文名: [72 值]}，分国仅历史段有值；
  // 合计（COPR_OPECPLUS_OTHER）为纯数组 72 值，含预测段。
  const steoDocMembers=(S.steoDocMembers&&Object.keys(S.steoDocMembers).length)?S.steoDocMembers:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.steoDocMembers)||{};
  const steoDoCTotal=(S.steoDoCTotal&&S.steoDoCTotal.length)?S.steoDoCTotal:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.steoDoCTotal)||[];
  // OPEC 有效剩余产能（EIA STEO COPS_OPEC_R05，月度；静态，失败回落快照）
  const opecSpareMonths=(S.opecSpareMonths&&S.opecSpareMonths.length)?S.opecSpareMonths:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.opecSpareMonths)||[];
  const opecSpare=(S.opecSpare&&S.opecSpare.length)?S.opecSpare:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.opecSpare)||[];
  // Brent 月均价（{YYYY-MM: v}，2015 起）—— 叠加在剩余产能图上做双轴对照。
  // ⚠️ 对象型静态键同样要「GROUPS + computeDerived」双登记：只写 dataio.GROUPS 时，
  //    开页自动拉取后 STATE 被 computeDerived 整体替换，右轴价格线会整条消失。
  const brentMonthly=(S.brentMonthly&&Object.keys(S.brentMonthly).length)?S.brentMonthly:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.brentMonthly)||{};
  // 全球钻井平台数（Baker Hughes World Rig Count，静态；优先 series，失败回落快照）
  const rigMonths=(S.rigMonths&&S.rigMonths.length)?S.rigMonths:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.rigMonths)||[];
  const rigWorld=(S.rigWorld&&S.rigWorld.length)?S.rigWorld:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.rigWorld)||[];
  // OECD 商业原油库存（OPEC MOMR Table 9-1 转引 IEA，静态；优先 series，失败回落快照）
  const oecdMonths=(S.oecdMonths&&S.oecdMonths.length)?S.oecdMonths:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.oecdMonths)||[];
  const oecdCrude=(S.oecdCrude&&S.oecdCrude.length)?S.oecdCrude:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.oecdCrude)||[];
  // 成品油/石化产品库存（MOMR 表 9-1 的 Products 行）。⚠️ 2026-10-06 修：本键此前只登记在
  // dataio.GROUPS，漏了 computeDerived —— 首屏 STATE=SNAPSHOT 能取到，但开页自动拉取
  // （setTimeout loadLive）后 STATE 被 computeDerived 整体替换，成品油折线就消失了。
  // 静态数据必须「GROUPS + computeDerived」双登记，缺一即在此类刷新后丢键。
  const oecdProducts=(S.oecdProducts&&S.oecdProducts.length)?S.oecdProducts:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.oecdProducts)||[];
  const oecdTotal=(S.oecdTotal&&S.oecdTotal.length)?S.oecdTotal:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.oecdTotal)||[];
  // 美国战略石油储备 SPR（EIA 周度石油周报 API PET.WCSSTUS1.W，月末口径；回落快照）
  const usSprMonths=(S.usSprMonths&&S.usSprMonths.length)?S.usSprMonths:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.usSprMonths)||[];
  const usSpr=(S.usSpr&&S.usSpr.length)?S.usSpr:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.usSpr)||[];
  const usUtilMonths=(S.usUtilMonths&&S.usUtilMonths.length)?S.usUtilMonths:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.usUtilMonths)||[];
  const usUtil=(S.usUtil&&S.usUtil.length)?S.usUtil:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.usUtil)||[];
  const cnProcMonths=(S.cnProcMonths&&S.cnProcMonths.length)?S.cnProcMonths:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.cnProcMonths)||[];
  const cnProc=(S.cnProc&&S.cnProc.length)?S.cnProc:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.cnProc)||[];
  const cnImportMonths=(S.cnImportMonths&&S.cnImportMonths.length)?S.cnImportMonths:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.cnImportMonths)||[];
  const cnImport=(S.cnImport&&S.cnImport.length)?S.cnImport:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.cnImport)||[];
  // 制造业 PMI 中/美/欧（月度，静态；回落快照）
  const pmiMonths=(S.pmiMonths&&S.pmiMonths.length)?S.pmiMonths:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.pmiMonths)||[];
  const pmiUS=(S.pmiUS&&S.pmiUS.length)?S.pmiUS:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.pmiUS)||[];
  const pmiChina=(S.pmiChina&&S.pmiChina.length)?S.pmiChina:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.pmiChina)||[];
  const pmiEuro=(S.pmiEuro&&S.pmiEuro.length)?S.pmiEuro:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.pmiEuro)||[];
  // 全球 GDP 增速预期（IMF WEO，年度，静态；回落快照）
  const gdpYears=(S.gdpYears&&S.gdpYears.length)?S.gdpYears:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.gdpYears)||[];
  const gdpValues=(S.gdpValues&&S.gdpValues.length)?S.gdpValues:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.gdpValues)||[];
  const gdpActual=(S.gdpActual&&S.gdpActual.length)?S.gdpActual:(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.gdpActual)||[];
  const brent=S.brent,wti=S.wti,dxy=S.dxy,gas=S.gas;
  const pct=(a,b)=>(a!=null&&b!=null&&b!=0)?(a/b-1)*100:null;
  const sessions=S.sessions||Object.fromEntries(["brent","wti","dxy"].map(k=>
    [k,dates.flatMap((d,i)=>S[k][i]!=null&&![0,6].includes(new Date(d).getUTCDay())?[i]:[])]));
  const bi=sessions.brent,di=sessions.dxy;
  const take=(a,ix=bi)=>ix.map(i=>a[i]);
  function expand(values,ix=bi,initial=null,carry=true){
    let j=0,prev=initial;
    return dates.map((_,i)=>i===ix[j]?(prev=values[j++]??initial):carry?prev:null);
  }
  const returns=bi.map((i,j)=>j?pct(brent[i],brent[bi[j-1]]):null);
  const ret=expand(returns,bi,null,false);
  const vol20=expand(returns.map((_,i)=>{
    const a=returns.slice(Math.max(0,i+1-CONST.volWindow),i+1).filter(Number.isFinite);
    if(a.length<CONST.volMinPeriods)return null;
    const mean=a.reduce((x,y)=>x+y,0)/a.length;
    return Math.sqrt(a.reduce((x,y)=>x+(y-mean)**2,0)/a.length*CONST.annualizePeriods);
  }));
  const crack=dates.map((_,i)=>(gas[i]!=null&&wti[i]!=null)?gas[i]*CONST.galPerBbl-wti[i]:null);
  const spread_bw=dates.map((_,i)=>(brent[i]!=null&&wti[i]!=null)?brent[i]-wti[i]:null);
  const nativeUSD=S.macroNative?.dxy?.values;
  const ui=nativeUSD&&Object.keys(nativeUSD).length?displaySessions(S,"dxy"):di;
  const usd=i=>nativeUSD?.[dates[i]]??dxy[i];
  const dxy_chg5=expand(ui.map((i,j)=>pct(usd(i),usd(ui[j-CONST.dxyChgWindow]))),ui);
  const snapshotIndex=new Map(SNAPSHOT.dates.map((d,i)=>[d,i]));
  function alignedStatic(k){
    if(S[k]?.length)return S[k];
    let last=null;
    return dates.map(d=>last=SNAPSHOT[k]?.[snapshotIndex.get(d)]??last);
  }
  const ovx=alignedStatic("ovx");
  const EIA_MAP=EIA?EIA.map:null;
  const eia_gasSupplied=EIA_MAP?EIA_MAP.gasSupplied:(S.gasSupplied||SNAPSHOT.gasSupplied||dates.map(()=>null));
  /* ⚠️ 2026-10-07：这里原来是一张**手写白名单** `eia:{cushing,total,prod,gasinv,util,gasSupplied}`。
     加 spr 后白名单没跟上 → 「拉取实时」后 STATE.eia.spr 不存在 → SPR 图空白（用户报的「图没了」），
     连徽章也一起空。改法：**EIA.map 里的序列全部原样带出**，不再逐个点名；
     新增序列只要进了 python 的 EIA_SERIES 就自动生效（离线侧由 dataio.GROUPS 兜住）。
     底部先把快照的 eia.* 抄一份作底稿，这样 EIA 拉取失败/未配 Key 时不会把已有值洗空 ——
     与整文件其它静态序列「优先 S、缺失回落 SNAPSHOT」的约定一致。 */
  const eia_all=Object.assign({},(typeof SNAPSHOT!=="undefined"&&SNAPSHOT.eia)||{});
  if(EIA_MAP) Object.keys(EIA_MAP).forEach(function(k){ eia_all[k]=EIA_MAP[k]; });
  const events=[];for(let i=0;i<n;i++)if(ret[i]!=null&&Math.abs(ret[i])>CONST.jumpThreshold)events.push({date:dates[i],ret:ret[i],level:Math.abs(ret[i])>=CONST.alertRetHigh?"high":"mid"});
  // 相关系数矩阵：实时模式下序列已刷新，必须同步重算。
  // 旧实现恒用 SNAPSHOT.corr，导致「拉取实时」后矩阵仍是旧数据的。
  // ⚠️ 2026-10-06 补齐：上面算出的 corr 一度**没有真的返回**（return 里又写了一遍
  // SNAPSHOT.corr 字面量），等于注释宣称的修复从未生效。现在 return 直接带出 corr。
  // 口径与 src.pipeline.build_dataset._build_correlation 一致（只算上三角再镜像）。
  const corr={labels:(SNAPSHOT.corr&&SNAPSHOT.corr.labels)||[],matrix:corrMatrix([brent,crack,vol20,dxy,spread_bw].map(a=>take(a)))};
  const last=v=>{for(let i=n-1;i>=0;i--)if(v[i]!=null)return v[i];return null;};
  const kpis={brent:last(brent),wti:last(wti),dxy:last(dxy),spread_bw:last(spread_bw),crack:last(crack),vol20:last(vol20),latest_date:dates[bi.at(-1)]||dates.at(-1)};
  // 静态预测数据读取（IEA / OPEC 通用）：优先传入的 S，缺失回落 SNAPSHOT（与上面各静态序列同一约定）
  const sv=(k,dflt)=>{
    if(S&&S[k]!=null&&(!Array.isArray(S[k])||S[k].length)) return S[k];
    if(typeof SNAPSHOT!=="undefined"&&SNAPSHOT[k]!=null&&(!Array.isArray(SNAPSHOT[k])||SNAPSHOT[k].length)) return SNAPSHOT[k];
    return dflt;
  };
  const result={meta:{...SNAPSHOT.meta,calendarApprox:S.calendarApprox??S.meta?.calendarApprox??!S.sessions},macroNative:S.macroNative||SNAPSHOT.macroNative,sessions,dates,brent,wti,dxy,dff:S.dff,dgs10:S.dgs10,gas,gasSupplied:eia_gasSupplied,crack,spread_bw,dxy_chg5,vol20,
    ovx,
    brentCot:alignedStatic("brentCot"),brentTerm:alignedStatic("brentTerm"),
    // 抓取状态（ok / error / points / last）：序列整段为空时据此在卡内给出可操作说明，
    // 而不是让用户对着一张没有任何提示的空图猜（2026-10-06 修）。
    brentTermMeta:sv("brentTermMeta",{}),brentCotMeta:sv("brentCotMeta",{}),
    geoObservations:{ovx:SNAPSHOT.geoObservations?.ovx,wti:S.geoObservations?.wti||sessions.wti.map(i=>dates[i]),brent:S.geoObservations?.brent||sessions.brent.map(i=>dates[i]),spot:S.geoObservations?.spot||
      sessions.brent.filter(i=>sessions.wti.includes(i)).map(i=>dates[i])},
    // eia_all = 全部序列原样带出（含 spr 等新增序列），不再用手写白名单逐个点名
    eia:eia_all,
    eiaDates:EIA?EIA.dates:SNAPSHOT.eiaDates, eiaWeekly:EIA?EIA.weekly:SNAPSHOT.eiaWeekly,
    events,corr,kpis,
    steoDocMembers,steoDoCTotal,
    steoMonths,steoWorldMonthly,steoOpecMonthly,steoNonOpecMonthly,steoOpecMembers,
    steoForecastStart,steoForecastIndex,steoLastHistorical,steoWorldMeta,
    opecSpareMonths,opecSpare,brentMonthly,
    rigMonths,rigWorld,rigDetail:sv("rigDetail",null),
    oecdMonths,oecdCrude,oecdProducts,oecdTotal,
    oecdDays:sv("oecdDays",[]),oecdReportedChanges:sv("oecdReportedChanges",{}),
    usSprMonths,usSpr,
    usUtilMonths,usUtil,cnProcMonths,cnProc,cnImportMonths,cnImport,
    pmiMonths,pmiUS,pmiChina,pmiEuro,
    gdpYears,gdpValues,gdpActual,
    // IEA 预测体系：纯静态（无实时对应）。computeDerived 会整体替换 STATE，
    // 若不在此带出，内嵌 FRED Key 开页自动拉取（setTimeout loadLive）后
    // 「未来展望」会取到空值并显示"IEA 预测数据缺失"。
    ...Object.fromEntries([...new Set([...Object.keys(SNAPSHOT),...Object.keys(S||{})])]
      .filter(k=>/^(ieaOmr|ieaOutlook|opecMomr|opecWoo|opecForecast|eiaSteo|eiaAeo|eiaForecast|imfOil|forecastPublished)/.test(k))
      .map(k=>[k,S?.[k]??SNAPSHOT[k]])),
    // 其余落库静态键的统一兜底带出：computeDerived 会整体替换 STATE，凡未在此列出的
    // SNAPSHOT 键都会在实时刷新后丢失（2026-10-06 用 Object.keys(SNAPSHOT) 与
    // computeDerived 返回值做全量比对，揪出 13 个漏登记键，oecdProducts 是唯一已有
    // 读取方、因此肉眼可见的那个）。下列键当前页面未直接读取，但同属落库数据，
    // 一并用 sv() 带出，避免后续新增引用时再踩同一个坑。
    oecdMeta:sv("oecdMeta",{}),usSprMeta:sv("usSprMeta",{}),rigMonthlyMeta:sv("rigMonthlyMeta",{}),
    steoOpecMembersMeta:sv("steoOpecMembersMeta",{}),
    pmiMeta:sv("pmiMeta",{}),gdpMeta:sv("gdpMeta",{}),
    // IMF《WEO》期次面板：同为纯静态（无实时对应）。除序列外，latestLabel 是页尾
    // 「IMF《世界经济展望》X 更新」里 X 的唯一来源，漏带出会让页尾回落到占位文案。
    imfWoeMonths:sv("imfWoeMonths",[]),imfWoe2026Growth:sv("imfWoe2026Growth",[]),
    imfWoe2027Growth:sv("imfWoe2027Growth",[]),imfWoeMeta:sv("imfWoeMeta",{}),
    usUtilMeta:sv("usUtilMeta",{}),cnProcMeta:sv("cnProcMeta",{}),cnImportMeta:sv("cnImportMeta",{}),
    opecYears:sv("opecYears",[]),opec:sv("opec",[]),ret};
  for(const k of Object.keys(SNAPSHOT)){
    if(/^(imfWoe\d{4}Growth|eiaSteoBrent(?:Actual)?\d{4}|(?:ieaOmr|opecMomr|eiaSteo)\d{4}Demand)$/.test(k))
      result[k]=sv(k,[]);
  }
  result.riskPublished=S.riskPublished||SNAPSHOT.riskPublished;
  result.releases=S.releases||SNAPSHOT.releases;
  result.weeklyBatch=SNAPSHOT.weeklyBatch;
  result.quality=SNAPSHOT.quality;
  Object.assign(result,RiskEngine.history(result));
  result.kpis.composite=result.risk.score;
  return result;
}

/* ---------- EIA 序列一致性自检（init 时跑一次） ----------
   复现路径：首屏读快照一切正常 → 开页 400ms 自动拉取一次实时 → 某张图整张空白。
   2026-10-07 的 SPR 图就是这个：前端序列 id 表漏了 spr，「拉取实时」后 STATE.eia.spr
   根本不存在。这里在初始化后立刻对一次账：EIA_SERIES 里声明的每个序列，快照必须
   同时有日度值（STATE.eia.*）和周度值（STATE.eiaWeekly.*），缺就点名报错 ——
   让断点提前到 Console，而不是等用户看到一张空白图来反馈。 */
(function auditEiaSeries(){
  const ids=(typeof EIA_SERIES!=="undefined"&&EIA_SERIES.ids)||{};
  const missing=[];
  Object.keys(ids).forEach(function(k){
    const wk=STATE.eiaWeekly&&STATE.eiaWeekly[k], dy=STATE.eia&&STATE.eia[k];
    if(!wk||!dy||!wk.length||!dy.length) missing.push(k+"（"+ids[k]+"）");
  });
  if(!missing.length)return;
  console.error("[dashboard] EIA 序列在快照里缺失："+missing.join("、")+
    "。通常是新增序列后没重新 build（产物里的 EIA_SERIES 常量是旧的），"+
    "或 build_axes / dataio.GROUPS 没带上它；离线跑 node tools/check_eia_series.js 可复现。");
  const s=$("status");
  if(s)s.textContent="⚠ 数据不完整："+missing.length+" 个 EIA 序列缺失，详见 Console";
})();

/* ---------- init ---------- */
/* __JUDGMENTS__ */
buildPanels();
renderAll();
