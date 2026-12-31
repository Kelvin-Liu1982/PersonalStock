import subprocess,concurrent.futures,json,pathlib
def get(c):
 f=pathlib.Path('raw/pb'+c+'.txt')
 url='https://gushitong.baidu.com/opendata?openapi=1&dspName=iphone&tn=tangram&client=app&query=%E5%B8%82%E5%87%80%E7%8E%87&code='+c+'&word=&resource_id=51171&market=ab&tag=%E5%B8%82%E5%87%80%E7%8E%87&chart_select=%E5%85%A8%E9%83%A8&industry_select=&skip_industry=1&finClientType=pc'
 if not f.exists():
  b=subprocess.check_output(['curl','--retry','1','-fsSL','--max-time','22',url])
  a=json.loads(b)['Result'][0]['DisplayData']['resultData']['tplData']['result']['chartInfo'][0]['body']
  f.write_text(json.dumps(a))
with concurrent.futures.ThreadPoolExecutor(4) as pool:
 list(pool.map(get,[c for l in open('stocks.txt') for c in l.split()[1:]]))
