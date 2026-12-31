const fs=require('fs'),ui={};global.document={createElement(){return {click(){}}},getElementById(id){return ui[id]??={querySelectorAll(){return Array.from({length:6},()=>({style:{},cells:Array.from({length:14},()=>({style:{}}))}))},set innerHTML(v){this.html=v;if(v.startsWith('<option>'))this.value=v.split('>')[1].split('<')[0];if(v.includes('NaN')||v.includes('undefined'))throw Error(id)}}}}
const location={search:''};
for(const basis of ['月均','月末']){
const rateKey=basis==='月均'?'中债10年':'月末10年';
eval(fs.readFileSync("行业红利与国债.html","utf8").split('<script>').find(s=>s.trim().startsWith('const [D,')).split('</script>')[0]+`
for(let n of ns)for(let m of uniq(R.map(x=>x.口径))){$('sector').value=n;$('mode').value=m;draw()}
for(let v of [D,W,R])save(v,'test')
console.log(D.length,W.length,R.length)`)

}
