const $ = s=>document.querySelector(s);
const catalog = window.researchCatalog;
const {profiles,carriers} = window.companyResearch;
function el(tag,text,cls){
  const node=document.createElement(tag);
  if (text!=null) node.textContent=text;
  if(cls) node.className=cls;
  return node;
}
function link(text,href){
  const a=el('a',text);
  a.href=href;
  return a;
}
function tabs(target,labels,active,select){
  target.replaceChildren();
  labels.forEach((label,i)=>{
    const b=el('button',label);
    b.setAttribute('aria-pressed',i===active);
    b.onclick=()=>select(i);
    target.append(b);
  });
}
function table(rows){
  const wrap=el('div',null,'scroll');
  const t=el('table');
  rows.forEach((row,i)=>{
    const tr=el('tr');
    row.forEach((v,j)=>{
      const cell=el(i&&j?'td':'th');
      cell.append(v instanceof Node?v:String(v??'—'));
      tr.append(cell);
    });
    t.append(tr);
  });
  wrap.append(t);
  return wrap;
}
const archive=key=>'company.html?code='+encodeURIComponent(key);
