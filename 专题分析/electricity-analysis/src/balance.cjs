// Workbook authoring engine. Run via python3 src/balance.py.
const fs=require('node:fs'),path=require('node:path');
const spec=JSON.parse(fs.readFileSync(0,'utf8'));
const {annual,months,prior,quarter,tabs,metrics}=spec;
const letter=i=>String.fromCharCode(65+i);
const money='#,##0.00;(#,##0.00);0.00',pct='0.0%;(0.0%);0.0%';
const navy='#14334D',teal='#006F70',light='#E4F3F1',ink='#122D42';
const font=(color,bold=false,size=10)=>({name:'Helvetica Neue',color,bold,size});
const at=(s,a)=>s.getRange(a);
function band(s,addr,text,bg,fg,bold=true,size=10){
  const range=at(s,addr);
  if(text!=null){range.merge();range.values=[[text]]}
  range.format.fill=bg;range.format.font=font(fg,bold,size);
}
function setup(s,last,n,subtitle,width=15){
  s.showGridLines=false;
  const body=at(s,'A1:'+last+n);
  body.format.columnWidth=width;body.format.rowHeight=14;
  body.format.font=font('#000000');body.format.verticalAlignment='center';
  at(s,'A1').format.columnWidth=31;
  band(s,'A1:'+last+'1',s.name,navy,'#FFFFFF',true,15);
  at(s,'A1').format.rowHeight=31;
  band(s,'A2:'+last+'2',subtitle,'#EFF4F8',ink,false);
  at(s,'A2:A3').format.rowHeight=21;
  s.freezePanes.freezeRows(3);
}
function write(s,addr,value){
  const cell=at(s,addr);
  if(typeof value==='string'&&value.startsWith('=')){
    cell.formulas=[[value]];
    if(value.includes('!'))cell.format.font=font('#087041');
  }else cell.values=[[value]];
}
function header(s,last,labels,r=3){
  const a='A'+r+':'+last+r;
  at(s,a).values=[labels];band(s,a,null,'#D9E5EE',navy);
  at(s,'B'+r+':'+last+r).format.horizontalAlignment='center';
}
function source(s){
  const raw=[...annual,...months,...prior];
  const q=raw.length+7;
  setup(s,'L',q+quarter.length,'01 供需格局与装机容量.xlsx ｜ 电量为亿 kWh，装机为 GW。蓝字为底表取值，1–2 月合并。',16);
  header(s,'L',['年度 / 月度 / 月度同期',...spec.head]);
  at(s,'A4:L'+(raw.length+3)).values=raw;
  at(s,'B4:L'+(raw.length+3)).setNumberFormat(money);
  for(const row of [4,4+annual.length,4+annual.length+months.length])
    at(s,'A'+row+':L'+row).format.fill=light;
  band(s,'A'+(q-1)+':L'+(q-1),'分电源发电设备利用小时（季度）  /  累计值，单位 h',teal,'#FFFFFF');
  header(s,'D',['累计期间','公布小时','同比变化h','上年公布h'],q);
  at(s,'A'+(q+1)+':D'+(q+quarter.length)).values=quarter;
  for(const area of ['B4:L'+(raw.length+3),'B'+(q+1)+':D'+(q+quarter.length)])
    at(s,area).format.font=font('#1851B8');
  header(s,'C',['全国累计用电 · 01','本期公告','同期公告'],q+quarter.length+2);
  at(s,'A'+(q+quarter.length+3)+':C'+(q+quarter.length+2+spec.ytd.length)).values=spec.ytd;
  return q+1;
}
function schedule(s,mode,q){
  const rows=[annual,months,quarter][mode],end=letter(rows.length);
  const note=['年度采用统计公报及 01 汇总值。首年作基期，增量从次年开始。','1–2 月合并，3 月起为单月。同期取同版月报，利用小时为估算。','年初至当月，与上年同期比较。公布小时仅列季末累计，估算按期初期末均值计算。'][mode];
  setup(s,end,57,'全国  /  亿 kWh     '+note,16);
  header(s,end,['指标',...rows.map(r=>r[0])]);
  for(const [r,t] of [[4,'01   电量平衡'],[14,'02   发电增量分解'],[25,'03   电源替代   /   分母为全口径发电增量，非正时不计算覆盖率'],[32,'04   火电发电空间与设备利用'],[42,'05   上年同期与增速核对']])
    band(s,'A'+r+':'+end+r,t,teal,'#FFFFFF');
  for(const [r,[,name]] of Object.entries(metrics)){
    write(s,'A'+r,name);
    const range=at(s,'B'+r+':'+end+r);
    range.setNumberFormat([28,29,41,56,57].includes(+r)?pct:money);
    range.format.horizontalAlignment='right';
    if([6,13,17,23,29,31,36,38].includes(+r))band(s,'A'+r+':'+end+r,null,light,ink);
  }
  rows.forEach((row,i)=>{
    const c=letter(i+1),prev=letter(i);
    const src=(j,prior=false)=>"='底表取数'!"+letter(j)+(4+i+(mode?annual.length:0)+(prior?months.length:0));
    const period=(r)=>"='月度电量平衡'!"+c+r;
    const input=(j,r,before=false)=>{
      if(mode===0&&before)return '='+prev+([5,6,8,9,10,11,12,33,34][j-1]);
      if(mode!==2)return src(j,before);
      if(j===1)return "='底表取数'!"+(before?'C':'B')+(q+quarter.length+2+i);
      if(j===8)return "='月度电量平衡'!B"+r;
      if(j===9||!i)return period(r);
      return '=SUM('+prev+r+",'月度电量平衡'!"+c+r+')';
    };
    const values={};
    [5,6,8,9,10,11,12,33,34].forEach((r,j)=>{
      values[r]=input(j+1,r);
      if(mode||i)values[43+j]=input(j+1,43+j,true);
    });
    const local=(r,f)=>values[r]='='+f.replaceAll('@',c);
    local(7,'@6-@5');local(13,'@6-SUM(@8:@12)');
    local(35,'AVERAGE(@33:@34)');local(36,'@8*100/@35');
    if(!mode){values[38]=src(10);values[39]=src(11);if(i)values[53]='='+prev+'38'}
    if(mode===2&&row[1]!=null){
      [38,39,53].forEach((r,j)=>{if(row[j+1]!=null)values[r]="='底表取数'!"+letter(j+1)+(q+i)});
    }
    if(mode||i){
      if(mode===0)values[52]='='+prev+'36';
      else local(52,'@45*100/AVERAGE(@50:@51)');
      local(54,'@44-SUM(@45:@49)');local(55,'@44-@43');
      for(const [r,a,b] of [[15,5,43],[16,7,55],[17,6,44],[18,9,46],[19,10,47],[20,11,48],[21,12,49],[22,13,54],[23,8,45],[37,36,52]])
        local(r,'@'+a+'-@'+b);
      local(24,'ROUND(@17-SUM(@18:@23),6)');
      local(26,'SUM(@20:@21)');local(27,'SUM(@18:@21)');
      local(28,'IF(@17>0,IFERROR(@26/@17,"n.a."),"n.a.")');local(29,'IF(@17>0,IFERROR(@27/@17,"n.a."),"n.a.")');
      local(30,'@17-@27');local(31,'@30-@22');
      if(values[53]&&values[38])local(40,'@38-@53');
      local(41,'IFERROR(@8/@45-1,"n.a.")');local(56,'IFERROR(@5/@43-1,"n.a.")');local(57,'IFERROR(@6/@44-1,"n.a.")');
    }
    for(const [r,f] of Object.entries(values))write(s,c+r,f);
  });
  at(s,'B24:'+end+'24').conditionalFormats.add('cellIs',{operator:'notEqual',formula:0,format:{fill:'#FFE4E0',font:{color:'#AD2815',bold:true}}});
}
function summary(s){
  setup(s,'D',27,'全国全口径  /  电量单位为亿 kWh。括号表示负数，空白表示无可比数据。',24);
  const groups=[annual,months,quarter];
  header(s,'D',['最新期间',...groups.map(g=>g.at(-1)[0])]);
  [5,6,15,17,26,27,28,29,30,22,31,36,37,38,39,40].forEach((r,i)=>{
    const line=i+4;
    write(s,'A'+line,metrics[r][1]);
    groups.forEach((g,j)=>{
      if(r>=38&&(j===1||j===2&&g.at(-1)[1]==null))return;
      write(s,letter(j+1)+line,"='"+tabs[j]+"'!"+letter(g.length)+r);
    });
    at(s,'B'+line+':D'+line).setNumberFormat([28,29].includes(r)?pct:money);
    band(s,'A'+line+':D'+line,null,[7,11,14].includes(line)?light:'#FFFFFF',ink,[7,11,14].includes(line));
  });
  band(s,'A20:D20','口径与来源',teal,'#FFFFFF');
  [
    '发电减用电反映统计边界差异，不能解释为电力过剩或短缺。',
    '分项差额等于总发电量减五类发电量。扣除该差额变化后，剩余增量应与实际火电增量相同。',
    '增量按本期减同期计算。发电增量非正时，覆盖率无定义。历史增量分解不代表因果替代。',
    '火电估算小时为火电量 × 100 ÷ 期初期末装机均值。公布同比使用发布方可比基期。',
    '底表取数来自 01_供需格局与装机容量.xlsx 的全社会用电量、全口径发电量及分类型发电量。',
    '装机及小时来自 01 分类型发电装机与分电源发电设备利用小时。月度发电取 Ember 同版序列。',
    '更新 01 后运行 python3 src/build_html.py 同步模型与看板。模型工作簿由底表生成。'
  ].forEach((t,i)=>band(s,'A'+(21+i)+':D'+(21+i),t,i%2?'#FFFFFF':'#EFF4F8',ink,false));
}
function forecast(wb){
  const f=spec.fuel,n=f.months.length-120,end=letter(months.length);
  const [out,a,b,h,m]=['动力煤需求','情景参数','三年电量预测','煤气电历史','燃料月报'].map(name=>wb.worksheets.add(name));
  const input=(s,addr,value)=>{
    write(s,addr,value);
    at(s,addr).format.font=font('#174CC8',true);at(s,addr).format.fill='#EBF4FF';
  };
  const labels=(s,start,items)=>items.forEach((v,i)=>write(s,'A'+(start+i),v));
  const section=(s,r,t)=>band(s,'A'+r+':E'+r,t,teal,'#FFFFFF');
  const dates=['2026E','2027E','2028E','2029E'];
  setup(m,'H',3+f.months.length,'Ember 中国月度发电量  /  TWh × 10 换算为亿 kWh。来源链接见煤气电历史。',15);
  header(m,'H',['月份','煤电','气电','总发电','水电','核电','风电','太阳能']);
  at(m,'A4:H'+(3+f.months.length)).values=f.months;
  at(m,'B4:H'+(3+f.months.length)).setNumberFormat(money);
  at(m,'B4:H'+(3+f.months.length)).format.font=font('#174CC8');
  for(let i=4;i<=3+f.months.length;i+=12)at(m,'A'+i+':H'+i).format.fill=light;
  setup(h,'O',33,'历史煤气电采用 Ember 月报加总。电量为亿 kWh，煤耗为克标准煤/kWh，燃料需求为万吨。历史发电口径与 01 年度统计有差异。',16);
  header(h,'O',['期间','煤电','气电','总发电','水电','核电','风电','太阳能','火电','其他火电','发电煤耗','煤耗变化率','标准煤','等热值煤','全社会用电']);
  at(h,'B4:O16').setNumberFormat(money);at(h,'L4:L16').setNumberFormat(pct);
  for(let i=0;i<13;i++){
    const r=4+i,first=4+12*(i<10?i:i-1),last=first+(i<10?12:n)-1;
    write(h,'A'+r,i<10?2016+i:i===12?'2026E':(2015+i)+' 年 1–'+n+' 月');
    if(i<12){
      for(const col of 'BCDEFGH')write(h,col+r,"=SUM('燃料月报'!"+col+first+':'+col+last+')');
      if(i<8)input(h,'K'+r,f.intensity[i]);
      else if(i<10){
        input(h,'L'+r,f.change[i-8]);write(h,'K'+r,'=K'+(r-1)+'*(1+L'+r+')');
      }else write(h,'K'+r,'=$K$13');
      write(h,'J'+r,'=I'+r+'-B'+r+'-C'+r);
      write(h,'O'+r,i<10?"='年度电量平衡'!"+letter(i+1)+'5':"='累计电量平衡'!"+end+(i===10?'43':'5'));
    }else{
      for(const col of 'CDEFGHJO')write(h,col+r,'='+col+'13*'+col+'15/'+col+'14');
      write(h,'B16','=I16-C16-J16');write(h,'K16','=K13');
    }
    write(h,'I'+r,'=D'+r+'-SUM(E'+r+':H'+r+')');
    write(h,'M'+r,'=B'+r+'*K'+r+'/100');
    write(h,'N'+r,"=M"+r+"*'情景参数'!$D$4/'情景参数'!$B$4");
  }
  at(h,'A16:O16').format.fill=light;
  band(h,'A18:E18','2026 年末装机估算  /  GW',teal,'#FFFFFF');
  header(h,'E',['时点','火电','风电','太阳能','已过月数'],19);
  for(let j=0;j<2;j++)at(h,'A'+(20+j)+':D'+(20+j)).values=[[j?f.months.at(-1)[0]:'2025 年末',...f.capacity[j]]];
  write(h,'E21',n);write(h,'A22','2026E');
  for(const col of 'BCD')write(h,col+'22','='+col+'20+('+col+'21-'+col+'20)*12/$E21');
  at(h,'B20:D22').setNumberFormat(money);
  at(h,'K4:K16').setNumberFormat('0.000');
  const notes=[
    '2026E 为 2025 全年量乘本年累计与去年同期之比。煤电由火电扣除气电及其他火电得到。装机按已过月份净增速度外推。',
    '年度及累计煤电、气电取 Ember 的 Coal 和 Gas。其他火电含生物质、其他化石及分类差。全社会用电取 01A 历史平衡表。',
    '2016–2023 取《中国电力统计年鉴 2024》表 1–7。2024、2025 按国家统计局年度公报同比推算。2026 沿用 2025 估值。',
    '火电发电标准煤耗用作煤电机组的近似值。等热值煤为发电耗煤测算，不含供热、库存变化及非电用煤。',
    f.url,'https://pdf.dfcfw.com/pdf/H3_AP202512311811775347_1.pdf?1767172889000.pdf',
    'https://www.stats.gov.cn/sj/zxfb/202502/t20250228_1958817.html',
    'https://www.stats.gov.cn/sj/zxfb/202602/t20260228_1962662.html',
    'https://www.stats.gov.cn/hd/lyzx/zxgk/202210/t20221027_1889755.html'
  ];
  notes.forEach((t,i)=>band(h,'A'+(24+i)+':J'+(24+i),t,i%2?light:'#EFF4F8',ink,false));
  setup(out,'E',28,'在 B3 切换情景。煤量单位为万吨，发电量单位为亿 kWh。2026E 含年内实绩，随后三个完整年度为假设推演。',20);
  write(out,'A3','当前情景');input(out,'B3',f.cases[f.selector??0]);
  at(out,'B3').dataValidation={rule:{type:'list',values:f.cases}};
  band(out,'C3:E3','蓝色为可调值，分年假设见情景参数。',light,ink,false);
  header(out,'E',['项目',...dates],4);
  setup(a,'E',60,'各情景为研究假设。蓝色参数按年编辑，百分数直接填 4.5 表示 4.5%。在动力煤需求 B3 切换。',21);
  write(a,'A3','当前情景');write(a,'B3',"='动力煤需求'!B3");
  write(a,'C3','=MATCH(B3,A7:A9,0)');
  write(a,'A4','动力煤低位热值（千卡/kg）');input(a,'B4',f.heat??5500);write(a,'C4','标准煤热值');write(a,'D4',7000);
  at(a,'E6:E60').format.horizontalAlignment='center';
  at(a,'B4').dataValidation={rule:{type:'whole',operator:'between',formula1:3000,formula2:7500}};
  header(a,'E',['驱动因素',...dates.slice(1),'有效范围'],5);
  f.drivers.forEach(([key,name,lo,hi,step,...cases],i)=>{
    const r=6+i*5;
    band(a,'A'+r+':E'+r,null,light,navy);write(a,'A'+r,name);write(a,'E'+r,lo+' 至 '+hi);
    labels(a,r+1,f.cases);write(a,'A'+(r+4),'所选参数有效');
    for(let j=0;j<3;j++){
      const c=letter(j+1);
      cases.forEach((v,k)=>input(a,c+(r+1+k),v[j]));
      write(a,c+r,'=CHOOSE($C$3,'+[1,2,3].map(k=>c+(r+k)).join(',')+')');
      write(a,c+(r+4),'=AND(COUNT(OFFSET('+c+(r+1)+',$C$3-1,0))=1,'+c+r+'>='+lo+','+c+r+'<='+hi+')');
    }
    at(a,'B'+(r+1)+':D'+(r+3)).dataValidation={rule:{type:'decimal',operator:'between',formula1:lo,formula2:hi}};
  });
  setup(b,'E',39,'电量为亿 kWh，容量为 GW。按 2026E 发用比换算发电需求。风光按平均装机和等效利用小时测算。',21);
  header(b,'E',['年度',...dates]);
  section(b,4,'01   电量平衡');
  labels(b,5,['全社会用电量','发电需求','水电','核电','风电期末装机','风电','太阳能期末装机','太阳能','火电','气电','其他火电','煤电','待压减电量','火电期末装机','估算火电利用小时','平衡核对差额','发电量 / 用电量','火电增量']);
  section(b,23,'02   当前情景的分年假设');
  labels(b,24,f.drivers.map(d=>d[1]));
  labels(b,36,['参数有效','火电平均装机','煤电剩余需求','火电发电需求']);
  at(b,'B5:E22').setNumberFormat(money);at(b,'B21:E21').setNumberFormat('0.0000');
  at(b,'B37:E39').setNumberFormat(money);
  for(const [r,v] of Object.entries({5:'O16',6:'D16',7:'E16',8:'F16',9:'C22',10:'G16',11:'D22',12:'H16',13:'I16',14:'C16',15:'J16',16:'B16',18:'B22',34:'K16'}))
    write(b,'B'+r,"='煤气电历史'!"+v);
  write(b,'B21','=B6/B5');write(b,'B37',"=AVERAGE('煤气电历史'!B20,B18)");
  write(b,'B22',"=B13-'煤气电历史'!I13");
  for(let j=1;j<=4;j++){
    const c=letter(j),p=letter(j-1),set=(r,t)=>write(b,c+r,'='+t.replaceAll('@',c).replaceAll('~',p));
    if(j>1){
      const checks=[];
      f.drivers.forEach((d,i)=>{
        write(b,c+(24+i),"='情景参数'!"+p+(6+i*5));checks.push("'情景参数'!"+p+(10+i*5));
      });
      set(36,'AND('+checks.join(',')+','+(j===2?'TRUE()':'~36')+')');
      const formulas={5:'~5*(1+@24/100)',6:'@5*@21',7:'~7*(1+@25/100)',8:'~8*(1+@26/100)',
        9:'~9+@27',10:'AVERAGE(~9,@9)*@28/100',11:'~11+@29',12:'AVERAGE(~11,@11)*@30/100',
        13:'SUM(@14:@16)',14:'~14*(1+@31/100)',15:'~15*(1+@32/100)',16:'MAX(0,@38)',
        18:'~18+@33',21:'$B21',22:'@13-~13',37:'AVERAGE(~18,@18)'};
      for(const [r,t] of Object.entries(formulas))set(r,t);
    }
    set(39,'@6-@7-@8-@10-@12');set(38,'@39-@14-@15');set(17,'MAX(0,-@38)');
    set(19,'@13*100/@37');set(20,'ROUND(@39-@13+@17,6)');
  }
  labels(out,5,['煤电发电量','发电煤耗（克标煤/kWh）','发电耗标煤','标准煤热值（千卡/kg）','动力煤热值（千卡/kg）','折合动力煤','动力煤同比增量','煤电发电增量','气电发电量','火电发电量','火电利用小时','全社会用电量','待压减电量','参数状态']);
  at(out,'B5:E17').setNumberFormat(money);
  for(let j=1;j<=4;j++){
    const c=letter(j),p=letter(j-1);
    for(const [r,t] of [[5,16],[6,34],[13,14],[14,13],[15,19],[16,5],[17,17]])write(out,c+r,"='三年电量预测'!"+c+t);
    write(out,c+'8',"='情景参数'!$D$4");write(out,c+'9',"='情景参数'!$B$4");
    write(out,c+'18','=IF(AND('+c+'9>=3000,'+c+'9<=7500,'+(j===1?'TRUE()':"'三年电量预测'!"+c+'36')+'),"有效","请核对参数")');
    write(out,c+'7','='+c+'5*'+c+'6/100');
    write(out,c+'10','=IF('+c+'18="有效",'+c+'7*'+c+'8/'+c+'9,"n.a.")');
    write(out,c+'11','=IF('+c+'18="有效",'+c+'10-'+(j===1?"'煤气电历史'!N13":p+'10')+',"n.a.")');
    write(out,c+'12','='+c+'5-'+(j===1?"'煤气电历史'!B13":p+'5'));
  }
  at(out,'B6:E6').setNumberFormat('0.000');
  for(const r of [7,10,11])band(out,'A'+r+':E'+r,null,light,ink);
  section(out,20,'模型边界');
  ['标准煤量 = 煤电发电量 × 单位发电煤耗 ÷ 100。动力煤量按标准煤与目标煤种热值之比折算。',
   '其他火电和气电单独预测。若煤电剩余需求为负，煤电取零，待压减电量表示需要调整的计划供给。',
   '2026 年按 1–'+n+' 月同比外推全年。三种情景共享该基期，情景参数仅影响 2027–2029 年。',
   '单位发电煤耗为火电统计代理值。折合动力煤只覆盖煤电发电，未计供热、库存和非电用煤。',
   '若参数状态提示异常，请在情景参数检查所选情景的有效范围和空值，修正前不使用受影响的结果。']
    .forEach((t,i)=>band(out,'A'+(21+i)+':E'+(21+i),t,'#EFF4F8',ink,false));
  return {out,a,b,h,m};
}

