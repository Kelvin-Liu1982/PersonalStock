"""Extract the fuel rows from the two Ember China CSVs. No synthetic zeros."""
import csv,json,sys
from pathlib import Path
from collections import defaultdict

CODES='BJ TJ HE SX NM LN JL HL SH JS ZJ AH FJ JX SD HA HB HN GD GX HI CQ SC GZ YN XZ SN GS QH NX XJ'.split()
NAMES='北京 天津 河北 山西 内蒙古 辽宁 吉林 黑龙江 上海 江苏 浙江 安徽 福建 江西 山东 河南 湖北 湖南 广东 广西 海南 重庆 四川 贵州 云南 西藏 陕西 甘肃 青海 宁夏 新疆'.split()
FIELDS=['Fossil','Bioenergy','Coal','Gas','Other fossil']
def extract(annual,monthly):
    rows=defaultdict(dict)
    for file,period in [(annual,'Year'),(monthly,'Date')]:
        with open(file,encoding='utf-8-sig') as f:
            for r in csv.DictReader(f):
                t=r[period][:7];code=r['Province code'];key=r['Electricity source']
                if t<'2016' or code=='CN' or key not in FIELDS:continue
                p=NAMES[CODES.index(code)]
                if key in rows[t,p]:raise ValueError((t,p,key))
                rows[t,p][key]=round(10*float(r['Generation (TWh)']),4)
    return [[t,p,*[rows[t,p][k] for k in FIELDS]] for t in sorted({t for t,p in rows}) for p in NAMES]

if __name__=='__main__':
    content=extract(*sys.argv[1:3])
    filename=Path(__file__).resolve().parents[1]/'data/06_fuel.json'
    filename.write_text('[\n'+',\n'.join(json.dumps(row,ensure_ascii=False) for row in content)+'\n]\n')
    print(len(content),filename)
