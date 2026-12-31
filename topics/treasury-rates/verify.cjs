const fs=require('fs'),ui={};global.document={getElementById(id){return ui[id]??={set innerHTML(v){this.html=v;if(v.startsWith('<option>'))this.value=v.split('>')[1].split('<')[0];if(v.includes('NaN')||v.includes('undefined'))throw Error(id)},insertAdjacentHTML(){}}}}
const location={search:''};
for(const basis of ['月均','月末']){
const rateKey=basis==='月均'?'中债10年':'月末10年';
eval(fs.readFileSync("国债传导研究.html","utf8").split('<script>').find(s=>s.trim().startsWith('const [D,')).split('</script>')[0]+`
for(let n of names){$('metric').value=n;update(true);for(let m of uniq(R.filter(x=>x.指标==n).map(x=>x.模型))){$('model').value=m;update(false)}}
for(let k of Object.keys(D[0]).slice(1)){$('series').value=k;$('series').onchange()}
console.log(D.length,R.length,T.length,names.length)`)

}
