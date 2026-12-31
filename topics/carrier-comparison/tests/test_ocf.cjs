// 在专题目录执行 node test_ocf.cjs，不需要浏览器或网络。
const assert=require('node:assert/strict');
const fs=require('./fixtures.cjs');
const vm=require('node:vm');
const {carriers}=JSON.parse(fs.readText('../../registry/profiles.js','utf8').split('window.companyResearch = ')[1].trim().replace(/;$/,''));
const ctx={};
vm.runInNewContext(fs.readText('ocf.js','utf8')+';this.series=operatingHistory;',ctx);
const {series,operatingRows}=ctx;
for(const c of Object.values(carriers)){
  const s=series[c.code],h=c.records['2026H1'].metrics.cash,q=c.records['2026Q3'].metrics.cash;
  const expected={y24:c.funding.cash24[0],y25:c.funding.cash25[0],h25:h.prior,h26:h.now};
  if(q)Object.assign(expected,{m25:q.prior,m26:q.now});
  for(const [p,x] of Object.entries(expected)){
    const row=operatingRows(s[p]);
    assert.equal(row.ocf,Math.round(x*100),c.code+p);
    assert.equal(row.ocf,row.gross+row.tax+row.interest);
    if(row.core!=null) assert.equal(row.ocf,row.core+row.ap+row.ar+row.other+row.tax+row.interest);
  }
}
const m=series['00941.HK'];
assert.equal(m.y25[2]-m.y24[2],-82159);
assert.equal(m.h26[2]-m.h25[2],34117);
assert.equal(m.y25[2]-m.h25[2],16653);
assert.equal(m.h26[6]+m.y25[6]-m.h25[6]-16653,247288);
assert.equal(series['00762.HK'].h26[2],null);
console.log('三家公司港股经营现金流、调节项与应付敏感性校验通过');
