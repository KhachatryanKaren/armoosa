import { TableError } from './table-error';
import type { Table } from './read-table';
import { openZip, type OpenZip } from './unzip';
import { readXml } from './xml';

/** Formats that every Excel file knows without describing them. */
const isBuiltInDate = (id: number) =>
  (id >= 14 && id <= 22) ||
  (id >= 27 && id <= 36) ||
  (id >= 45 && id <= 47) ||
  (id >= 50 && id <= 58);

/** A format is a date when it has a letter of a date outside of quotes and brackets. */
const isDateCode = (code: string) =>
  /[dmyhs]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\.|_.|\*./g, ''));

const DAY_MS = 86_400_000;
/** Excel counts days from the end of 1899. Files of old Macs count from 1904. */
const EPOCH = 25_569;
const EPOCH_1904 = 24_107;

/** `YYYY-MM-DD`, with `THH:mm` only when there is a time. */
function dateText(serial: number, from1904: boolean): string {
  // Excel stores a time as a part of a day, so it is never exact.
  const minutes = Math.round((serial - (from1904 ? EPOCH_1904 : EPOCH)) * 1440);
  const date = new Date((minutes / 1440) * DAY_MS);
  if (Number.isNaN(date.getTime())) {
    return String(serial);
  }
  const text = date.toISOString();
  if (serial < 1) {
    return text.slice(11, 16);
  }
  return text.slice(11, 16) === '00:00' ? text.slice(0, 10) : text.slice(0, 16);
}

/** Excel keeps 15 digits. Without this, 0.1 + 0.2 would show its rounding error. */
const numberText = (value: number) => {
  const rounded = Number(value.toPrecision(15));
  return Number.isInteger(rounded) && Math.abs(rounded) < 1e21
    ? BigInt(rounded).toString()
    : String(rounded);
};

/** `AB12` is column 27. */
function columnOf(place: string): number {
  let column = 0;
  for (const letter of /^[A-Z]+/.exec(place)?.[0] ?? '') {
    column = column * 26 + letter.charCodeAt(0) - 64;
  }
  return column - 1;
}

/** Excel has at most 16,384 columns. A wrong address must not create more. */
const MAX_COLUMNS = 16_384;

async function sharedTexts(open: OpenZip, path: string | undefined): Promise<string[]> {
  const texts: string[] = [];
  let current = '';
  let reads = false;
  // Reading help for Japanese names is not a part of the text.
  let inHelp = false;
  readXml((path && (await open(path))) ?? '', {
    open: (name) => {
      if (name === 'si') {
        current = '';
      }
      reads = name === 't' && !inHelp;
      inHelp ||= name === 'rPh';
    },
    text: (text) => {
      current += reads ? text : '';
    },
    close: (name) => {
      reads = false;
      if (name === 'rPh') {
        inHelp = false;
      } else if (name === 'si') {
        texts.push(current);
      }
    },
  });
  return texts;
}

/** For every cell style, whether it shows a date. */
async function dateStyles(open: OpenZip, path: string | undefined): Promise<boolean[]> {
  const custom = new Map<number, string>();
  const styles: boolean[] = [];
  let inCells = false;
  readXml((path && (await open(path))) ?? '', {
    open: (name, { numFmtId, formatCode = '' }) => {
      const id = Number(numFmtId);
      if (name === 'numFmt') {
        custom.set(id, formatCode);
      } else if (name === 'cellXfs') {
        inCells = true;
      } else if (name === 'xf' && inCells) {
        const code = custom.get(id);
        styles.push(code === undefined ? isBuiltInDate(id) : isDateCode(code));
      }
    },
    close: (name) => {
      inCells &&= name !== 'cellXfs';
    },
  });
  return styles;
}

interface Meaning {
  readonly texts: readonly string[];
  readonly dates: readonly boolean[];
  readonly from1904: boolean;
}

function cellText(type: string | undefined, style: string | undefined, raw: string, m: Meaning) {
  switch (type) {
    case 's':
      return m.texts[Number(raw)] ?? '';
    case 'b':
      return raw === '1' ? 'TRUE' : 'FALSE';
    case 'str':
    case 'inlineStr':
      return raw;
    case 'd':
      return raw.replace(/T00:00(:00(\.0+)?)?Z?$/, '');
    // An error such as #N/A is not a value.
    case 'e':
      return '';
    default: {
      const value = Number(raw);
      if (raw === '' || !Number.isFinite(value)) {
        return raw;
      }
      return m.dates[Number(style ?? 0)] === true ? dateText(value, m.from1904) : numberText(value);
    }
  }
}

function sheetRows(xml: string, meaning: Meaning): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let rowIndex = -1;
  let column = -1;
  let cell: Readonly<Record<string, string>> = {};
  let raw = '';
  let reads = false;
  readXml(xml, {
    open: (name, attributes) => {
      if (name === 'row') {
        // Empty rows are left out of the file.
        rowIndex = attributes.r === undefined ? rowIndex + 1 : Number(attributes.r) - 1;
        row = [];
        column = -1;
      } else if (name === 'c') {
        column = attributes.r === undefined ? column + 1 : columnOf(attributes.r);
        cell = attributes;
        raw = '';
      }
      reads = name === 'v' || name === 't';
    },
    text: (text) => {
      raw += reads ? text : '';
    },
    close: (name) => {
      reads = false;
      if (name === 'c' && column >= 0 && column < MAX_COLUMNS) {
        const text = cellText(cell.t, cell.s, raw, meaning).trim();
        if (text !== '') {
          row[column] = text;
        }
      } else if (name === 'row' && row.length > 0) {
        rows[rowIndex] = row;
      }
    },
  });
  return Array.from(rows, (cells) => Array.from(cells ?? [], (text) => text ?? ''));
}

const ROOT = 'xl/';
const pathOf = (target: string) => (target.startsWith('/') ? target.slice(1) : ROOT + target);

/** Every visible sheet with at least one value. */
export async function readXlsx(bytes: Uint8Array<ArrayBuffer>): Promise<Table[]> {
  const open = openZip(bytes);
  const workbook = await open(`${ROOT}workbook.xml`);
  if (workbook === undefined) {
    throw new TableError('unreadable_file');
  }
  const targets = new Map<string, string>();
  const paths = new Map<string, string>();
  readXml((await open(`${ROOT}_rels/workbook.xml.rels`)) ?? '', {
    open: (name, { Id, Type, Target }) => {
      if (name === 'Relationship' && Id && Type && Target) {
        targets.set(Id, pathOf(Target));
        paths.set(Type.slice(Type.lastIndexOf('/') + 1), pathOf(Target));
      }
    },
  });
  const sheets: { name: string; path: string }[] = [];
  let from1904 = false;
  readXml(workbook, {
    open: (tag, attributes) => {
      if (tag === 'workbookPr') {
        from1904 = ['1', 'true'].includes(attributes.date1904 ?? '');
      } else if (tag === 'sheet' && (attributes.state ?? 'visible') === 'visible') {
        const id = Object.entries(attributes).find(([key]) => key.endsWith(':id'))?.[1];
        const path = targets.get(id ?? '');
        if (path !== undefined) {
          sheets.push({ name: attributes.name ?? '', path });
        }
      }
    },
  });

  const meaning = {
    texts: await sharedTexts(open, paths.get('sharedStrings')),
    dates: await dateStyles(open, paths.get('styles')),
    from1904,
  };
  const tables: Table[] = [];
  for (const { name, path } of sheets) {
    tables.push({ name, rows: sheetRows((await open(path)) ?? '', meaning) });
  }
  return tables.filter(({ rows }) => rows.length > 0);
}
