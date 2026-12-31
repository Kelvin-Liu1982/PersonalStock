const fs=require('./fixtures.cjs'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx={};
for(const f of ['ocf','receivables','provision','quality','valuation'])vm.runInNewContext(fs.readText(f+'.js','utf8'),ctx);
const [hks,cases]=vm.runInNewContext('[hkValues,returnCases]',ctx);
const annual=require('../annual.json');
const expected={
 mobile:[866.35,1317.94,844.77,65.563],telecom:[531.43,297.56,443.05,4.299],unicom:[154.01,158,138.40,4.944]
};
for(const [id,d] of Object.entries(annual)){
 const [net,profit,fcf,limit]=expected[id],h=hks[d.ticker];
 d.ar=vm.runInNewContext('arReports["'+d.ticker+'"]',ctx);
 d.history=vm.runInNewContext('operatingHistory["'+d.ticker+'"]',ctx);
 d.study=ctx.creditStudy(d);
 d.ttm={net};d.live={trailing:profit,fcf:net,rate:d.payout[2025],series:[...h.old,d.cash24,d.cash25]};
 const b=ctx.investorCash(d,.5,.1);
 assert.equal(+b.fcf.toFixed(2),fcf);
 for(const c of cases)for(const n of [3,4,5]){
   const run=price=>ctx.valueHK(b,h,price,.85507,n,8,c,h.exit);
   const v=run(h.price);
   assert(Math.abs(run(v.limit).irr-8)<1e-8);
   assert(Math.abs(v.pv(v.irr/100)-h.price)<1e-8);
   assert(run(h.price*.9).irr>v.irr);
   if(n===5&&c===cases[1])assert.equal(+v.limit.toFixed(3),limit);
 }
 assert.equal(ctx.investorCash(d,1,0).fcf,net);
}
console.log('正常化现金、买价与年化收益率反算通过');
