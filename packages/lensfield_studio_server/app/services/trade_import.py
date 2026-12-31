"""Read trade rows from a bounded XLSX workbook without executing formulas."""

import posixpath
import re
from datetime import datetime, timedelta
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP, localcontext
from io import BytesIO
from xml.etree import ElementTree as ET
from zipfile import BadZipFile, ZipFile

MAIN = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
REL = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
PKG = '{http://schemas.openxmlformats.org/package/2006/relationships}'
FIELDS = {
    '合约代码': 'contract', '手数': 'lots', '方向': 'direction', '开仓价格': 'open_price',
    '开仓时间': 'open_time', '平仓价格': 'close_price', '平仓时间': 'close_time',
    '手续费': 'fee', '操作盈亏': 'profit', '开仓缘由': 'open_reason',
    '平仓缘由': 'close_reason', '操作反思': 'reflection',
}
MAX_FILE = 10 * 1024 * 1024
MAX_UNCOMPRESSED = 50 * 1024 * 1024
MAX_ROWS = 10000


def parse_trade_workbook(data: bytes) -> list[tuple[int, dict]]:
    if len(data) > MAX_FILE:
        raise ValueError('Excel 文件不能超过 10 MB')
    try:
        with ZipFile(BytesIO(data)) as archive:
            entries = archive.infolist()
            if len(entries) > 2000 or sum(e.file_size for e in entries) > MAX_UNCOMPRESSED:
                raise ValueError('Excel 文件解压后过大')
            def xml(path):
                raw = archive.read(path)
                if b'<!DOCTYPE' in raw.upper() or b'<!ENTITY' in raw.upper():
                    raise ValueError('Excel 包含不支持的 XML 内容')
                return ET.fromstring(raw)
            workbook = xml('xl/workbook.xml')
            sheet = workbook.find(f'{MAIN}sheets/{MAIN}sheet')
            if sheet is None:
                raise ValueError('Excel 中没有工作表')
            relation = sheet.get(f'{REL}id')
            rels = xml('xl/_rels/workbook.xml.rels')
            target = next((r.get('Target') for r in rels.findall(f'{PKG}Relationship')
                           if r.get('Id') == relation and r.get('TargetMode') != 'External'), None)
            if not target:
                raise ValueError('无法读取工作表')
            sheet_path = posixpath.normpath(target.lstrip('/') if target.startswith('/') else 'xl/' + target)
            if not sheet_path.startswith('xl/'):
                raise ValueError('工作表路径无效')
            strings = []
            if 'xl/sharedStrings.xml' in archive.namelist():
                shared = xml('xl/sharedStrings.xml')
                strings = [''.join(t.text or '' for t in si.iter(f'{MAIN}t')) for si in shared.findall(f'{MAIN}si')]
            props = workbook.find(f'{MAIN}workbookPr')
            date1904 = props is not None and props.get('date1904') in ('1', 'true')
            root = xml(sheet_path)
            rows = root.findall(f'{MAIN}sheetData/{MAIN}row')
            if len(rows) > MAX_ROWS + 1:
                raise ValueError(f'每次最多导入 {MAX_ROWS} 条记录')
            parsed = []
            for row in rows:
                values = {}
                for c in row.findall(f'{MAIN}c'):
                    ref = c.get('r', '')
                    match = re.fullmatch(r'([A-Z]{1,3})[1-9][0-9]*', ref)
                    if not match:
                        continue
                    col = match.group(1)
                    if c.find(f'{MAIN}f') is not None:
                        values[col] = ('formula', None)
                        continue
                    kind = c.get('t', 'n')
                    text = c.findtext(f'{MAIN}v')
                    if kind == 'inlineStr':
                        text = ''.join(t.text or '' for t in c.iter(f'{MAIN}t'))
                    elif kind == 's' and text is not None:
                        text = strings[int(text)]
                    elif kind in ('e', 'b'):
                        values[col] = ('invalid', text)
                        continue
                    values[col] = (kind, text)
                parsed.append((int(row.get('r', len(parsed) + 1)), values))
    except (BadZipFile, KeyError, ET.ParseError, IndexError, OverflowError) as exc:
        raise ValueError('无法解析 Excel，请使用有效的 .xlsx 文件') from exc
    if not parsed:
        raise ValueError('Excel 文件为空')
    headers = {}
    for col, (_, value) in parsed[0][1].items():
        if value and str(value).strip() in FIELDS:
            name = str(value).strip()
            if name in headers:
                raise ValueError(f'表头重复：{name}')
            headers[name] = col
    missing = [name for name in FIELDS if name not in headers]
    if missing:
        raise ValueError('缺少表头：' + '、'.join(missing))
    results = []
    for number, row in parsed[1:]:
        selected = {name: row.get(col, ('n', None)) for name, col in headers.items()}
        if all(value is None or str(value).strip() == '' for _, value in selected.values()):
            if any(kind in ('formula', 'invalid') for kind, _ in selected.values()):
                raise ValueError(f'第 {number} 行含公式或无效单元格，请改为实际数值或文字')
            continue
        record = {}
        for name, (kind, raw) in selected.items():
            try:
                if kind in ('formula', 'invalid'):
                    raise ValueError('不支持公式或错误单元格，请填写实际值')
                value = raw.strip() if isinstance(raw, str) else raw
                value = None if value == '' else value
                field = FIELDS[name]
                if field in ('open_price', 'close_price', 'fee', 'profit', 'lots') and value is not None:
                    value = Decimal(str(value))
                    if not value.is_finite():
                        raise ValueError('数字无效')
                    if field == 'lots':
                        if value != value.to_integral_value():
                            raise ValueError('手数必须是整数')
                        value = int(value)
                    else:
                        if field == 'fee' and value < 0:
                            raise ValueError('手续费不能为负数')
                        if field in ('open_price', 'close_price') and value <= 0:
                            raise ValueError('价格必须大于 0')
                        with localcontext() as context:
                            context.prec = 50
                            value = value.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
                if field in ('open_time', 'close_time') and value is not None and kind == 'n':
                    serial = Decimal(value)
                    if not serial.is_finite() or serial < 0 or serial > 2958465:
                        raise ValueError('日期无效')
                    days = float(serial)
                    if not date1904 and days < 60:
                        days += 1
                    value = (datetime(1904, 1, 1) if date1904 else datetime(1899, 12, 30)) + timedelta(seconds=round(days * 86400))
                if field == 'direction':
                    value = {'多': 'long', '做多': 'long', 'long': 'long', '空': 'short', '做空': 'short', 'short': 'short'}.get(str(value).lower(), value)
                if field in ('open_reason', 'close_reason', 'reflection'):
                    value = str(value) if value is not None else ''
                if field == 'fee' and value is None:
                    value = Decimal(0)
                record[field] = value
            except (ValueError, InvalidOperation, OverflowError) as exc:
                raise ValueError(f'第 {number} 行「{name}」：{str(exc) or "格式无效"}') from exc
        results.append((number, record))
    if not results:
        raise ValueError('没有可导入的交易记录')
    return results
