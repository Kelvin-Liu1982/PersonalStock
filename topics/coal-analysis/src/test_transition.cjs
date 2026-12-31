const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {baseline:base,scenarios}=require('../data/07_长期转型.json');
const path=vm.runInNewContext(fs.readFileSync(__dirname+'/transition.js','utf8')+'\ncoalPath');
const p=scenarios['基准'];
function year(changes={}){return path(base,{...p,...changes}).at(-1)}
function close(actual,expected){assert(Math.abs(actual-expected)<1e-7,actual+' vs '+expected)}
for(const params of Object.values(scenarios)){
  const rows=path(base,params);
  assert.equal(rows.length,6);
  for(const k of ['t','c']){
    close(rows[0][k+'gap'],0);
    for(const r of rows)close(r[k+'supply']-r[k+'use'],r[k+'gap']);
    assert.equal(Math.sign(rows.at(-1)[k+'gap']),params===scenarios['供给收缩']?-1:1);
  }
}
const flat=year({growth:0,clean:0,otherPower:0,endBurn:p.burn,iron:0,endCoke:p.coke,chemical:0,building:0});
close(flat.tuse,0);close(flat.cuse,0);
const normal=year();
close(year({chemical:p.chemical+100}).tgap,normal.tgap-100);
close(year({chemical:p.chemical+100}).cgap,normal.cgap);
close(year({pci:0}).cgap,normal.cgap);
close(year({cNew:p.cNew+100}).cgap,normal.cgap+p.cRun);
close(year({tExit:p.tExit+100}).tgap,normal.tgap-100);
close(year({cTrade:p.cTrade-100}).cgap,normal.cgap-100);
assert(year({clean:10}).tuse<normal.tuse);
assert(year({iron:-4}).cuse<normal.cuse);
assert.equal(year({clean:35}).coal,0);
assert(year({clean:35}).spill>0);
console.log('07 scenario checks passed');
