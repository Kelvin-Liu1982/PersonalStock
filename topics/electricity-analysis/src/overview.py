"""Build the shared 00 snapshot from validated dashboard inputs, never from prior 00 values."""
from transition import read

def overview(data):
    one,model,three,five,six=map(read,['01','01A','03','05','06'])
    _,months,cum=data['balance']
    m,c=months[-1],cum[-1]
    use=one['全社会用电量（月度）'][3:]
    date=use[-1][0]
    power=next(x for x in three['发电结构累计'][3:] if x[0]==date)
    old=next(x for x in three['发电结构累计'][3:] if x[0]==str(int(date[:4])-1)+date[4:])
    share=100*power[9]/power[1]
    change=share-100*old[9]/old[1]
    if abs(power[9]-c['wind']-c['solar'])>.01 or not c['label'].endswith(str(int(date[-2:]))+'月'):
        raise ValueError('00 风光累计与 01A 不一致')
    hour=next(x for x in reversed(one['分电源发电设备利用小时(季度)'][3:]) if x[2]!=None and x[10]!=None)
    pricing=data['dims'][3]['pricing']
    price=next(x for x in reversed(pricing['months']) if x[5]!=None)
    before,coal=[x for x in pricing['months'] if x[2]!=None][-2:]
    delta=coal[2]-before[2]
    cards=[]
    def card(l,v,u,d,trend,period,source,kind,dest):
        cards.append(dict(l=l,v=v,u=u,d=d,dir='up' if trend and trend>0 else 'down' if trend else 'flat',
                          period=period,source=source,kind=kind,dest=dest))
    card('全社会用电量·同比',str(use[-1][2]),'%',f"累计同比 {c['useRate']:+.2%}",use[-1][2],date,'01 全社会用电量（月度）及累计','官方','demand')
    card('火电发电量·同比',f"{100*m['growth']:.2f}",'%',f"累计同比 {c['growth']:+.2%}",m['growth'],m['label'],'01A 月度电量平衡','估算','power-mix')
    card('风光发电占比·累计',f'{share:.2f}','%',f'同比 {change:+.2f} 个百分点',change,c['label'],'03 发电结构累计','估算','transition-gen')
    card('火电利用小时·累计',str(hour[2]),'h',f'同比 {hour[10]:+g}h',hour[10],hour[0],'01 分电源发电设备利用小时(季度)','官方','hours-mix')
    card('广东月度中长期电价',f'{price[5]:g}','元/MWh',f'同比 {price[11]:+.2f} 元/MWh' if price[11]!=None else '同期暂无',price[11],price[0],'04 市场价格月度','交易','power-prices')
    card('动力煤(秦皇岛5500)',f'{coal[2]:g}','元/吨',f'{delta:+g}元（较上期采样）',delta,coal[1],'04 市场价格月度','市场','coal-cost')
    data['ticker']=cards
    history=model['煤气电历史'][3:]
    annual=[r for r in history if str(r[0]).isdigit() and len(str(r[0]))==4]
    partial=[r for r in history if '年 1–' in str(r[0])]
    if len(partial)!=2 or partial[-1][0].replace(' ','')!=c['label']:
        raise ValueError('00 电煤需求模型与累计电量期间不一致')
    heat=data['forecast']['heat']
    energy=[]
    for a,b in [*zip(annual,annual[1:]),partial]:
        volume=(b[1]-a[1])*a[10]/100*7000/heat
        efficiency=b[1]*(b[10]-a[10])/100*7000/heat
        if abs(volume+efficiency-b[13]+a[13])>.01:raise ValueError('00 电煤分解不闭合')
        energy.append([str(b[0]),b[1],100*(b[1]/a[1]-1),b[10],b[13],volume,efficiency,b[13]-a[13]])
    region=[]
    for field,idx,tab in [('用电增量贡献',6,'分省用电增量贡献'),('电力自给率',3,'区域供需风险监测'),('净依赖度',8,'电力外部依赖度')]:
        rows=six[tab][3:]
        for y in sorted({r[0] for r in rows if len(str(r[0]))==4}):
            pts=[[r[1],r[idx]] for r in rows if r[0]==y and r[idx]!=None]
            if len(set(x[0] for x in pts))==31:region.append([field,y,pts])
    cutoff=next(r[3] for r in six['风险关注线'][3:] if r[0]=='自给率')
    _,year,pts=next(x for x in reversed(region) if x[0]=='电力自给率')
    count=sum(x[1]<cutoff for x in pts)
    f=data['dims'][4]['finance']
    stocks={str(r[0]):r for r in five['估值快照'][3:]}
    firms=[]
    for i,(code,name,_) in enumerate(f['companies']):
        stock=stocks[code]
        def latest(mode):
            return max((x for x in f['rows'] if x[:2]==[mode,i]),key=lambda x:x[2])
        q,t=latest('累计'),latest('TTM')
        if q[2]!=t[2]:raise ValueError('00 财报期间错位')
        def value(row,name):return row[3+f['metrics'].index(name)]
        firms.append([name,q[2],value(q,'归母同比'),value(q,'加权ROE'),value(t,'自由现金流'),value(t,'归母净利润'),stock[2],*stock[5:8],stock[10]])
    params={x[0]:x[3] for x in pricing['drivers']}
    z=pricing['result']
    rules=[]
    def signal(label,status,note,period,source,rule):
        rules.append([label,status,note,period,source,rule])
    def direction(v):return '增长' if v>0 else '下降' if v<0 else '持平'
    diff=use[-1][2]-use[-2][2]
    signal('电力需求', '增速上升' if diff>0 else '增速回落' if diff<0 else '增速持平',f'月度同比较上期 {diff:+.1f} 个百分点',date,'01 全社会用电量（月度）','本月发布同比减上期发布同比，按正、负、零判断增速方向。')
    signal('火电空间',direction(c['space']),f"火电增量 {c['space']:+,.1f} 亿千瓦时",c['label'],'01A 累计电量平衡','累计发电增量减水核风光及分项差额变化，按正、负、零判断。')
    signal('风光占比','提高' if change>0 else '降低' if change<0 else '持平',cards[2]['d'],c['label'],'03 发电结构累计','同版风光发电占比与上年同期相比。')
    signal('发电用煤',direction(energy[-1][-1]),f'折合动力煤 {energy[-1][-1]:+,.1f} 万吨',c['label'],'01A 煤气电历史',f'煤电量按发电煤耗折算至 {heat} 大卡，比较同期增量，不含供热。')
    signal('煤电模型','税前亏损' if z[12]<0 else '税前盈利' if z[12]>0 else '盈亏平衡',f'标准机组 {z[12]:+,.2f} 元/MWh',coal[1]+' 煤价','04 煤电盈利与平衡','按标准机组基准参数，以单位税前利润正负判断，非行业实际利润。')
    signal('区域供需',f'{count} 省需关注',f'自给率低于 {cutoff:g}% 的省份',year,'06 区域供需风险监测','最近完整年度按 06 自给率关注线统计。未计入调入保障，不能推断缺电。')
    from overview_monitor import monitor
    return dict(monitor=monitor(data,one,three,six),rules=rules,energy=energy,heat=heat,region=region,cutoff=cutoff,firms=firms,
                coverage=six['数据覆盖'][-1][:4],params=params)
