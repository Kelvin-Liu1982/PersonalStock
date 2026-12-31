"""Build all reports in a scratch directory. Publish only after validation."""
import argparse,datetime,json,os,shutil,tempfile,zipfile
from pathlib import Path
from pipeline import sources,addons,flows
from pipeline.compute import compute
from pipeline.render import render,ROOT,PAGES

CACHE=Path('output/sources.zip')
SCRIPTS=['study.py','dividend-index/analyze.py','sector-dividends/model.py','sector-dividends/stocks.txt','sector-dividends/fetch.py','sector-dividends/extend.py']
RAW=['holdings/*','addons/*']+['raw/'+p for p in ['bond[0-9]*.json','sh[0-9]*.json','week[0-9]*.json','city[0-9]*.json','lpr[0-9]*.json','sf.json','bis.zip','ASSET_INVEST.json','INDUS_GROW.json','INCOME.json','RPT_ECONOMY_*.json']]+['dividend-index/raw/'+k+'.json' for k in ['000300','000922','H00300','H00922']]+['sector-dividends/raw/??????_*.json','sector-dividends/raw/pb*.txt']

def publish(files):
    done=[]
    try:
        for f in files:
            dst=ROOT/f
            backup=Path('previous')/f
            if dst.exists():
                backup.parent.mkdir(exist_ok=True,parents=True)
                shutil.copy2(dst,backup)
            os.replace(f,dst)
            done.append((dst,backup))
    except BaseException:
        for dst,backup in reversed(done):
            if backup.exists():os.replace(backup,dst)
            else:dst.unlink()
        raise

def main():
    if not __debug__:raise RuntimeError('校验需要开启 Python 断言')
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--online',action='store_true')
    parser.add_argument('--check',action='store_true')
    parser.add_argument('--until',help='只用于试算 YYYY-MM')
    parser.add_argument('--import-raw',type=Path,help='使用已有的三组原始数据目录构建快照')
    a=parser.parse_args()
    if a.until and not a.check:parser.error('--until 仅供 --check 使用')
    base=a.import_raw.resolve() if a.import_raw else ROOT
    previous=json.loads((ROOT/'月度数据.json').read_bytes())[-1]['月份']
    os.chdir(ROOT)
    with tempfile.TemporaryDirectory(dir=ROOT,prefix='.build-') as tmp:
        os.chdir(tmp)
        try:
            Path('output').mkdir()
            for k in SCRIPTS:
                Path(k).parent.mkdir(exist_ok=True)
                shutil.copy2(ROOT/k,k)
            warnings=[]
            if (ROOT/CACHE).exists() and not a.import_raw:
                with zipfile.ZipFile(ROOT/CACHE) as z:
                    z.extractall()
                    warnings=json.loads(z.comment.decode() or '[]')
            else:
                for pattern in RAW:
                    for p in base.glob(pattern):
                        dest=p.relative_to(base)
                        dest.parent.mkdir(exist_ok=True,parents=True)
                        shutil.copy2(p,dest)
            bootstrap=not addons.DATA.exists()
            if bootstrap:shutil.copytree(ROOT/'pipeline/inputs',addons.DATA)
            if not flows.ROOT.exists():
                shutil.copytree(ROOT/'pipeline/holdings',flows.ROOT)
                bootstrap=True
            if a.online:
                warnings=sources.refresh(str(sources.pd.Period(datetime.date.today(),freq='M')-1))
            end=sources.coverage(a.until)
            if end<previous and not a.check:raise ValueError(f'拒绝覆盖较新数据 {previous} → {end}')
            if a.online:
                addons.refresh(end)
                flows.refresh(end)
            payload=compute(end)
            render(payload,warnings)
            files=[Path(k) for k in PAGES]+list(Path('output').glob('*.json'))+[Path('output/rates.sqlite')]
            for folder in ['.','dividend-index','sector-dividends']:
                files.extend(p for p in Path(folder).glob('*.json') if p.name!='统计.json')
            assert len(files)==19
            for page in PAGES:
                s=Path(page).read_text()
                assert all(x not in s for x in ['PAYLOAD','DATASET','ENDCN','TIMESERIES','NMAIN','SUMMARY'])
                assert end in s and 'research-nav.js' in s
            if not a.check:
                if bootstrap or a.online or a.import_raw or not (ROOT/CACHE).exists():
                    with zipfile.ZipFile(CACHE,'w',zipfile.ZIP_DEFLATED) as z:
                        for pattern in RAW:
                            for p in Path().glob(pattern):z.write(p)
                        z.comment=json.dumps(warnings,ensure_ascii=False).encode()
                    files.append(CACHE)
                publish(files)
            print('试算通过' if a.check else '已发布',end,len(payload['月均'][0][0]),'个月',*warnings)
        finally:os.chdir(ROOT)

if __name__=='__main__':main()
