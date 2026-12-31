"""Import the public Singapore chart from a saved Ship & Bunker page."""
import os
import tempfile

import openpyxl
import json
import re
import sys
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from statistics import mean

SOURCE = 'https://shipandbunker.com/prices/apac/sea/sg-sin-singapore'
FILE = '中远海控_宏观与政策环境数据.xlsx'
SHEET = '新加坡VLSFO(周均)'


def weekly_prices(book):
    prices = {}
    for r in book[SHEET].iter_rows(min_row=2, max_col=4, values_only=True):
        if not any(v is not None for v in r):
            continue
        day = date.fromisoformat(str(r[0])[:10])
        last = date.fromisoformat(str(r[3])[:10])
        if (day.weekday()!=4 or day in prices or not 0<float(r[1])<5000
                or r[2] not in range(1,6) or not 0 <= (day-last).days <= 4):
            raise ValueError(f'{SHEET} {day} 重复或报价记录有误')
        prices[day] = float(r[1])
    return prices


def update(page, dest):
    block = re.split(r'const\s+PORT_CHART\s*=\s*', page, maxsplit=1)[1]
    prices = json.JSONDecoder().raw_decode(block)[0]['VLSFO']
    weeks = defaultdict(dict)
    for ms, value in prices:
        day = datetime.fromtimestamp(ms/1000, timezone.utc).date()
        friday = day + timedelta(days=4-day.weekday())
        if day.weekday() >= 5 or friday >= date.today() or value is None:
            continue
        if not 0 < value < 5000:
            raise ValueError((day, value))
        weeks[friday][day] = value
    if len(weeks) < 50:
        raise ValueError('请核实图表及油种')
    if dest.with_name('~$'+dest.name).exists():
        raise RuntimeError('请先关闭宏观与政策环境工作簿')
    before = dest.stat().st_mtime_ns
    book = openpyxl.load_workbook(dest)
    prices = weekly_prices(book)
    ws = book[SHEET]
    added = 0
    for friday, values in sorted(weeks.items()):
        if friday in prices or (friday == min(weeks) and min(values).weekday() != 0):
            continue
        pos = next((i for i, (value,) in enumerate(ws.iter_rows(
            min_row=2, max_col=1, values_only=True), 2)
            if value is not None and date.fromisoformat(str(value)[:10]) > friday), ws.max_row+1)
        if pos <= ws.max_row:
            ws.insert_rows(pos)
        for col, value in enumerate((friday, round(mean(values.values()),3), len(values), max(values)),1):
            cell = ws.cell(pos,col,value)
            cell.number_format = ('yyyy-mm-dd','#,##0.000','0','yyyy-mm-dd')[col-1]
        added += 1
    if added:
        with tempfile.NamedTemporaryFile(suffix='.xlsx', dir=dest.parent, delete=False) as f:
            tmp = Path(f.name)
        try:
            book.save(tmp)
            check = openpyxl.load_workbook(tmp, read_only=True, data_only=True)
            try:
                saved = weekly_prices(check)
                if (check.sheetnames != book.sheetnames or len(saved) != len(prices)+added
                        or any(saved.get(d)!=v for d,v in prices.items())):
                    raise ValueError('周价写入校验失败')
            finally:
                check.close()
            if dest.stat().st_mtime_ns != before or dest.with_name('~$'+dest.name).exists():
                raise RuntimeError('工作簿已被修改，请重试')
            tmp.chmod(dest.stat().st_mode & 0o777)
            os.replace(tmp,dest)
        finally:
            tmp.unlink(missing_ok=True)
    return added


if __name__ == '__main__':
    update(Path(sys.argv[1]).read_text(encoding='utf8'), Path(__file__).resolve().parents[1]/'source-data'/FILE)
