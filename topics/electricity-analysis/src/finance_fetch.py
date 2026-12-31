"""Download public consolidated reports for the 05 snapshot. Cache outside the project."""
import json
from pathlib import Path
import subprocess
import sys
import time

COMPANIES = [
    ('600900','长江电力','水电'),('601985','中国核电','核电'),('600795','国电电力','综合'),('600863','华能蒙电','火电'),
]
REPORTS=['GINCOME','GBALANCE','GCASHFLOW','MAINFINADATA']

MARKET_URLS={
    'div': 'https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_SHAREBONUS_DET&columns=ALL&filter=%28SECURITY_CODE%3D%22{code}%22%29&pageSize=100',
    'val': 'https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_VALUEANALYSIS_DET&columns=ALL&filter=%28SECURITY_CODE%3D%22{code}%22%29&pageSize=5000&sortColumns=TRADE_DATE&sortTypes=-1',
    'capital': 'https://datacenter.eastmoney.com/securities/api/data/v1/get?reportName=RPT_F10_EH_EQUITY&columns=ALL&filter=%28SECUCODE%3D%22{code}.SH%22%29&pageSize=100&source=HSF10&client=PC',
    'qq': 'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=sh{code},month,2014-01-01,2026-12-31,320,',
}

def url(code,report):
    sec=code+('.SZ' if code.startswith('0') else '.SH')
    return ('https://datacenter.eastmoney.com/securities/api/data/v1/get?reportName=RPT_F10_FINANCE_'
            +report+'&columns=ALL&filter=%28SECUCODE%3D%22'+sec+'%22%29&pageSize=80&source=HSF10&client=PC')

if __name__=='__main__':
    root=Path(sys.argv[1])
    root.mkdir(parents=True,exist_ok=True)
    for code,name,_ in COMPANIES:
        for key,template in MARKET_URLS.items():
            path=root/(code+key)
            if not path.exists():
                raw=subprocess.check_output(['curl','-fsSL','--max-time','50','--retry','2',template.format(code=code)])
                payload=json.loads(raw)
                if not (payload.get('result') or payload.get('data',{}).get('sh'+code)):
                    raise ValueError(name+' '+key)
                path.write_bytes(raw)
                time.sleep(.25)
        for report in REPORTS:
            path=root/(code+report+'.json')
            if path.exists():
                continue
            try:
                raw=subprocess.check_output(['curl','-fsSL','--max-time','45','--retry','2',url(code,report)])
                data=json.loads(raw)
                if not data.get('result'):
                    print(name,report,str(data)[:160],flush=True)
                    continue
                rows=data['result']['data']
                assert all(r['SECURITY_CODE']==code for r in rows)
                path.write_bytes(raw)
                print(name,report,len(rows),rows[0]['REPORT_DATE'],flush=True)
            except Exception as e:
                print(name,report,str(e)[:120],flush=True)
            time.sleep(.25)
