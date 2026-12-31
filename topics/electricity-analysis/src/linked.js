    // Shared by the static workbook build and the interactive dashboard.
    function policyValue(model,state){
      const out={...state};
      const ops={'+':(a,b)=>a+b,'-':(a,b)=>a-b,'*':(a,b)=>a*b,'/':(a,b)=>a/b,MIN:Math.min,MAX:Math.max};
      const value=x=>Array.isArray(x)?ops[x[0]](value(x[1]),value(x[2])):typeof x==='string'?out[x]:x;
      for(const [key,,,tree] of model.calc)out[key]=value(tree);
      return out;
    }
    function runIndustry(m,choice,changes={}){
      const [power,policy,transition,price,fin]=m;
      const [demand,mix,margin,issuer]=choice;
      const b=power.base,years=price.years;
      const path=years.map((year,i)=>{
        const a=power.cases[demand][i],t=transition.cases[mix][i];
        return {...t,load:a.load+(changes.load||0),add:a.add,
          windRate:t.windRate+(changes.rate||0),solarRate:t.solarRate+(changes.rate||0),
          burn:t.burn+(changes.burn||0)};
      });
      for(const row of path)for(const [k,title,min,max] of [...power.drivers,...transition.drivers.slice(-2)])
        if(!Number.isFinite(row[k])||row[k]<min||row[k]>max)throw Error(title+' 超出模型范围');
      const trans=projectTransition(transition,path);
      const adjusted=path.map((d,i)=>{
        const prior=i?trans[i-1]:b,t=trans[i];
        return {...d,windH:200*t.wind/(prior.windCap+t.windCap),solarH:200*t.solar/(prior.solarCap+t.solarCap)};
      });
      const energy=simulatePower(power,adjusted,power.heat);
      const paths=price.paths.map(([name,year,h,factor,source],j)=>{
        const i=j%3;
        if(name==='煤电'){h=price.plants[0][2]*energy[i].hours/b.hours;factor=path[i].burn/b.burn}
        if(name==='陆风')h=adjusted[i].windH;
        if(name==='光伏')h=adjusted[i].solarH;
        if(!(h>0&&h<=8760))throw Error(name+' 利用小时超出可计算范围');
        return [name,year,h,factor,source];
      });
      const params=price.params.slice(margin*18,margin*18+18).map(row=>{
        const x=row.slice();
        if(['煤电','陆风','光伏'].includes(x[1]))x[7]=0;
        if(x[1]==='煤电'){
          x[8]+=changes.coal||0;x[9]+=changes.carbon||0;
          x[10]*=1+(changes.capacity||0)/100;
        }
        return x;
      });
      const plants=projectForecast({...price,paths},params);
      const companies=fin.base.map((base,k)=>{
        const start=k*9+issuer*3;
        const inputs=fin.params.slice(start,start+3).map(r=>{
          const a=r.slice();a[1]+=changes.net||0;return a;
        });
        return project05(base,inputs);
      });
      const reference=Object.fromEntries(policy.inputs.map(r=>[r[0],r[4]]));
      const reform=Object.fromEntries(policy.inputs.map(r=>[r[0],r[5]]));
      const rows=years.map((year,i)=>{
        const a=energy[i],t=trans[i],p=plants[i],v=params[i];
        if(Math.abs(t.check)>.001||Math.abs(a.coal-t.coal)>.001||Math.abs(a.fuel-t.fuel)>.001||Math.abs(a.gen-t.gen)>.001)
          throw Error(year+' 电量或煤量未对平，请调整情景');
        const burn=path[i].burn/(1-price.plants[0][3]/100);
        const common={hours:p[3],tariff:p[7],carbon:v[9],burn,coal:p[9]*1000/burn};
        const capacity=v[10]*(1+reform.vat/100)*10000/reform.power/reform.paid;
        const initial=policyValue(policy,{...reference,...common});
        const revised=policyValue(policy,{...reform,...common,capacity});
        const firms=companies.map((path,k)=>[fin.base[k][1],path[i][1],path[i][3],path[i][4],path[i][11]]);
        return {year,...path[i],heat:power.heat,use:a.use,gen:a.gen,green:t.green,thermal:a.thermal,coal:a.coal,
          hours:a.hours,fuel:a.fuel,mt:t.mt,windCap:t.windCap,solarCap:t.solarCap,
          windActual:t.windRate,solarActual:t.solarRate,price:p[7],cost:p[14],ebit:p[16],plantHours:p[3],
          carbon:v[9],fuelChange:v[8],capacity:v[10],rawCapacity:capacity,policyDelta:revised.profit-initial.profit,
          before:initial.profit,after:revised.profit,firms,profit:firms.reduce((n,r)=>n+r[1],0),div:firms.reduce((n,r)=>n+r[2],0)};
      });
      return {rows,plants,params};
    }
