const fs=require('./fixtures.cjs'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx={};
vm.runInNewContext(fs.readText('receivables.js','utf8')+';this.r=arReports;',ctx);
for(const [ticker,r] of Object.entries(ctx.r)){
  const [open,charge,write,close]=r.movement;
  assert.equal(open+charge-write,close,ticker);
  const b=ctx.arBridge(r);
  assert.equal(b.current-b.old,b.volume+b.rate);
  assert.ok(r.long.every((n,i)=>n<(r.gross||r.net)[i]));
  const d={ar:r,earnings:300,ocf:1200,net:250,payout:{2025:75}};
  const delay=ctx.arStress(d,-5,0),loss=ctx.arStress(d,0,1);
  assert.equal(delay.profit,d.earnings);
  assert.equal(loss.ocf,d.ocf);
  assert.equal(loss.net,d.net);
  assert.ok(Math.abs(delay.ocf-(d.ocf-r.net[3]*.0005))<1e-8);
  assert.ok(Math.abs(loss.profit-(d.earnings-r.net[3]*.0001))<1e-8);
}
const m=ctx.arBridge(ctx.r['00941.HK']);
assert.equal(m.old,6412);
assert.equal(m.current,10339);
assert.equal(Math.round(m.rate),2240);
assert.equal(16069-9337-m.current+m.old,2805);
assert.equal(ctx.arBridge(ctx.r['00728.HK']).current,1513);
assert.equal(ctx.arBridge(ctx.r['00762.HK']).current,11764);
console.log('三家公司准备变动、账龄归因和现金利润分离测试通过');
