"""按同周供需、库存与价格生成判断，持续性和历史位置用于验证。"""
from weekly_inputs import CORE, NAMES, Reading, inputs, monday, series, sample, number
from weekly_history import evaluate, context


# 供需同向时，两种样本的数量和单位不同，不能比较增减幅度来断定净缺口。
FLOW={
    (-1,1):'供应收缩、需求回升',(-1,0):'供应收缩、需求平稳',(-1,-1):'供需同步回落',
    (0,1):'供应平稳、需求回升',(0,0):'供需均平稳',(0,-1):'供应平稳、需求回落',
    (1,1):'供需同步回升',(1,0):'供应增加、需求平稳',(1,-1):'供应增加、需求回落',
}
MARKET={
    (-1,1):'去库伴随涨价',(-1,0):'去库但价格平稳',(-1,-1):'去库但价格下跌',
    (0,1):'库存平稳、价格上涨',(0,0):'库存和价格平稳',(0,-1):'库存平稳、价格下跌',
    (1,1):'累库伴随涨价',(1,0):'累库但价格平稳',(1,-1):'累库伴随降价',
}
def assess(kind, readings, week, metrics=None):
    """供需定初步方向，库存验证，价格只作交叉核对。"""
    if metrics is None:
        metrics=evaluate(kind,readings,week,{})
    signs={k:v.direction for k,v in metrics.items()}
    missing=[name for k,name in zip(CORE,NAMES[kind]) if signs.get(k) is None]
    if missing:
        items='、'.join(missing)
        return ('同周信号不全，暂缓判断',f'{items}缺少本周值或可比周变化。',f'补齐{items}的同周数据，再核对供需、库存与价格。')
    s,d,i,p=(signs[k] for k in CORE)
    flow=(d>s)-(d<s)
    stock=NAMES[kind][2]
    price=NAMES[kind][3]
    demand=NAMES[kind][1]
    if flow:
        bias='趋紧' if flow>0 else '趋松'
        if i==flow and p==-flow:
            verdict=f'库存和价格都与供需{bias}的信号相反，先核对到货和采购节奏。'
        elif i==flow:
            verdict=f'{stock}变化与供需{bias}的信号相反，需核对到货节奏。'
        elif p==-flow:
            verdict=f'{price}走势与供需{bias}的信号相反，暂不确认趋势。'
        elif not i:
            verdict=f'供需有{bias}迹象，{stock}尚未响应。'
        elif not p:
            verdict=f'{stock}支持供需{bias}的判断，价格尚未跟随。'
        else:
            verdict=f'库存与价格均支持供需{bias}的判断。'
    elif i and p==-i:
        verdict='库存与价格指向偏紧，需确认需求能否持续。' if p>0 else '库存与价格指向偏松，需确认需求能否吸收库存。'
    elif i and p==i:
        verdict='库存与价格同升，需区分主动补库与到货增加。' if i>0 else '降价与去库并存，需区分消耗增加与到货减少。'
    else:
        verdict='供需样本不足以判断松紧变化。' if s or i or p else '四项指标均未显示方向变化。'

    if kind=='thermal':
        days,port=signs.get('days'),signs.get('port')
        if days is None:
            extra='电厂可用天数待核实。'
        elif days<0:
            extra=('电厂虽累库，但可用天数缩短。' if i>0 else '电厂可用天数缩短，补库压力增加。')
        elif days>0:
            extra=('电厂虽去库，但可用天数增加。' if i<0 else '电厂可用天数增加，补库压力减轻。')
        else:
            extra='电厂可用天数平稳。'
        if days is not None and port is not None and days*port<0:
            extra+='港口库存与电厂可用天数走势相反。'
        trigger='电厂可用天数' if days is not None else stock
    else:
        profit=readings.get('profit')
        if signs.get('profit') is None:
            extra='吨焦利润缺少可比数据。'
        else:
            v,prev=profit.value,profit.value-profit.delta
            if signs['profit']==0:
                extra='吨焦利润变化较小'
            elif prev<0<v:
                extra='焦企扭亏'
            elif prev>0>v:
                extra='焦企转亏'
            elif v==0:
                extra='焦企处于盈亏平衡点'
            else:
                extra='焦企仍有盈利' if v>0 else '焦企仍在亏损'
            extra+={-1:'，钢厂盈利率下降。',0:'，钢厂盈利率平稳。',1:'，钢厂盈利率上升。',None:'。'}[signs.get('mills')]
        trigger=stock

    # 先解释供需与库存、价格的分歧，再观察已经一致的信号能否延续。
    if flow and i==flow:
        watch=f'若{stock}转为{"下降" if flow>0 else "上升"}，供需{bias}的判断将得到库存验证。'
        if kind=='thermal' and days==-i and d==i:
            verdict='存煤增加仍赶不上耗煤增长，补库压力上升。' if i>0 else '存煤减少，但耗煤降得更快，补库压力减轻。'
            extra={-1:'三港库存下降，港口可用货源可能减少。',1:'三港库存增加，需核对港口发运情况。',
                   0:'三港库存平稳。',None:'港口库存变化待核实。'}[port]
            if p==-flow:
                extra+=f'{price}尚未支持这一判断。'
            watch=('若可用天数回升、港口库存不再下降，补库压力将缓解。' if i>0 else
                   '若可用天数转降且电厂继续去库，重新评估补库压力。')
    elif flow and p!=flow:
        watch=f'若{price}{"回升" if flow>0 else "回落"}且{stock}{"下降" if flow>0 else "上升"}，供需{bias}的依据将增强。'
    elif flow and not i:
        watch=f'若{stock}转为{"下降" if flow>0 else "上升"}，可进一步验证供需{bias}。'
    elif i and p==i:
        watch=(f'核对到货量。若{demand}未能跟上且{stock}继续增加，涨价的需求支撑有限。'
               if i>0 else f'若{demand}上升且{stock}继续下降，观察{price}能否止跌。')
    elif i<0 and p>0:
        watch=f'若{trigger}回升、{price}回落，短期偏紧的信号将减弱。'
    elif i>0 and p<0:
        watch=f'若{demand}{"继续上升" if d>0 else "回升"}、{stock}下降，关注补库需求是否增强。'
    elif i:
        watch=f'若{stock}继续{"增加" if i>0 else "下降"}，观察{price}是否{"转跌" if i>0 else "转涨"}。'
    elif p:
        watch=f'若{price}继续{"上涨" if p>0 else "下跌"}，查看{stock}是否转为{"下降" if p>0 else "增加"}。'
    else:
        watch=f'观察{demand}与{stock}是否反向变化，再核对{price}是否跟随。'
    if kind=='coking' and signs.get('profit'):
        if profit.value<0 and d>0:
            watch='若铁水产量继续上升，观察焦企能否减亏，确认需求能否传导至主焦煤采购。'
        elif profit.value>0 and d<0 and i>0:
            watch='若铁水产量回升、焦企库存转降，再确认焦化盈利能否带动补库。'
    trend,position=context(kind,metrics)
    headline=FLOW[s,d]+'，'+MARKET[i,p]
    if not any((s,d,i,p)):
        headline='供需与库存平稳，价格未明显变化'
        verdict='四项核心指标均未达到变化阈值。'
        watch=f'若{demand}与{stock}持续反向变化，再核对{price}是否跟随。'
    elif not trend:
        verdict+='暂无连续三周的趋势确认。'
    if trend:
        verdict+='、'.join(trend)+'。'
    if position:
        verdict+='、'.join(position)+'。'
    # 历史尾部只改变需要跟踪的风险，不凭水平高低推断涨跌。
    inv=metrics['inventory']
    quote=metrics['price']
    if inv.rank is not None and i<0 and inv.rank<=20:
        watch=f'{stock}已在历史低位，若继续去库，重点核对到货和{price}是否同步走强。'
    elif inv.rank is not None and i>0 and inv.rank>=80:
        watch=f'{stock}已在历史高位，若{demand}未能消化新增库存，关注{price}回落风险。'
    elif quote.rank is not None and p>0 and quote.rank>=80:
        watch=f'{price}处于高位，若{stock}增加或{demand}回落，关注涨价能否持续。'
    elif quote.rank is not None and p<0 and quote.rank<=20:
        watch=f'{price}处于低位，若{stock}下降且{demand}回升，观察价格能否止跌。'
    elif trend and metrics['price'].trend==p and p and i!=-p:
        watch=f'{price}已连续三周{"上涨" if p>0 else "下跌"}，观察{stock}能否转为{"下降" if p>0 else "增加"}，验证价格走势。'
    return headline,verdict+extra,watch
