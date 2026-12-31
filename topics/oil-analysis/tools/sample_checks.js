// Test-only calculations from original observations. No dashboard calculation helpers.
const assert=require("node:assert/strict");
const day=86400000, finite=Number.isFinite;
const shift=(d,n)=>new Date(Date.parse(d)+day*n).toISOString().slice(0,10);
function month(d,n){
  const x=new Date(d),date=x.getUTCDate();
  x.setUTCDate(1);x.setUTCMonth(x.getUTCMonth()+n+1);x.setUTCDate(0);
  x.setUTCDate(Math.min(date,x.getUTCDate()));
  return x.toISOString().slice(0,10);
}
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
const near=(x,y,tol=1e-8)=>assert(x===y||(finite(x)&&finite(y)&&Math.abs(x-y)<tol),x+" vs "+y);
const pct=(x,b)=>(x/b-1)*100;
const bp=(a,b)=>Math.round((a-b)*100);
function native(s,k){
  const v=s.macroNative[k].values;
  return Object.keys(v).sort().filter(d=>d>=s.dates[0]&&d<=s.kpis.latest_date&&finite(v[d]));
}
function macro(s){
  const {dxy:{values:x},dff:{values:f},dgs10:{values:y}}=s.macroNative;
  const usd=native(s,"dxy"),rates=native(s,"dgs10").filter(d=>finite(f[d]));
  const common=rates.filter(d=>finite(x[d]));
  const end=rates.at(-1),base=rates.at(-6);
  return {usd,rates,common,spread:bp(y[end],f[end]),
    p5:pct(x[usd.at(-1)],x[usd.at(-6)]),
    alerts:usd.filter((d,i)=>i>=5&&Math.abs(pct(x[d],x[usd[i-5]]))>=2).length,
    attr:{long:bp(y[end],y[base]),short:bp(f[base],f[end]),net:bp(y[end],f[end])-bp(y[base],f[base])},
    horizon(n){
      const d=common.at(-1),b=common.at(-1-n);
      const [u,r,span]=({5:[.5,10,12],20:[1,20,40],60:[2,35,110]})[n];
      if(!b||shift(d,7)<s.kpis.latest_date||shift(b,span)<d||[s.macroNative.dxy,s.macroNative.dff,s.macroNative.dgs10].some(t=>t.cached))return {side:null};
      const usd=pct(x[d],x[b]),long=bp(y[d],y[b]),short=bp(f[d],f[b]);
      const sign=Math.abs(usd)+1e-10<u?0:Math.sign(usd);
      const opposed=[long,short].some(v=>Math.abs(v)>=r&&sign*v<0);
      return {end:d,start:b,usd,long,short,side:!sign||opposed?0:-sign};
    }};
}
function oil(s){
  return Array.from(s.sessions.brent,(i,j)=>({date:s.dates[i],p:s.brent[i],
    ret:j?pct(s.brent[i],s.brent[s.sessions.brent[j-1]]):null}));
}
function dollarPairs(s){
  const x=s.macroNative.dxy.values,rows=oil(s);
  return rows.flatMap(({date,ret},i)=>{
    const b=rows[i-1]?.date;
    return b&&x[b]>0&&x[date]>0&&shift(b,5)>=date?[{date,x:pct(x[date],x[b]),y:ret}]:[];
  });
}
function midRanks(v){
  const sorted=[...v].sort((x,y)=>x-y);
  return v.map(x=>(sorted.indexOf(x)+sorted.lastIndexOf(x))/2+1);
}
function regression(points,spearman=false){
  const vector=k=>{const a=points.map(t=>t[k]);return spearman?midRanks(a):a};
  const x=vector("x"),y=vector("y"),mx=mean(x),my=mean(y);
  let xx=0,yy=0,xy=0;
  for(let i=0;i<x.length;i++){
    xx+=(x[i]-mx)**2;yy+=(y[i]-my)**2;xy+=(x[i]-mx)*(y[i]-my);
  }
  if(!xx||!yy)return {r:null};
  const r=xy/Math.sqrt(xx*yy),slope=xy/xx;
  return {r,r2:r*r,slope,alpha:my-mx*slope};
}
function seasonal(s,key){
  const v=new Map();
  s.eiaDates.forEach((d,i)=>{const x=s.eiaWeekly[key][i];if(d<=s.kpis.latest_date&&finite(x))v.set(d,x)});
  const date=[...v.keys()].at(-1);
  assert(date,key+" missing weekly observations");
  const change=d=>v.get(d)-v.get(shift(d,-7));
  const four=d=>mean([0,7,14,21].map(offset=>v.get(shift(d,-offset))));
  const refs=[];
  for(let i=1;i<=5;i++){
    const target=month(date,-12*i);
    const closest=[...v.keys()].filter(d=>d.slice(0,4)===target.slice(0,4)&&Math.abs(Date.parse(d)-Date.parse(target))<=3*day)
      .sort((a,b)=>Math.abs(Date.parse(a)-Date.parse(target))-Math.abs(Date.parse(b)-Date.parse(target)))[0];
    if(closest)refs.push(closest);
  }
  const vals=refs.map(d=>v.get(d)),diff=refs.map(change).filter(finite),fourRefs=refs.map(four).filter(finite);
  const avg=vals.length>=3?mean(vals):null,normal=diff.length>=3?mean(diff):null;
  const excess=normal!==null&&finite(change(date))?change(date)-normal:null;
  const sign=x=>Math.sign(Number(x.toFixed(key==="gasSupplied"?3:2)));
  const level=sign(key==="spr"?change(date):v.get(date)-avg);
  const side=excess===null||avg===null?null:!level||level!==sign(excess)?0:["spr","gasSupplied"].includes(key)?level:-level;
  const rank=avg===null?null:100*vals.reduce((n,x)=>n+(x<v.get(date)?1:x===v.get(date)?.5:0),0)/vals.length;
  return {date,n:refs.length,paired:diff.length,avg,normal,excess,rank,side,
    fourGap:fourRefs.length>=3&&finite(four(date))?pct(four(date),mean(fourRefs)):null};
}
module.exports={near,shift,month,mean,pct,bp,macro,oil,dollarPairs,regression,seasonal};
