import { inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { createXlsx, type XlsxSheet } from './xlsx';

/** Reads the files of a ZIP through its directory, like Excel does. */
function unzip(bytes: Uint8Array): Record<string, string> {
  const data = Buffer.from(bytes);
  const end = data.length - 22;
  expect(data.readUInt32LE(end)).toBe(0x06054b50);
  const files: Record<string, string> = {};
  let place = data.readUInt32LE(end + 16);
  for (let count = data.readUInt16LE(end + 10); count > 0; count -= 1) {
    const size = data.readUInt32LE(place + 20);
    const nameLength = data.readUInt16LE(place + 28);
    const start = data.readUInt32LE(place + 42) + 30 + nameLength;
    const name = data.toString('utf8', place + 46, place + 46 + nameLength);
    files[name] = inflateRawSync(data.subarray(start, start + size)).toString('utf8');
    place += 46 + nameLength;
  }
  return files;
}

const SHEET: XlsxSheet = {
  name: 'Trips: 1/2',
  currency: '$',
  columns: [
    { title: 'Name', type: 'text' },
    { title: 'Day', type: 'day' },
    { title: 'Picked up', type: 'moment' },
    { title: 'Start', type: 'clock' },
    { title: 'Price', type: 'money' },
  ],
  rows: [
    ['=1+1 <Ø&\u0007>', '2026-12-16', '2026-12-16T18:00', '06:00', '87.74'],
    [null, null, null, null, 0],
  ],
  totals: { label: 'Total', values: [5, null, null, null, '87.74'] },
};

describe('an Excel file', () => {
  it('has real dates and numbers, and text is never a formula', async () => {
    const files = unzip(await createXlsx(SHEET));
    const sheet = files['xl/worksheets/sheet1.xml'] ?? '';
    expect(sheet).toContain('t="inlineStr"><is><t xml:space="preserve">=1+1 &lt;Ø&amp;&gt;</t>');
    expect(sheet).toContain('<c r="B2" s="5"><v>46372</v></c>');
    expect(sheet).toContain('<c r="C2" s="6"><v>46372.75</v></c>');
    expect(sheet).toContain('<c r="D2" s="7"><v>0.25</v></c>');
    expect(sheet).toContain('<c r="E2" s="4"><v>87.74</v></c>');
    expect(sheet).toContain('<row r="3"><c r="E3" s="4"><v>0</v></c></row>');
    expect(sheet).toContain('<c r="E4" s="12"><v>87.74</v></c>');
    expect(sheet).toContain('<c r="A4" s="8" t="inlineStr"><is><t xml:space="preserve">Total</t>');
    expect(sheet).not.toContain('<f>');
    expect(files['xl/workbook.xml']).toContain('name="Trips  1 2"');
  });

  it('names columns after Z', async () => {
    const columns = Array.from({ length: 28 }, (_, index) => ({
      title: String(index),
      type: 'number' as const,
    }));
    const files = unzip(await createXlsx({ name: 'x', currency: '$', columns, rows: [] }));
    expect(files['xl/worksheets/sheet1.xml']).toContain('<c r="AB1"');
    expect(files['xl/worksheets/sheet1.xml']).toContain('ref="A1:AB1"');
  });
});
