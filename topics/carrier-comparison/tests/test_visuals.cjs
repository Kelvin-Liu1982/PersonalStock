const fs=require('./fixtures.cjs'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx={ratio:(n,d)=>100*n/d};
vm.runInNewContext(fs.readText('visuals.js','utf8')+';this.v=carrierVisuals;',ctx);
const flow=([ocf,paid,lease])=>({ocf,paid,lease,net:ocf-paid-lease});
const check=(n,m)=>assert.equal(Math.round(n*100),Math.round(m*100));
for(const d of Object.values(require('../annual.json'))){
 const a=flow(d.cash24),b=flow(d.cash25),{walk,parts}=ctx.v.bridge(a,b);
 check(walk[0],a.net);check(walk.at(-1),b.net);
 check(parts[1],a.paid-b.paid);check(parts[2],a.lease-b.lease);
}
const {gap,ar,rev,share}=ctx.v.exposure(1058.22,1222.39,5437.69,5380.35);
check(gap,175.33);check(ar-rev,16.57);check(share,22.72);
check(ctx.v.exposure(100,105,200,210).gap,0);
console.log('自由现金流瀑布、应收基准及增速差校验通过');
