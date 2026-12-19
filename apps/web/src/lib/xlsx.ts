import { zip } from './zip';

/** Order of the number formats in `styles.xml`. */
const CELL_TYPES = [
  'text',
  'plainNumber',
  'number',
  'decimal',
  'money',
  'day',
  'moment',
  'clock',
] as const;
export type XlsxType = (typeof CELL_TYPES)[number];

/**
 * Days are `YYYY-MM-DD`, moments `YYYY-MM-DDTHH:mm` on the clock of the reader, clock times
 * `HH:mm`. Amounts can be texts. Excel gets real dates and numbers, so it can sort and add them.
 */
export type XlsxValue = string | number | null;

export interface XlsxSheet {
  readonly name: string;
  readonly columns: readonly { readonly title: string; readonly type: XlsxType }[];
  readonly rows: readonly (readonly XlsxValue[])[];
  /** A bold last row. The label takes the place of the first value. */
  readonly totals?: { readonly label: string; readonly values: readonly XlsxValue[] } | null;
  /** For example `$`. */
  readonly currency: string;
}

const escape = (text: string) =>
  text
    // Characters that XML does not allow, for example from a copied text.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** `A`, `B`, … `Z`, `AA`. */
function letters(index: number): string {
  const last = String.fromCharCode(65 + (index % 26));
  return index < 26 ? last : letters(Math.floor(index / 26) - 1) + last;
}

/** Excel counts days from the end of 1899, and times are parts of a day. */
const EXCEL_EPOCH = 25_569;
const toSerial = (local: string) => Date.parse(`${local}Z`) / 86_400_000 + EXCEL_EPOCH;

function toNumber(type: XlsxType, value: string | number): number {
  switch (type) {
    case 'day':
      return toSerial(`${value}T00:00`);
    case 'moment':
      return toSerial(String(value));
    case 'clock':
      return toSerial(`1970-01-01T${value}`) - EXCEL_EPOCH;
    default:
      return Number(value);
  }
}

const textCell = (place: string, text: string, style: number) =>
  `<c r="${place}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escape(text)}</t></is></c>`;

function widthOf({ columns, rows }: XlsxSheet, index: number): number {
  const lengths = rows.slice(0, 500).map((row) => String(row[index] ?? '').length);
  const longest = Math.max(columns[index]?.title.length ?? 0, ...lengths);
  return Math.min(50, Math.max(10, longest + 3));
}

function sheetXml(sheet: XlsxSheet): string {
  const { columns, rows, totals } = sheet;
  const bold = CELL_TYPES.length;
  const rowXml = (values: readonly XlsxValue[], number: number, label?: string) => {
    const cells = values.map((value, index) => {
      const type = columns[index]?.type ?? 'text';
      const place = `${letters(index)}${number}`;
      const style = CELL_TYPES.indexOf(type) + (label === undefined ? 0 : bold);
      if (label !== undefined && index === 0) {
        return textCell(place, label, bold);
      }
      if (value === null) {
        return '';
      }
      return type === 'text'
        ? textCell(place, String(value), style)
        : `<c r="${place}" s="${style}"><v>${toNumber(type, value)}</v></c>`;
    });
    return `<row r="${number}">${cells.join('')}</row>`;
  };
  const titles = columns.map(({ title }, index) => textCell(`${letters(index)}1`, title, bold));
  const widths = columns.map(
    (_, index) =>
      `<col min="${index + 1}" max="${index + 1}" width="${widthOf(sheet, index)}" customWidth="1"/>`,
  );
  return [
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    // The titles stay visible while scrolling.
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>',
    `<cols>${widths.join('')}</cols>`,
    `<sheetData><row r="1">${titles.join('')}</row>`,
    ...rows.map((row, index) => rowXml(row, index + 2)),
    totals ? rowXml(totals.values, rows.length + 2, totals.label) : '',
    '</sheetData>',
    `<autoFilter ref="A1:${letters(columns.length - 1)}${rows.length + 1}"/>`,
    '</worksheet>',
  ].join('');
}

function stylesXml(currency: string): string {
  const money = escape(`"${currency.replaceAll('"', '')}"#,##0.00`);
  // Built-in formats follow the language of Excel. 14 is a day, 22 a day with time, 20 a time.
  const formats = [0, 1, 3, 4, 164, 14, 22, 20];
  const styles = [0, 1].flatMap((font) =>
    formats.map(
      (format) =>
        `<xf numFmtId="${format}" fontId="${font}" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>`,
    ),
  );
  return [
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    `<numFmts count="1"><numFmt numFmtId="164" formatCode="${money}"/></numFmts>`,
    '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>',
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>',
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>',
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>',
    `<cellXfs count="${styles.length}">${styles.join('')}</cellXfs>`,
    '</styleSheet>',
  ].join('');
}

const RELATIONS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const SHEET_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

/** An Excel file with one sheet. Text is never read as a formula. */
export function createXlsx(sheet: XlsxSheet): Promise<Uint8Array<ArrayBuffer>> {
  // Excel allows 31 characters and none of these signs.
  const name = escape(sheet.name.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31));
  const files = {
    '[Content_Types].xml': `<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${SHEET_TYPE}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${SHEET_TYPE}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${SHEET_TYPE}.styles+xml"/></Types>`,
    '_rels/.rels': `<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${RELATIONS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${RELATIONS}"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${RELATIONS}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${RELATIONS}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': stylesXml(sheet.currency),
    'xl/worksheets/sheet1.xml': sheetXml(sheet),
  };
  return zip(
    Object.entries(files).map(([path, xml]) => ({
      name: path,
      text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${xml}`,
    })),
  );
}
