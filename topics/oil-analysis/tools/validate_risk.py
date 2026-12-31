"""Offline rolling validation. Run from the project root."""
import csv
import json
import subprocess
from pathlib import Path
import numpy as np

OUT = Path("output/risk_validation")
DIMS = ["supply", "demand", "geo", "macro", "other"]
W = np.array([.25,.20,.20,.20,.15])
BLOCK, WARM, MIN = 21, 251, 126


def write_csv(name, rows):
    with (OUT/name).open("w", encoding="utf-8-sig", newline="") as f:
        out = csv.DictWriter(f, fieldnames=list(rows[0]))
        out.writeheader()
        out.writerows(rows)


def revisions():
    # Historical snapshots are sparse. Compare common periods, never stitch missing vintages.
    out = {}
    for ref in ("901f2b9","fc97c7e"):
        differences = {}
        for file,axis,key in [("prices","dates","brent"),
                              ("world","steoMonths","steoWorldMonthly"),("opec","opecSpareMonths","opecSpare"),
                              ("stocks","oecdMonths","oecdCrude"),("china","cnProcMonths","cnProc")]:
            path = "data/dataset/"+file+".json"
            try:
                old = json.loads(subprocess.check_output(["git","show",ref+":./"+path],stderr=subprocess.DEVNULL))
            except (OSError,subprocess.CalledProcessError):
                continue
            new = json.loads(Path(path).read_text())
            def pairs(x):
                return {m:v for m,v in zip(x[axis],x[key]) if v is not None and
                        (file not in ("world","opec") or m<cut)}
            cut = json.loads(subprocess.check_output(["git","show",ref+":./data/dataset/world.json"]))["steoForecastStart"]
            a,b = pairs(old),pairs(new)
            diff = [abs(a[k]-b[k]) for k in a.keys() & b.keys()]
            differences[key] = dict(common=len(diff),changed=sum(x>1e-8 for x in diff),maxAbs=max(diff,default=None))
        out[ref] = differences
    return out


def corr(x,y):
    return float(np.corrcoef(x,y)[0,1]) if len(x)>1 and np.std(x)>0 and np.std(y)>0 else None


def fit(x,y,train,test,*,floor=True):
    # Equal treatment for every predictor set; scalers and intercept are train-only.
    x = np.asarray(x).reshape(len(x),-1)
    a = x[train]
    z = (x-a.mean(0))/np.maximum(a.std(0),1e-9)
    b = z[train]
    coef = np.linalg.solve(b.T@b+.05*len(train)*np.eye(x.shape[1]), b.T@(y[train]-y[train].mean()))
    pred=y[train].mean()+z[test]@coef
    return np.maximum(0,pred) if floor else pred


def weights():
    candidates = {"fixed":W,"equal":np.ones(5)/5}
    for j,key in enumerate(DIMS):
        for sign in [-1,1]:
            w = W*(1-sign*.05/(1-W[j]))
            w[j] = W[j]+sign*.05
            candidates[key+("+" if sign>0 else "-")]=w
    assert all(np.isclose(w.sum(),1) and min(w)>0 for w in candidates.values())
    return candidates


def conf(y,flag):
    tp,fp = int(sum(flag & y)), int(sum(flag & ~y))
    ratio=lambda n,d:float(n/d) if d else None
    return dict(positives=int(sum(y)),alerts=int(sum(flag)),tp=tp,fp=fp,
                recall=ratio(tp,sum(y)),falsePositiveRate=ratio(fp,sum(~y)),precision=ratio(tp,tp+fp))


