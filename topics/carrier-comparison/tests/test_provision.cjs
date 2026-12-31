const fs=require('./fixtures.cjs'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx={};
for(const f of ['ocf','receivables','provision'])vm.runInNewContext(fs.readText(f+'.js','utf8'),ctx);
const annual=JSON.parse(fs.readText('annual.json','utf8'));
const check=(v,n)=>assert.equal(Math.round(v*100)+0,n);
const expected={mobile:[2592,2026,1520,2240],telecom:[0,0,0,0],unicom:[2455,2017,1236,2039]};
for(const [id,d] of Object.entries(annual)){
  d.ar=vm.runInNewContext('arReports["'+d.ticker+'"]',ctx);
  d.history=vm.runInNewContext('operatingHistory["'+d.ticker+'"]',ctx);
  const s=d.study=ctx.creditStudy(d);
  const [a,b,c,e]=s.roll23;
  assert.equal(a+b-c,e);
  if(id!=='unicom')assert.equal(e+s.charge[1]-s.write[1],d.ar.movement[0]);
  const all=ctx.creditCase(d,false,false),long=ctx.creditCase(d,true,false);
  const [extra,impact,div,over]=expected[id];
  check(all.extra,extra);
  check(all.impact,impact);
  check(all.divChange,div);
  check(long.extra,over);
  check(ctx.creditCase(d,false,true).impact,extra);
  assert.ok(Math.abs(all.adjustedDiv+all.divChange-d.profit25*d.payout[2025]/100)<1e-8);
  assert.ok(Math.abs(long.extra-ctx.arBridge(d.ar).rate/100)<1e-8);
  if(id==='mobile'){check(s.carry[0],7921);check(s.carry[1],6468)}
}
console.log('计提、跨期余额、税率及股息敏感性测试通过');
