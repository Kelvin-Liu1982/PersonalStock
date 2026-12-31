from pathlib import Path
import json,re,html,sqlite3
from .ui import ROOT, PAGES, FRAME, DRIVERS, FLOWS, asset, template

def pack(x):
    return json.dumps(x,ensure_ascii=False,allow_nan=False,separators=(',',':')).replace('</','<\\/')

def write(path,s):
    if re.search(r'\{\{[a-z_]+\}\}', s):
        raise ValueError(f'{path} 存在未替换的模板标记')
    prefix='../..' if '/' not in path else '../../..'
    s=re.sub('<!--research-nav-->.*?<!--/research-nav-->\\s*','',s,flags=re.S)
    nav=f'<!--research-nav--><script defer src="{prefix}/registry/catalog.js"></script><script defer src="{prefix}/common/research-nav.js" data-page="topics/treasury-rates/{path}"></script><!--/research-nav-->\n'
    Path(path).write_text(s.replace('</body>',nav+'</body>'))

def find(rows,**kw):
    return next(x for x in rows if all(x[k]==v for k,v in kw.items()))

def notes(data):
    A,B,C=data
    sh=lambda mode:find(A[1],指标='Shibor3M',模型=mode,期数=1)
    x=sh('基准')
    reg=B[3][0];d=B[0][-1];ctrl=B[4]
    pred=find(B[2],变量='红利利差',对象='超额',月数=12)
    lead=max((r for r in C[2] if r['口径']=='基准' and not r['滞后']),key=lambda r:abs(r['系数']))
    sig=[f"{r['行业']}第{r['滞后']}月" for r in C[2] if r['口径']=='基准' and r['滞后'] and r['校正p']<.05]
    return [
      dict(SUMMARY=f"3个月Shibor次月累计变化 {x['估计']:+.2f} BP（{x['样本量']}期），控制同期2年期国债变动后为 {sh('控制短端')['估计']:+.2f} BP。仅计算当月至次月的新增变化，估计为 {sh('纯后续')['估计']:+.2f} BP。"),
      dict(SUMMARY=f"{reg[2]} 个利率下行月里，中证红利跑赢沪深300的比例为 {reg[6]:.1f}%，自身上涨的比例为 {reg[7]:.1f}%。",
           SPREAD=f"{d['月份']} 中证红利估算股息率 {d['红利股息率']:.2f}%，沪深300为 {d['沪深300股息率']:.2f}%，红利股息率减国债收益率为 {d['红利利差']:.2f} 个百分点。",
           CONTROL=f"控制大盘后，下行10 BP对应当月红利超额 {ctrl[2]:+.2f} 个百分点，95%区间 [{ctrl[3]:.2f}, {ctrl[4]:.2f}]。",
           FORECAST=f"按红利股息利差预测随后12个月超额回报，{pred['样本']} 个窗口中高利差组平均超额 {pred['高组']:+.2f} 个百分点。样本外误差降幅 {pred['误差降幅']:+.1f}%。"),
      dict(SUMMARY=f"当月PB变化点估计绝对值最大的是{lead['行业']}，约 {lead['系数']:+.2f}%，95%区间 [{lead['下界']:.2f}, {lead['上界']:.2f}]。排名未做行业间差异检验。",
           PEAKS='单月基准中，通过5%多重校正的滞后项有 '+('、'.join(sig) or '0 项')+'。请对照累计和纯后续区间，单月峰值无法确定固定传导期。')]