(async()=>{
  // Prefer project-installed dependencies, with the desktop bundled runtime as a fallback.
  const paths=[__dirname,path.dirname(process.execPath)+'/..',
    path.join(require('node:os').homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node')];
  const {Workbook,SpreadsheetFile}=await import(require.resolve('@oai/artifact-tool',{paths}));
  const wb=Workbook.create();
  const [cover,...sheets]=['电量平衡概览',...tabs,'底表取数'].map(n=>wb.worksheets.add(n));
  const q=source(sheets.pop());
  sheets.forEach((s,i)=>schedule(s,i,q));summary(cover);
  const plan=forecast(wb);
  band(cover,'A28:D28','三年情景模拟  /  转到「动力煤需求」B3 切换情景，在「情景参数」逐年调整假设。',teal,'#FFFFFF');
  at(cover,'A28').format.rowHeight=21;
  wb.recalculate();
  if(process.env.BALANCE_QA){
    const {out,a,b,h}=plan;
    const change=(sheet,addr,v)=>{at(sheet,addr).values=[[v]];wb.recalculate()};
    const demand=()=>at(out,'E10').values[0][0];
    const base=demand(),all=[];
    for(const scenario of spec.fuel.cases){
      change(out,'B3',scenario);
      all.push([at(b,'C5:E22').values,at(out,'C5:E17').values]);
    }
    fs.writeFileSync(process.env.BALANCE_QA+'/cases.json',JSON.stringify(all));
    change(out,'B3',spec.fuel.cases[0]);
    const v=at(a,'D7').values[0][0];
    for(const [addr,test] of [['D8',null],['D7',null],['D7',0],['D7',18],['D7',v]]){
      change(a,addr,test);
      const bad=addr==='D7'&&(test==null||test===18);
      if((demand()==='n.a.')!==bad||(!bad&&!Number.isFinite(demand())))throw Error('参数保护失败 '+addr);
    }
    change(a,'D8',spec.fuel.drivers[0][6][2]);
    if(Math.abs(demand()-base)>1e-6)throw Error('情景恢复失败');
    change(a,'B4',4400);
    if(Math.abs(demand()-1.25*base)>1e-6)throw Error('热值联动失败');
    change(a,'B4',spec.fuel.heat||5500);
    change(out,'B3',spec.fuel.cases[spec.fuel.selector??0]);
    for(const [sheetName,range] of [[out.name,'A1:E25'],[a.name,'A1:E17'],[b.name,'A1:E39'],[h.name,'A1:O32']]){
      const image=await wb.render({sheetName,range,scale:1,format:'png'});
      fs.writeFileSync(path.join(process.env.BALANCE_QA,sheetName+'.png'),new Uint8Array(await image.arrayBuffer()));
    }
    for(const [sheetName,range] of [[cover.name,'A1:D27'],[tabs[0],'A1:K41']]){
      const image=await wb.render({sheetName,range,scale:1,format:'png'});
      fs.writeFileSync(path.join(process.env.BALANCE_QA,sheetName+'.png'),new Uint8Array(await image.arrayBuffer()));
    }
    const driver=at(wb.worksheets.getItem('底表取数'),'D'+(annual.length+3)),result=at(cover,'B14');
    const old=driver.values[0][0],historicalBase=result.values[0][0];
    driver.values=[[old+10]];wb.recalculate();
    if(Math.abs(result.values[0][0]-historicalBase-10)>1e-6)throw Error('火电增量联动失败');
    driver.values=[[old]];wb.recalculate();
  }
  await (await SpreadsheetFile.exportXlsx(wb)).save(spec.output);
})().catch(e=>{console.error(e);process.exitCode=1});
