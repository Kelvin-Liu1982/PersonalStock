// Evaluate the same offline snapshot and actual live recomputation code as the page.
const fs=require("node:fs"),vm=require("node:vm");
const html=fs.readFileSync("output/crude_oil_dashboard.html","utf8");
const src=html.slice(html.indexOf("const SNAPSHOT ="),html.indexOf("/* ---------- init ---------- */"));
const context=vm.createContext({console,Chart:{register(){}},window:{addEventListener(){}},
  document:{addEventListener(){},getElementById(){return null}}});
vm.runInContext(src,context);
const evaluate=expr=>vm.runInContext(expr,context);
const snapshot=evaluate("SNAPSHOT");
const live=evaluate("computeDerived(SNAPSHOT,null)");
live.kpis.latest_date=snapshot.kpis.latest_date;
module.exports={snapshot,live,evaluate};
