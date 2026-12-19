import { describe, expect, it } from 'vitest';
import { createXlsx } from '../xlsx';
import { zip } from '../zip';
import { readTable } from './read-table';

const read = (content: BlobPart, name = 'file') => readTable(new File([content], name));
const rowsOf = async (content: BlobPart) => (await read(content))[0]?.rows;

const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

/** The parts that Excel itself writes: shared texts, styles, hidden sheets and gaps. */
const excelFile = (sheet: string, workbookPr = '') =>
  zip([
    {
      name: 'xl/workbook.xml',
      text: `<x:workbook xmlns:r="${REL}">${workbookPr}<x:sheets><x:sheet name="Old" state="hidden" r:id="rId9"/><x:sheet name="A &amp; B" r:id="rId1"/><x:sheet name="Empty" r:id="rId2"/></x:sheets></x:workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      text: `<Relationships><Relationship Id="rId1" Type="${REL}/worksheet" Target="/xl/worksheets/a.xml"/><Relationship Id="rId2" Type="${REL}/worksheet" Target="worksheets/b.xml"/><Relationship Id="rId9" Type="${REL}/worksheet" Target="worksheets/a.xml"/><Relationship Id="rId3" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId4" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    },
    {
      name: 'xl/sharedStrings.xml',
      text: `<sst><si><t>Name</t></si><si><r><t xml:space="preserve">Mary </t></r><r><t>O&#39;Neil</t></r><rPh sb="0" eb="1"><t>help</t></rPh></si></sst>`,
    },
    {
      name: 'xl/styles.xml',
      text: `<styleSheet><numFmts><numFmt numFmtId="170" formatCode="[Red]&quot;day&quot;0.0"/><numFmt numFmtId="171" formatCode="mmm\\ d, yyyy"/></numFmts><cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="170"/><xf numFmtId="171"/><xf numFmtId="20"/></cellXfs></styleSheet>`,
    },
    { name: 'xl/worksheets/a.xml', text: `<worksheet><sheetData>${sheet}</sheetData></worksheet>` },
    { name: 'xl/worksheets/b.xml', text: '<worksheet><sheetData/></worksheet>' },
  ]);

describe('an Excel file', () => {
  it('keeps the place of every cell and leaves out hidden and empty sheets', async () => {
    const file = await excelFile(
      '<row r="2"><c r="A2" t="s"><v>0</v></c><c r="C2" t="s"><v>1</v></c></row><row r="4"><c r="B4"><f>1+1</f><v>2</v></c></row>',
    );
    expect(await read(file)).toEqual([
      { name: 'A & B', rows: [[], ['Name', '', "Mary O'Neil"], [], ['', '2']] },
    ]);
  });

  it('understands dates, numbers and other values', async () => {
    const cells = [
      '<c s="1"><v>46372</v></c>',
      '<c s="3"><v>46372.75</v></c>',
      '<c s="4"><v>0.25</v></c>',
      '<c s="2"><v>46372</v></c>',
      '<c><v>8185550100</v></c>',
      '<c><v>0.30000000000000004</v></c>',
      '<c t="b"><v>1</v></c>',
      '<c t="str"><f>A1</f><v>text</v></c>',
      '<c t="e"><v>#N/A</v></c>',
      '<c t="inlineStr"><is><t>end</t></is></c>',
    ].join('');
    expect(await rowsOf(await excelFile(`<row>${cells}</row>`))).toEqual([
      [
        '2026-12-16',
        '2026-12-16T18:00',
        '06:00',
        '46372',
        '8185550100',
        '0.3',
        'TRUE',
        'text',
        '',
        'end',
      ],
    ]);
    const old = await excelFile(
      '<row><c s="1"><v>0</v></c><c s="1"><v>44910</v></c></row>',
      '<x:workbookPr date1904="1"/>',
    );
    expect((await rowsOf(old))?.[0]?.[1]).toBe('2026-12-16');
  });

  it('reads what this app writes', async () => {
    const file = await createXlsx({
      name: 'Members',
      currency: '$',
      columns: [
        { title: 'Name', type: 'text' },
        { title: 'Born', type: 'day' },
        { title: 'ZIP', type: 'text' },
      ],
      rows: [['<Ø&"', '1950-02-03', '02139']],
    });
    expect(await rowsOf(file)).toEqual([
      ['Name', 'Born', 'ZIP'],
      ['<Ø&"', '1950-02-03', '02139'],
    ]);
  });
});

describe('a CSV file', () => {
  it('reads quotes, line ends and empty lines', async () => {
    expect(
      await rowsOf('﻿Name,Note\r\n"Stone, Mary","two\nlines ""here"""\r\n,\r\nJohn,5" tall'),
    ).toEqual([['Name', 'Note'], ['Stone, Mary', 'two\nlines "here"'], [], ['John', '5" tall']]);
  });

  it('finds the separator and old Windows letters', async () => {
    expect(await rowsOf('"a,b,c";City\nx;y')).toEqual([
      ['a,b,c', 'City'],
      ['x', 'y'],
    ]);
    expect(await rowsOf(Uint8Array.from([0x4a, 0x6f, 0x73, 0xe9, 0x09, 0x31]))).toEqual([
      ['José', '1'],
    ]);
  });
});

describe('a file that cannot be used', () => {
  it.each([
    ['old_excel_file', Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1])],
    ['unreadable_file', Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0x00])],
    ['unreadable_file', Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x00])],
    ['empty_file', ''],
    ['empty_file', ' ,\n,'],
  ])('says %s', async (code, content) => {
    await expect(read(content)).rejects.toMatchObject({ code });
  });
});
