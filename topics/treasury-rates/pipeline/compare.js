(()=>{
 const rows=TIMESERIES, h=document.getElementById('horizon'), modes=['单月','累计','纯后续'];
 for(let j=0;j<=Math.max(...rows.map(x=>x[2]));j++)h.add(new Option(j===0?'0（当月）':j,j));
 h.value='1';
 const cell=r=>r?r.slice(4).map(x=>x.toFixed(2)).join(' ').replace(/^([^ ]+) (.*) (.*)$/,'$1 [$2, $3]')+' · '+r[3]:'—';
 (h.onchange=()=>{const a=rows.filter(r=>r[2]===+h.value);
 document.getElementById('timingTable').innerHTML='<table><thead><tr><th>指标</th><th>单月</th><th>累计</th><th>纯后续</th></tr></thead><tbody>'+[...new Set(a.map(x=>x[0]))].map(k=>'<tr><td>'+k+'</td>'+modes.map(m=>'<td>'+cell(a.find(x=>x[0]===k&&x[1]===m))+'</td>').join('')+'</tr>').join('')+'</tbody></table>'})();
})();
