function trend(b,m){
 const k=el('viewFactor').value;
 const map={政策利率:['操作利率','%'],政府债净融资:['政府债净融资','亿元'],对政府债权增量:['债权增量','亿元'],信用利差:['信用利差'+b,'BP']};
 const [key,unit]=map[k],v=inputs.map(x=>x[key]),lo=Math.min(0,...v),hi=Math.max(...v),X=i=>82+880*i/(v.length-1),Y=x=>180-150*(x-lo)/(hi-lo);
 let svg='<svg viewBox="0 0 990 216" font-size="12" fill="#506078">';
 for(let j=0;j<=3;j++){let y=lo+(hi-lo)*j/3;svg+='<path stroke="#dee5eb" d="M78 '+Y(y)+'H975"/><text x="70" text-anchor="end" y="'+(Y(y)+4)+'">'+fmt(y,unit==='亿元'?0:2)+'</text>'}
 svg+='<text x="10" y="15">'+unit+'</text><path stroke="#9baeb7" d="M78 '+Y(0)+'H975"/>';
 const widths=720/v.length;
 inputs.forEach((x,i)=>{
 let y=Y(v[i]),p=X(i);
 if(unit==='亿元')svg+='<rect x="'+(p-widths/2)+'" y="'+Math.min(y,Y(0))+'" width="'+widths+'" height="'+Math.abs(y-Y(0))+'" fill="'+(v[i]<0?'#aa693c':'#558b89')+'"/>';
 else if(i&&!(key==='操作利率'&&x.月份==='2026-11'))svg+='<path stroke="#087973" fill="none" stroke-width="2" d="M'+X(i-1)+' '+Y(v[i-1])+(key==='操作利率'?'H'+p+'V'+y:'L'+p+' '+y)+'"/>';
 if(x.月份===m)svg+='<path stroke="#795a87" stroke-dasharray="3 3" d="M'+p+' 16V181"/><circle fill="#795a87" cx="'+p+'" cy="'+y+'" r="4"/>';
 if(x.月份.endsWith('-01'))svg+='<text text-anchor="middle" x="'+p+'" y="202">'+x.月份.slice(0,4)+'</text>';
 svg+='<rect x="'+(p-3)+'" width="7" y="14" height="174" fill="transparent"><title>'+x.月份+'　'+fmt(v[i])+unit+'</title></rect>';
 });
 el('seriesPlot').innerHTML=svg+'</svg>';
}
const [inputs,tests,attr,errorsByMonth]=EXTDATA;
function extension(m,b,filter){
 trend(b,m);
 const a=tests.filter(filter),s=a.find(x=>x.方案==='三项合计'),base=a[0],z=inputs.find(x=>x.月份===m),r=attr.find(x=>filter(x)&&x.月份===m);
 el('gain').textContent='三项一起加入　'+fmt(base.解释度)+'% → '+fmt(s.解释度)+'%　变化 '+sign(s.增量)+' 个百分点。'+(s.下界<=0&&s.上界>=0?'增量区间跨零，方向仍有不确定性。':'');
 el('periodNote').textContent='完整评估期 '+s.首月+' 至 '+s.末月+'　共 '+s.期数+' 个月　·　观察月仅影响下方月度分解';
 table('tests',['方案','滚动解释度','增量','增量95%区间','RMSE','MAE','改善月数'],a.map(x=>[x.方案,fmt(x.解释度)+'%',x===base?'—':'<b style="color:'+(x.增量>0?'#087973':'#a45320')+'">'+sign(x.增量)+'</b>',x===base?'—':fmt(x.下界)+' 至 '+fmt(x.上界),fmt(x.RMSE),fmt(x.MAE),x===base?'—':x.改善月数+'/'+x.期数]));
 el('expandMonth').hidden=!r;
 el('monitor').textContent=!z?'2017年起有共同指标。':m+'　'+z.操作期限+'逆回购 '+fmt(z.操作利率)+'%　·　政府债净融资 '+fmt(z.政府债净融资,0)+' 亿元　·　对政府债权月增 '+fmt(z.债权增量,0)+' 亿元　·　AAA利差 '+fmt(z['信用利差'+b])+' BP'+(m==='2026-11'?'。本月切换操作期限，剔除期限差。':'')+(r?'':'　训练期暂不分解。');
 if(r){
 let keys=['历史均值','资金面','增长与信用','物价','海外利率',...(r.短端联动==null?[]:['短端联动']), '政策利率','债券供需','信用利差','残差'];
 table('extended',['贡献 BP',...keys],[[m,...keys.map(k=>sign(r[k]))]]);
 el('reconcile').textContent='实际 '+sign(r.变动)+' BP，扩展拟合 '+sign(r.拟合)+' BP。共同基准残差 '+sign(r.基准残差)+' BP，扩展残差 '+sign(r.残差)+' BP。供需项中，供给 '+sign(r.供给贡献)+' BP，需求 '+sign(r.需求贡献)+' BP。';
 }
 table('indicators',['月份','逆回购 %','变动 BP','净融资 亿元','债权增量 亿元','AAA %','国债 %','利差 BP','利差变化 BP'],[...inputs].reverse().map(x=>[x.月份,x.操作期限+' '+fmt(x.操作利率),sign(x.政策变动),fmt(x.政府债净融资,0),fmt(x.债权增量,0),fmt(x['企业债AAA'+b],4),fmt(x['国债'+b],4),fmt(x['信用利差'+b]),sign(x['利差变动'+b])]));
}
for(let [id,data,n] of [['Test',tests,'增量检验'],['Data',inputs,'扩展指标'],['Attr',attr,'扩展归因'],['Errors',errorsByMonth,'扩展回测']])el('export'+id).onclick=()=>save(data,n);
