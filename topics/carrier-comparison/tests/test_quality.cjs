const fs=require('./fixtures.cjs'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx={};
for(const f of ['ocf','receivables','provision','quality'])vm.runInNewContext(fs.readText(f+'.js','utf8'),ctx);
const annual=JSON.parse(fs.readText('annual.json','utf8'));
const check=(v,n)=>assert.equal(Math.round(v*100)+0,n);
const expected={mobile:[2592,2026,1520,2240],telecom:[0,0,0,0],unicom:[2455,2017,1236,2039]};
for(const [id,d] of Object.entries(annual)){
  d.ar=vm.runInNewContext('arReports["'+d.ticker+'"]',ctx);
  d.history=vm.runInNewContext('operatingHistory["'+d.ticker+'"]',ctx);
  const s=d.study=ctx.creditStudy(d);
  const years=vm.runInNewContext('earningsHK["'+d.ticker+'"]',ctx);
  const calc=(scope,ar=true,flat=false)=>ctx.annualQuality(d,1,scope,ar,flat);
  for(const a of years)assert.equal(a.op+a.interest+a.equity+a.other,a.pbt);
  check(calc(0,false).profit,Math.round(d.profit25*100));
  const q=calc(1),prev=ctx.annualQuality(d,0,1,false,false);
  check(q.profit,{mobile:135131,telecom:33185,unicom:15509}[id]);
  if(id==='unicom'){
    check(calc(1,false).profit,17526);
    check(calc(2).profit,10614);
    check(calc(1,true,true).profit,13405);
    check(prev.profit,16602);
  }
  check(calc(2).pretax,Math.round(calc(2).op*100)+years[1].interest);
  check(calc(1,true,true).ebitda,Math.round(q.ebitda*100));
  check(q.ar,Math.round(ctx.creditCase(d,false,false).extra*100)+0);
}
const bridge=ctx.unicomBridge();
assert.deepEqual([8,11,13].map(i=>bridge[i][2]),[2558,199,203]);
