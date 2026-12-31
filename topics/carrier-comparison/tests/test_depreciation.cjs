const fs=require('./fixtures.cjs'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx={};
for(const f of ['ocf','receivables','provision','quality','depreciation'])vm.runInNewContext(fs.readText(f+'.js','utf8'),ctx);
const annual=JSON.parse(fs.readText('annual.json','utf8'));
const check=(v,n)=>assert.equal(Math.round(v*100)+0,n);
for(const [id,d] of Object.entries(annual)){
  d.ar=vm.runInNewContext('arReports["'+d.ticker+'"]',ctx);
  d.history=vm.runInNewContext('operatingHistory["'+d.ticker+'"]',ctx);
  const s=d.study=ctx.creditStudy(d);
  d.b={net:d.cash25[0]-d.cash25[1]-d.cash25[2]};
  const calc=(l,r=50,res=0,c=false)=>ctx.networkCase(d,l,r,res,c);
  const ten=calc(10),seven=calc(7);
  check(ten.profit,{mobile:146889,telecom:32075,unicom:17547}[id]);
  if(id==='telecom')assert.equal(ten.released,null);
  else check(ten.released,id==='mobile'?14808:969);
  assert.equal(seven.cash,ten.cash);
  if(id==='unicom')assert.equal(seven.paid,null);
  for(const clean of [false,true])for(const residual of [0,1,2,3]){
    const q=calc(10,50,residual,clean);
    check(calc(10,q.breakEven*10,residual,clean).profit,Math.round(d.div25*100));
    assert.ok(q.profit>calc(8,50,residual,clean).profit);
  }
}
console.log('折旧年限、披露增益、股息临界年限与现金独立性校验通过');