def reports(payload,coverage,date,end,summaries):
    templates = [asset('macro.html'), asset('../dividend-index/template.html'),
                 asset('../sector-dividends/template.html')]
    observations = payload['月均'][0][0]
    main_months = sum(row['月份'] >= '2018-07' for row in observations)
    readings={}
    for b,(A,B,C) in payload.items():
        k='中债10年' if b=='月均' else '月末10年'
        readings[b]=f"　{end}　{A[0][-1][k]:.3f}%　环比 {B[0][-1]['国债变动BP']:+.2f} BP"
    for i,s in enumerate(templates):
        s = template(PAGES[i], s)
        s=s.replace('ENDDOT',end.replace('-','.')).replace('ENDCN',date).replace('NMONTH',str(len(observations))).replace('NMAIN',str(main_months)).replace('SFEND',coverage['社融亿元'])
        for k,v in summaries['月均'][i].items():
            s=s.replace(k,f'<span class="avgOnly">{v}</span><span class="endOnly">{summaries["月末"][i][k]}</span>')
        panel=asset('compare.html').replace('READINGS',pack(readings)).replace('COMPARISON',[
            '基准为累计，纯后续控制当期水平。GDP另按季度报告。切换仅改变10年期解释变量，其他利率指标保持月均。',
            '总回报、PE变化用%，超额用百分点。单变量回归，Newey–West带宽取4与h+1较大者，未校正多重检验。股票取月末。<button onclick="save(L,\'指数时滞\')">导出时滞</button>',
            '基准为单月，行业PB对数变化乘100，近似百分比。股票估值取月末。'][i])
        s=s.replace('{{comparison}}',panel)
        js=asset('compare.js').replace('TIMESERIES',[
            "R.filter(x=>!x.指标.includes('GDP')&&['基准','纯后续','单月'].includes(x.模型)).map(x=>[x.指标+' ('+unit(x.指标)+')',x.模型==='基准'?'累计':x.模型,x.期数,x.样本量,x.估计,x.下界,x.上界])",
            "L.map(x=>[x.指标,x.模式,x.期数,x.样本,x.估计,x.下界,x.上界])",
            "R.filter(x=>['基准','纯后续','累计'].includes(x.口径)).map(x=>[x.行业,x.口径==='基准'?'单月':x.口径,x.滞后,x.样本,x.系数,x.下界,x.上界])"][i])
        s=s.replace('{{timing}}',js)
        write(PAGES[i],s.replace('DATASET','('+pack({b:d[i] for b,d in payload.items()})+')[basis]'))

