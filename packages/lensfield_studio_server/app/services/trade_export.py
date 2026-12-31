"""Build an Excel workbook from account-scoped trade records."""

from datetime import datetime
from decimal import Decimal
from io import BytesIO
from xml.sax.saxutils import escape
from zipfile import ZIP_DEFLATED, ZipFile

HEADERS = (
    '记录ID', '合约代码', '手数', '方向', '开仓时间', '开仓价格',
    '平仓时间', '平仓价格', '手续费', '操作盈亏', '标签', '开仓缘由',
    '平仓缘由', '操作反思', '开平仓截图',
)


def safe_text(value: str) -> str:
    # XML 1.0 does not permit control characters or unpaired surrogates.
    return escape(''.join(char for char in value if char in '\t\n\r' or
                          0x20 <= ord(char) <= 0xD7FF or 0xE000 <= ord(char) <= 0xFFFD or
                          0x10000 <= ord(char) <= 0x10FFFF))


def cell(ref: str, value, style: int = 0) -> str:
    if value is None:
        return ''
    if isinstance(value, datetime) and value.year >= 1900:
        # Excel uses the 1900 date system, including its fictitious leap day.
        delta = value - datetime(1899, 12, 31)
        serial = delta.days + (1 if value >= datetime(1900, 3, 1) else 0) + delta.seconds / 86400
        return f'<c r="{ref}" s="2"><v>{serial}</v></c>'
    if isinstance(value, (int, float, Decimal)):
        # Excel preserves only 15 significant digits in numeric cells.
        if len(str(value).replace('-', '').replace('.', '').lstrip('0')) <= 15:
            return f'<c r="{ref}" s="{style}"><v>{value}</v></c>'
    text = safe_text(str(value))
    return f'<c r="{ref}" s="{style}" t="inlineStr"><is><t xml:space="preserve">{text}</t></is></c>'


def build_trade_workbook(records: list[dict]) -> bytes:
    rows = ['<row r="1">' + ''.join(cell(f'{chr(65 + index)}1', header, 1)
                                     for index, header in enumerate(HEADERS)) + '</row>']
    for number, item in enumerate(records, 2):
        values = (
            item['id'], item['contract'], item['lots'],
            '多' if item['direction'] == 'long' else '空', item['open_time'], item['open_price'],
            item['close_time'], item['close_price'], item['fee'], item['profit'],
            '、'.join(item['tags'] or []), item['open_reason'], item['close_reason'],
            item['reflection'], '\n'.join(file['id'] for file in (item['screenshots'] or [])),
        )
        rows.append(f'<row r="{number}">' + ''.join(
            cell(f'{chr(65 + index)}{number}', value,
                 3 if index in (5, 7, 8, 9) else 4 if index >= 10 else 0)
            for index, value in enumerate(values)) + '</row>')
    widths = (12, 20, 10, 10, 21, 15, 21, 15, 14, 15, 25, 35, 35, 35, 38)
    columns = ''.join(f'<col min="{i}" max="{i}" width="{width}" customWidth="1"/>'
                      for i, width in enumerate(widths, 1))
    sheet = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
             '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
             '<sheetViews><sheetView workbookViewId="0"><pane xSplit="2" ySplit="1" topLeftCell="C2" '
             'activePane="bottomRight" state="frozen"/></sheetView></sheetViews>'
             f'<cols>{columns}</cols><sheetData>{"".join(rows)}</sheetData>'
             f'<autoFilter ref="A1:O{max(1, len(records) + 1)}"/></worksheet>')
    styles = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy-mm-dd hh:mm:ss"/><numFmt numFmtId="165" formatCode="0.00"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="微软雅黑"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="微软雅黑"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0F766E"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'''
    files = {
        '[Content_Types].xml': '''<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>''',
        '_rels/.rels': '''<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>''',
        'xl/workbook.xml': '''<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="交易记录" sheetId="1" r:id="rId1"/></sheets></workbook>''',
        'xl/_rels/workbook.xml.rels': '''<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>''',
        'xl/styles.xml': styles,
        'xl/worksheets/sheet1.xml': sheet,
    }
    output = BytesIO()
    with ZipFile(output, 'w', ZIP_DEFLATED) as archive:
        for name, content in files.items():
            archive.writestr(name, content.encode('utf-8'))
    return output.getvalue()
