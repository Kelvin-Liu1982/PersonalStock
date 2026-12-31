const fs=require('fs'),ui={};global.document={createElement(){return {click(){}}},getElementById(id){return ui[id]??={set innerHTML(v){this.html=v;if(v.startsWith('<option>'))this.value=v.split('>')[1].split('<')[0];if(v.includes('NaN')||v.includes('undefined'))throw Error(id)}}}}
const location={search:''};
for(const basis of ['月均','月末']){
const rateKey=basis==='月均'?'中债10年':'月末10年';
eval(fs.readFileSync("红利与国债.html","utf8").split('<script>').find(s=>s.trim().startsWith('const [D,')).split('</script>')[0]+`
for(let n of Object.keys(charts)){$('line').value=n;$('line').onchange()}
for(let x of S){$('period').value=x.口径;$('period').onchange()}
for(let x of U){$('obj').value=x.对象;$('signal').value=x.变量;$('signal').onchange();if($('test').html.split('<tr>').length!==7)throw Error('rows')}
for(let v of [D,S,U])save(v,'test')
console.log(D.length,S.length,U.length)`)

}
