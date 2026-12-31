// 四张数据卡统一验证点击、键盘、可见性与标题。
const assert=require('node:assert/strict');
const fs=require('fs');
const html=fs.readFileSync(__dirname+'/../output/gold-terminal.html','utf8');
const scripts=[...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
function mk(id){
  const el={id,attrs:{},_h:'',_t:'',handlers:{},
    setAttribute(k,v){this.attrs[k]=v;},getAttribute(k){return k in this.attrs?this.attrs[k]:null;},
    removeAttribute(k){delete this.attrs[k];},hasAttribute(k){return k in this.attrs;},
    addEventListener(ev,fn){(this.handlers[ev]=this.handlers[ev]||[]).push(fn);},
    scrollIntoView(){}, focus(){}, querySelector(){return mk('q');}, querySelectorAll(){return [];},
    classList:{add(){},remove(){},toggle(){},contains(){return false;}}};
  Object.defineProperty(el,'innerHTML',{get(){return this._h;},set(v){this._h=v;}});
  Object.defineProperty(el,'textContent',{get(){return this._t;},set(v){this._t=v;}});
  return el;
}
const byId={gdtDemandChart:mk('gdtDemandChart'),gdtSupplyChart:mk('gdtSupplyChart'),
  gdtDemLegend:mk('gdtDemLegend'),gdtSupLegend:mk('gdtSupLegend'),gdtFoot:mk('gdtFoot'),gdtTip:mk('gdtTip'),
  gdtQuarter:mk('gdtQuarter'),gdtDemand:mk('gdtDemand'),gdtSupply:mk('gdtSupply'),gdtMix:mk('gdtMix'),gdtPanelMeta:mk('gdtPanelMeta'),
  cbCountry:mk('cbCountry'),cbMonthly:mk('cbMonthly'),cbAnnual:mk('cbAnnual'),cnCbMonthly:mk('cnCbMonthly')};
const titles={cb:'央行购金',cnCb:'中国央行购金',debt:'美债务/GDP',gdt:'全球黄金供需'};
for(const id of Object.keys(titles)){
  const card=byId[id+'Toggle']=mk(id+'Toggle');
  const panel=byId[id+'Panel']=mk(id+'Panel');
  const label=mk('sl');
  card.querySelector=()=>label;
  card.setAttribute('aria-expanded','false');
  panel.setAttribute('hidden','');
}
global.window={GOLD_PANEL_DATA:{},addEventListener(){},location:{protocol:'file:'},confirm:()=>true,alert(){},prompt(){},innerWidth:1400,innerHeight:900};
global.location=window.location;
for(const [,id,width,height] of html.matchAll(/id="(dt\w+)" viewBox="0 0 (\d+) (\d+)"/g)){
  byId[id]=mk(id);
  byId[id].viewBox={baseVal:{width:Number(width),height:Number(height)}};
}
global.navigator={}; global.setInterval=()=>{};
global.IntersectionObserver=class{constructor(){}observe(){}unobserve(){}};
global.document={getElementById:id=>byId[id]||mk(id),querySelector:sel=>sel==='#gdtToggle .sl'?byId.gdtToggle.querySelector('.sl'):mk('q'),querySelectorAll:()=>[],createElement:()=>mk('t'),body:{appendChild(){},removeChild(){}}};
eval(scripts[1]);
eval(scripts[2]);
assert.ok(byId.gdtQuarter.textContent);
titles.gdt+=' · '+byId.gdtQuarter.textContent;
for(const [id,title] of Object.entries(titles)){
  const card=byId[id+'Toggle'], panel=byId[id+'Panel'];
  const label=card.querySelector('.sl');
  function check(open){
    assert.equal(panel.hasAttribute('hidden'),!open,id);
    assert.equal(card.getAttribute('aria-expanded'),String(open),id);
    assert.equal(label.textContent || label.innerHTML,title+' · '+(open?'收起 ▴':'点击展开 ▾'));
  }
  assert.equal(card.handlers.click.length,1);
  assert.equal(card.handlers.keydown.length,1);
  card.handlers.click[0]();
  check(true);
  card.handlers.click[0]();
  check(false);
  for(const [key,open] of [['Enter',true],['Escape',true],[' ',false]]){
    let prevented=false;
    card.handlers.keydown[0]({key,preventDefault(){ prevented=true; }});
    assert.equal(prevented,key!=='Escape');
    check(open);
  }
  console.log(id,'PASS');
}
