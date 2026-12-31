"""Prepare a verified release for the artifact-tool workbook editor."""
from paths import DATA
from transition import read
import json,calendar
def payload():
    d=json.loads((DATA/'00_release.json').read_text())
    t=d['period'];old=str(int(t[:4])-1)+t[4:]
    month=int(t[-2:])
    assert t.startswith('2026-') and len(d['useYTD'])==len(d['priorYTD'])==month-1
    hours=[calendar.monthrange(int(t[:4]),m)[1]*24 for m in range(1,month+1)]
    j=month+3
    i=j-1
    now,prior,cap,cp,nbs,np,carbon,close=d['urls']
    one=read('01')
    fuel=json.loads((DATA/'01A_fuel.json').read_text())
    emb=json.loads((DATA/'03_transition_sources.json').read_text())['ember']
    def gen(k):
        x=emb[k]
        return [x['Total generation'],round(sum(x[z] for z in ['Coal','Gas','Other fossil','Bioenergy']),3),*[x[z] for z in ['Hydro','Nuclear','Wind','Solar']]]
    for date,kind,v,*_ in json.loads((DATA/'03A_ember_2025.json').read_text()):
        if date=='2025-12':emb.setdefault(date,{})[kind]=round(v*10,4)
    snapshots={r[0]:r for r in fuel['months']}
    for date,x in emb.items():
        g=gen(date)
        snapshots[date]=[date,x['Coal'],x['Gas'],g[0],*g[2:]]
    fuel['months']=[snapshots[k] for k in sorted(snapshots)]
    tabs=[]
    def put(name,row):
        s=name+'（月度）'
        i=4+sum(bool(x[0]) and x[0]<t for x in one[s][3:])
        tabs.append([s,i,[t,*row]])
    put('全社会用电量',d['use']+[None,now,None,prior])
    put('分产业用电量',d['sectors']+[None,now,None,prior])
    put('工业用电量',d['industry']+[None,now,None,None])
    put('互联网与充换电',d['newLoad']+[f'=B{j}/(1+D{j}/100)',f'=C{j}/(1+E{j}/100)','同期按同比反推',now])
    put('规上发电量',d['industrialGen'][:2]+[nbs,None])
    put('分类型规上发电量',d['industrialMix']+[nbs,np])
    for m in range(1,len(d['useYTD'])+2):
        label=f'{t[:4]}-{m:02}'
        g,h=gen(label),gen(f'{old[:4]}-{m:02}')
        rate=[round((x/y-1)*100,3) for x,y in zip(g,h)]
        tabs.append(['全口径发电量（月度）',m+3,[label,g[0],rate[0],h[0],f'Ember {month} 月同版估算',fuel['url']]])
        tabs.append(['分类型全口径发电量（月度）',m+3,[label,*g[1:],*rate[1:],*h[1:],fuel['url']]])
    put('全口径发电装机',d['capacity']+[f'=B{i}-B{i-1}','发布同比，净增按相邻月末差分',cap,cp])
    put('分类型发电装机',d['capMix']+[f'={c}{i}-{c}{i-1}' for c in 'BCDEF']+[f'=E{i}+F{i}',f'=(V{i}/(O{i}+P{i})-1)*100',f"='全口径发电装机（月度）'!B{i}-SUM(B{i}:F{i})",'月末口径',cap,cp])
    hh,delta,orig=d['hours']
    put('全国发电设备平均利用小时',[hh,delta,f'=B{i}-C{i}',f'=B{i}/F{i}',sum(hours),orig,f'=B{i}-G{i}',f'=B{i}-B{i-1}',f'=C{i}-C{i-1}',f'=I{i}/L{i}',hours[-1],'累计差分仅为估算',cap,cp])
    ytd=[];a=b=0
    for i,r in enumerate(one['全社会用电量（月度）'][3:month+2]+[tabs[0][2]]):
        a+=r[1];b+=r[3]
        if i:
            j=i+3
            ytd.append([r[0],d['useYTD'][i-1],d['priorYTD'][i-1],f"=SUM('全社会用电量（月度）'!B4:B{j+1})",f"=SUM('全社会用电量（月度）'!D4:D{j+1})",f'=B{j}-D{j}',f'=C{j}-E{j}',r[5],r[7]])
    j=month+3
    tons,yuan,price,*rest=d['carbon']
    return dict(row=j,use=d["use"][1],capacity=d["capacity"][0],tabs=tabs,ytd=ytd,fuel=fuel,carbon=[t,tons,yuan,f'=C{j}/B{j}',price,*rest,f'=SUM(B4:B{j})',f'=SUM(C4:C{j})',f'=K{j}/J{j}',carbon,'月报披露精度为万吨、亿元，挂牌及大宗合计有舍入差。收盘价见 '+close])
if __name__=='__main__':print(json.dumps(payload(),ensure_ascii=False))