def gain(y,base,aug,h):
    # Paired circular blocks preserve overlapping loss differentials within blocks.
    a,b=(y-base)**2,(y-aug)**2
    rng=np.random.default_rng(20261215+h)
    n=len(y)
    starts=rng.integers(0,n,size=(2000,(n+h-1)//h))
    picks=((starts[:,:,None]+np.arange(h))%n).reshape(2000,-1)[:,:n]
    vals=100*(1-b[picks].sum(1)/np.maximum(1e-12,a[picks].sum(1)))
    phase=[100*(1-b[i::h].sum()/a[i::h].sum()) for i in range(h) if a[i::h].sum()>0]
    return dict(mseGain=100*(1-b.sum()/a.sum()),interval=np.quantile(vals,[.025,.975]).tolist(),
                positiveOffsets=sum(int(v>0) for v in phase),offsets=len(phase),nonOverlapN=len(y[::h]))


def targets(prices,h):
    # Row i uses returns i+1..i+h. Include the origin in the running peak.
    path=np.lib.stride_tricks.sliding_window_view(prices,h+1)
    returns=100*(path[:,1:]/path[:,:-1]-1)
    draw=100*(1-path/np.maximum.accumulate(path,axis=1))
    return returns.std(1)*np.sqrt(252), draw.max(1), returns.max(1), returns.min(1)


def calibration(scores,y,train,h):
    # Inner chronological validation, with an h-session label embargo.
    inner=train[:len(train)-BLOCK-h]
    val=train[-BLOCK:]
    assert inner[-1]+h<val[0]
    losses={k:np.mean((fit(v,y,inner,val)-y[val])**2) for k,v in scores.items()}
    chosen=min(losses,key=losses.get)
    high=y[val]>=np.quantile(y[inner],.8)
    def cost(q):
        flag=scores[chosen][val]>=np.quantile(scores[chosen][inner],q)
        return np.mean(np.where(high & ~flag,2,flag & ~high))
    q=min([.8,.75,.85,.9],key=cost)
    return chosen,q


def backtest(rows,h,window=None):
    n=len(rows)
    col=lambda k:np.array([r[k] for r in rows],float)
    days=np.array([r["date"] for r in rows])
    price=col("price")
    y,dd,up,down=targets(price,h)
    rv=np.r_[np.full(20,np.nan),targets(price,20)[0]]
    risk,late=col("risk"),col("lag")
    dims=np.column_stack([col(k) for k in DIMS])
    grid=weights()
    scores={k:dims@w for k,w in grid.items()}
    valid=np.flatnonzero((np.arange(n-h)>=WARM)&np.isfinite((rv+risk)[:-h]))
    assert np.allclose(scores["fixed"][valid],risk[valid])
    X={"RV20":rv,"Risk":risk,
       "all":np.c_[rv,risk]}
    for j,name in enumerate(DIMS):
        X["plus_"+name]=np.c_[rv,dims[:,j]]
        X["minus_"+name]=np.c_[rv,(risk-W[j]*dims[:,j])/(1-W[j])]
    forecast={k:[] for k in list(X)+["tuned","rawRV","mean","rvBias","rvCorrection","oldLevels"]}
    ws={k:[] for k in scores}
    splits,ix,signals=[],[],[]
    first=next(i for i in valid if (valid+h<i).sum()>=MIN)
    for start in range(first,n-h,BLOCK):
        train=valid[valid+h<start]
        if window:
            train=train[-window:]
        test=valid[(valid>=start)&(valid<start+BLOCK)]
        if not len(test):
            continue
        assert train[-1]+h<test[0] and len(train)>=MIN
        ix.extend(test)
        chosen,q=calibration(scores,y,train,h)
        for k,v in X.items():
            forecast[k].extend(fit(v,y,train,test))
        for k,v in scores.items():
            ws[k].extend(fit(v,y,train,test))
        forecast["tuned"].extend(ws[chosen][-len(test):])
        forecast["rawRV"].extend(rv[test])
        residual=y-rv[:len(y)]
        forecast["rvBias"].extend(np.maximum(0,rv[test]+residual[train].mean()))
        adjustment=fit(risk,residual,train,test,floor=False)
        forecast["rvCorrection"].extend(np.maximum(0,rv[test]+adjustment))
        if np.all(np.isfinite(col("old")[valid])):
            forecast["oldLevels"].extend(fit(col("old"),y,train,test))
        forecast["mean"].extend([y[train].mean()]*len(test))
        cuts=np.quantile(scores[chosen][train],[.25,.50,q])
        threshold=np.quantile(y[train],.8)
        fixedcuts={k:np.quantile(X[k][train],.8) for k in ["RV20","Risk"]}
        for t in test:
            signals.append([threshold,*[X[k][t]>=cut for k,cut in fixedcuts.items()],
                            np.searchsorted(cuts,scores[chosen][t],side="right"),risk[t]>=75])
        splits.append(dict(trainStart=days[train[0]],trainN=len(train),labelEnd=days[train[-1]+h],
            start=days[test[0]],end=days[test[-1]],n=len(test),weight=chosen,q=q,cuts=cuts.tolist(),
            highVol=threshold,scoreP80=fixedcuts))
    ix=np.asarray(ix)
    actual=y[ix]
    pred={k:np.array(v) for k,v in forecast.items() if v}
    sig=np.array(signals)
    assert np.all(np.diff(ix)>0)
    def metrics(p):
        err=actual-p
        return dict(rmse=np.sqrt(np.mean(err**2)),mae=np.mean(abs(err)),corr=corr(p,actual),
                    skillMean=1-np.sum(err**2)/np.sum((pred["mean"]-actual)**2))
    metrics_all={k:metrics(p) for k,p in pred.items()}
    gains={b+" / "+a:gain(actual,pred[a],pred[b],h) for a,b in [
        ("RV20","all"),("RV20","Risk"),("Risk","tuned"),("rawRV","Risk"),("rawRV","all"),
        ("rawRV","rvCorrection"),("rvBias","rvCorrection")]}
    regimes={}
    for label,mask in [(k,np.char.startswith(days[ix],k)) for k in sorted(set(d[:4] for d in days[ix]))]+[
            ("highRV",sig[:,2]==1),("otherRV",sig[:,2]==0)]:
        if mask.any():
            regimes[label]=dict(n=int(mask.sum()),**{k:np.sqrt(np.mean((actual[mask]-pred[k][mask])**2))
              for k in ["RV20","rawRV","Risk","all"]})
    for split in splits:
        block=(days[ix]>=split["start"])&(days[ix]<=split["end"])
        split["gain"]=np.mean((pred["RV20"][block]-actual[block])**2-(pred["all"][block]-actual[block])**2)
    blockLoss=np.array([x["gain"]*x["n"] for x in splits])
    best=int(blockLoss.argmax())
    outside=(days[ix]<splits[best]["start"])|(days[ix]>splits[best]["end"])
    omitBest=dict(start=splits[best]["start"],end=splits[best]["end"],
        gain=100*(1-np.sum((pred["all"][outside]-actual[outside])**2)/
                  np.sum((pred["RV20"][outside]-actual[outside])**2)))
    events={"high":actual>=sig[:,0],"up5":up[ix]>=5,"down5":down[ix]<=-5,
            "draw10":dd[ix]>=10,"tail":np.maximum(up[ix],-down[ix])>=5}
    flags={"RV20":sig[:,1]>0,"Risk":sig[:,2]>0,"tuned":sig[:,3]==3,"risk75":sig[:,4]>0}
    counts={ev:{k:conf(obs,flag) for k,flag in flags.items()} for ev,obs in events.items()}
    # Rank discrimination using train-relative percentiles, independent of alert frequency.
    auc={}
    for k in ("Risk","RV20"):
        ranks=[]
        for fold in splits:
            train=valid[(days[valid]>=fold["trainStart"])&(days[valid+h]<fold["start"])]
            assert len(train)==fold["trainN"]
            test=ix[(days[ix]>=fold["start"])&(days[ix]<=fold["end"])]
            ranks.extend(np.mean(X[k][test,None]>=X[k][train],axis=1))
        z=np.asarray(ranks)
        auc[k]={}
        for ev,flag in events.items():
            delta=z[flag,None]-z[~flag]
            auc[k][ev]=float((np.sign(delta).mean()+1)/2) if delta.size else None
    grades=[]
    for k in range(4):
        mask=sig[:,3]==k
        grades.append(dict(n=int(mask.sum()),vol=actual[mask].mean() if mask.any() else None,
                            draw=dd[ix][mask].mean() if mask.any() else None))
    # Extra publication delay, with identical test dates and training sets for the paired comparison.
    lagged=[]
    for split in splits:
        tr=valid[(days[valid+h]<split["start"])&np.isfinite(late[valid])]
        te=ix[(days[ix]>=split["start"])&(days[ix]<=split["end"])&np.isfinite(late[ix])]
        if len(tr)>=MIN and len(te):
            lagged.extend(zip(te,*[fit(z,y,tr,te) for z in [risk,late,X["RV20"],np.c_[rv,late]]]))
    lag={"n":len(lagged)}
    if lagged:
        t,p,l,b,c=map(np.array,zip(*lagged))
        target=y[t]
        lag.update(normalRMSE=np.mean((target-p)**2)**.5,lateRMSE=np.mean((target-l)**2)**.5,
                   gain=gain(target,b,c,h))
    if not window:
        write_csv(f"predictions_{h}.csv",[dict(date=days[t],labelEnd=days[t+h],vol=y[t],maxDrawdown=dd[t],
          maxDay=up[t],minDay=down[t],highThreshold=sig[j,0],grade=int(sig[j,3]),rv20=rv[t],
          score=risk[t],**{k:p[j] for k,p in pred.items()}) for j,t in enumerate(ix)])
    return dict(auc=auc,n=len(ix),eligible=len(valid),start=days[ix[0]],end=days[ix[-1]],metrics=metrics_all,
        omitBest=omitBest,gains=gains,splits=splits,regimes=regimes,events=counts,grades=grades,late=lag,
        weightRMSE={k:metrics(np.array(p))["rmse"] for k,p in ws.items()},
        weights={k:v.tolist() for k,v in grid.items()},dimCorr=np.corrcoef(dims[ix].T).tolist(),
        rawCorr={k:dict(vol=corr(x[ix],actual),draw=corr(x[ix],dd[ix])) for k,x in
                 [("Risk",risk),("RV20",rv)]})


def validate(a):
    rows=a["rows"]
    results={}
    for h in (5,20,60):
        r=backtest(rows,h)
        rolling=backtest(rows,h,MIN)
        assert (r["n"],r["start"])==(rolling["n"],rolling["start"])
        r["rolling126"]=dict(gains=rolling["gains"],metrics=rolling["metrics"])
        results[h]=r
    write_csv("replay.csv",rows)
    # Final research candidate uses only fully matured labels at the data cut.
    rv=targets(np.array([r["price"] for r in rows]),20)[0]
    x=np.array([[r[k] for k in DIMS] for r in rows],float)
    values={k:x@w for k,w in weights().items()}
    train=np.array([i for i in range(WARM,len(rv)-1) if rows[i]["risk"] is not None])
    chosen,q=calibration(values,rv,train,20)
    candidate=dict(asOf=rows[-1]["date"],labelEnd=rows[train[-1]+20]["date"],name=chosen,weights=weights()[chosen].tolist(),
        quantiles=[.25,.50,q],cuts=np.quantile(values[chosen][train],[.25,.5,q]).tolist(),production=False)
    info=dict(built=a["built"],first=rows[0]["date"],last=rows[-1]["date"],observations=len(rows),
              strictN=sum(x["strict"] is not None for x in rows),prefixChecks=a["checks"],
              afterWarmup=len(rows)-WARM,eligible=sum(r["risk"] is not None for r in rows[WARM:]),
              estimates=sum(r["estimated"] for r in rows[WARM:]),inputs=sum(r["used"] for r in rows[WARM:]),
              revisions=revisions())
    result=dict(info=info,results=results,candidate=candidate)
    (OUT/"validation.json").write_text(json.dumps(result,indent=2,allow_nan=False,default=lambda x:x.item())+"\n")
    return result


if __name__=="__main__":
    OUT.mkdir(exist_ok=True,parents=True)
    a=json.loads(subprocess.check_output(["node","tools/replay_risk.js"]))
    result=validate(a)
    print(result["info"])
    for h,r in result["results"].items():
        print(h,r["n"],r["gains"]["all / RV20"])
