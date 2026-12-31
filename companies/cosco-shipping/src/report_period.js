// 区分财报分析截止季度与行情、公告的独立更新日。
const report=(()=>{
 const ops=__QUARTERLY__.ops,latest=last(ops).d;
 const select=$('#globalQuarter'),listeners=[];
 for(const r of ops.slice().reverse())select.add(new Option(r.d,r.d));
 function refresh(){
   const anchor=[...document.querySelectorAll('main section')].find(el=>el.getBoundingClientRect().bottom>120);
   const top=anchor?.getBoundingClientRect().top;
   clearTips();
   $('#restoreQuarter').disabled=select.value===latest&&state.lag===4;
   $('#quarterBack').disabled=select.selectedIndex===ops.length-1;
   $('#quarterNext').disabled=select.selectedIndex===0;
   $('#timeBasis').textContent=(state.historical?'历史复盘 · 市场截点 '+state.cutoff:'市场快照 '+state.marketDate)+' · 周报、分红回购及更新状态独立更新';
   for(const fn of listeners)fn();
   if(anchor&&top!=null)window.scrollBy({top:anchor.getBoundingClientRect().top-top,behavior:'instant'});
 }
 const state={
   get historical(){return select.value!==latest},
   get forecast(){return __QUARTERLY__.model.forecasts.find(x=>x.base===select.value)},
   get cutoff(){return state.forecast.cutoff},
   get marketDate(){return state.historical?state.cutoff:__QUARTERLY__.asof},
   get end(){return select.value},
   get row(){return ops.find(r=>r.d===select.value)},
   get label(){return state.lag===4?'同比':'环比'},
   lag:4,
   scope(data){return data.filter(r=>{
     const key=String(r.period??r.d??r.end).replace(' ','').replace('H1','Q2');
     return (key.length===4?key+'Q4':key)<=state.end;
   })},
   on(fn){listeners.push(fn)},
   render(fn){listeners.push(fn);fn()},
 };
 select.onchange=refresh;
 $('#quarterBack').onclick=()=>{select.selectedIndex++;refresh()};
 $('#quarterNext').onclick=()=>{select.selectedIndex--;refresh()};
 choices($('#globalBasis'),['同比','环比'],0,i=>{state.lag=i?1:4;refresh()});
 $('#restoreQuarter').onclick=()=>{select.value=latest;$('#globalBasis button').click()};
 return state;
})();