def framework(payload,date,rows,summary):
    s=template(FRAME, asset('framework.html')).replace('{{date}}', date)
    A,B,C=payload['月均']
    alt=payload['月末'][1]
    diff=sum((a['国债变动BP'] or 0)*(b['国债变动BP'] or 0)<0 for a,b in zip(B[0],alt[0]))
    reg=B[3][0];other=alt[3][0]
    risk=find(rows,月份=A[0][-1]['月份'],口径='月均',模型='不含2年期',窗口=120)
    p='部分';t='已检验';u='待建'
    status=[p]*4+[t,p,p,p]+[u,p,u,u]+[p,p,t,t]+[p]*5+[u]*3
    refs=['drivers.html#modules','drivers.html#breakdown','drivers.html#breakdown','flows.html']+['../国债传导研究.html?metric='+k+'#part-02' for k in ['中债2年','Shibor3M','M2','工业']]+['']*4+['../dividend-index/红利与国债.html#part-0'+i for i in '2134']+['../sector-dividends/行业红利与国债.html?sector='+k+'#part-02' for k in ['银行','煤炭','电力','通信']]+['../国债传导研究.html?metric=二手房环比#part-02']+['']*3
    refs[9]='drivers.html#modules'
    gaps=['缺政策冲击识别','缺新订单','缺预期通胀','五类净发行与机构持仓','多期限及短端控制','缺实际贷款利率','缺居民与企业分项','缺反向方程','缺持有回报','AAA利差，缺多评级','缺到期本金','缺存量付息率','缺盈利预期','缺分红覆盖率','全收益与市场控制','扩展样本预测','缺净息差与ROE','缺能源价格控制','缺电源与收费期拆分','缺现金流验证','缺租金与成交量','缺实际利率和金价','缺汇率回报','缺商品价格']
    idx=iter(zip(status,refs,gaps))
    def badge(m):
        st,url,gap=next(idx)
        tag=f'<span class="state s{[t,p,u].index(st)}">{st} · {gap}</span>'
        if url:tag=f'<a href="{url}">{tag} ↗</a>'
        return m[0]+tag
    s,n=re.subn('<div class="chain"><div><strong>[^<]*</strong>',badge,s)
    assert n==24
    s=s.replace('{{snapshot}}',f'''<div class="snapshot"><b>截至 {date}　·　24 条路径　已检验 {status.count(t)}　部分 {status.count(p)}　待建 {status.count(u)}</b>　已检验表示完成历史比较，未识别因果。<br>
    <a href="drivers.html">10年期月均 {risk['收益率']:.3f}%　环比 {risk['变动']:+.2f} BP　归因残差 {risk['残差']:+.2f} BP ↗</a>　月末环比 {alt[0][-1]['国债变动BP']:+.2f} BP。<br>
    2010年起 {len(B[0])-1} 次月度变化中，{diff} 次方向相反。下行当月红利跑赢率　<a href="../dividend-index/红利与国债.html?basis=avg#part-03">月均 {reg[6]:.1f}%（{reg[2]}个月）</a>　<a href="../dividend-index/红利与国债.html?basis=end#part-03">月末 {other[6]:.1f}%（{other[2]}个月）</a>。下图实证默认月均。</div>''')
    s = s.replace('{{macro_summary}}', summary[0]['SUMMARY'])
    s = s.replace('{{index_summary}}', summary[1]['SUMMARY']).replace('{{forecast}}', summary[1]['FORECAST'])
    for marker, name, h in [('{{bank}}', '银行', 11), ('{{coal}}', '煤炭', 0)]:
        a=find(C[2],行业=name,滞后=h,口径='基准')
        s=s.replace(marker,f"PB约 {a['系数']:+.2f}%（{a['样本']}期），校正p={a['校正p']:.3f}")
    curve=''
    for r,col in zip([A[0][-13],A[0][-1]],['#387c7b','#675984']):
        pts=[(x,136-31*r['中债'+str(k)+'年']) for x,k in zip([35,128,244,430],[2,5,10,30])]
        points=' '.join(f'{x},{y:.2f}' for x,y in pts)
        y=pts[2][1]+(-12 if (r['中债10年']>=A[0][-1]['中债10年'] if not curve else r['中债10年']>A[0][-13]['中债10年']) else 22)
        curve+=f'<g fill="{col}"><polyline fill="none" stroke="{col}" stroke-width="2.6" points="{points}"/>'+''.join(f'<circle cx="{x}" cy="{v}" r="4"/>' for x,v in pts)+f'<text x="230" y="{y}" text-anchor="end">{r["月份"]}　10年期月均 {r["中债10年"]:.2f}%</text></g>'
    write(FRAME, s.replace('{{curve}}',curve))

def render(payload,warnings):
    obs=payload['月均'][0][0]
    end=obs[-1]['月份'];date=end[:4]+'年'+str(int(end[5:]))+'月'
    rows,parts,cov=[json.loads(Path('output/'+k+'.json').read_bytes()) for k in ['驱动归因','因子明细','数据覆盖']]
    summaries = {basis: notes(data) for basis, data in payload.items()}
    reports(payload,cov,date,end,summaries)
    driver=template(DRIVERS, asset('driver.html')).replace('DATE',date).replace('WARNINGS',html.escape('。'.join(warnings)))
    with sqlite3.connect('output/rates.sqlite') as db:
        db.row_factory=sqlite3.Row
        from .flows import BONDS,HOLD
        flowdata=[[dict(r) for r in db.execute('select * from '+name)] for name in ['供需明细','供需时滞','供需增量','供需回测']]
        write(FLOWS,template(FLOWS, asset('flows.html')).replace('DATE',date).replace('FLOWDATA',pack(flowdata+[BONDS,HOLD])))
        ext=[[dict(r) for r in db.execute('select * from '+name)] for name in ['扩展指标','增量检验','扩展归因','扩展回测']]
    driver=driver.replace('EXTHTML',asset('extension.html')).replace('EXTJS',asset('extension.js')).replace('EXTDATA',pack(ext))
    write(DRIVERS,driver.replace('PAYLOAD',pack([rows,parts,obs,cov])))
    framework(payload,date,rows,summaries['月均'])
