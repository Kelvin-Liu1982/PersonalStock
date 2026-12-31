const assert=require('node:assert/strict'),fs=require('./fixtures.cjs'),vm=require('node:vm');
const ctx={window:{},fields:{revenue:1,profit:1,cash:1}};
for(const f of ['../../registry/profiles.js','quarter.js'])vm.runInNewContext(fs.readText(f,'utf8'),ctx);
const {carriers,profiles}=ctx.window.companyResearch;
for(const c of Object.values(carriers)){
  assert(profiles[c.key]);
  for(const [p,base] of [['2026Q1',null],['2026H1','2026Q1'],['2026Q3','2026H1']]){
    const q=ctx.quarterMetrics(c,p,base);
    for(const k of Object.keys(ctx.fields)){
      if(c===carriers.unicom&&k==='cash'){assert.equal(q.cash,undefined);continue}
      for(const period of ['now','prior']){
        const reconstructed=q[k][period]+(base?c.records[base].metrics[k][period]:0);
        assert.equal(Math.round(reconstructed*100),Math.round(c.records[p].metrics[k][period]*100));
      }
    }
  }
}
const m=carriers.mobile;
for(const p of ['2026Q1','2026Q3']){
 const r=m.records[p],source=m.funding.ifrsChecks[p];
 assert.equal(r.ifrs,source.url);
 for(const k of Object.keys(ctx.fields))assert.deepEqual(['now','prior'].map(t=>Math.round(r.metrics[k][t]*100)),Array.from(source[k]));
}
const q=ctx.quarterMetrics(m,'2026Q3','2026H1');
assert.equal(q.profit.now,272.64);
assert.equal(q.profit.prior,311.18);
assert.equal(q.revenue.now,2422.6);
assert.equal(q.cash.now,704.36);
console.log('三家公司单季还原累计、移动港股原值、缺项和档案关联校验通过');
const f=m.funding;
const baseNet=f.cash25[0]+m.records['2026Q3'].metrics.cash.now-m.records['2026Q3'].metrics.cash.prior
 -(f.cash25[1]-f.capex[2025]+f.capex[2026])-f.cash25[2];
assert.equal(Math.round((baseNet-f.div25)*100),-21086);
assert.equal(Math.round((baseNet-f.nineLease[1]+f.nineLease[0]-f.div25)*100),-27678);
