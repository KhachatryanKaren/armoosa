import { claimFrequency, type ClaimFile } from './claim-file.js';
import { addAmounts, cleanText, parseAddress, type ClaimTrip, type ClaimType } from './claims.js';

/**
 * Text on the paper form CMS-1500 (02/12). The form is made for a typewriter: 10 characters to an
 * inch and 6 lines to an inch. Lines count from the top edge of the paper, columns from the left
 * edge of the first print position. Both count from 1.
 */
export interface FormMark {
  /** The number that is printed in the box of the form. Empty for the address of the payer. */
  readonly box: string;
  readonly line: number;
  readonly column: number;
  readonly text: string;
}

/** One sheet of paper. */
export interface ClaimForm {
  readonly claimNumber: string;
  readonly page: number;
  readonly pages: number;
  readonly marks: readonly FormMark[];
  /** Does not fit into its box. The box stays empty, because half a number is a wrong number. */
  readonly byHand: readonly { readonly box: string; readonly text: string }[];
}

const LINES_PER_FORM = 6;
const FIRST_SERVICE_LINE = 46;
/** The grey part above a service line, from 24A to 24G. */
const NOTE_WIDTH = 61;
/** The note of a service without a code of its own for the kind of note starts with two blanks. */
const NOTE_START = 2;
const BETWEEN_NOTES = '   ';
const CLAIM_NOTE_WIDTH = 71;
/** The first line of box 19 starts after its title. */
const CLAIM_NOTE_FIRST = 23;

const TYPE_COLUMNS: Readonly<Record<ClaimType, number>> = {
  CLAIM_MEDICARE: 1,
  CLAIM_MEDICAID: 8,
  // "Other" is also for an HMO and for other health insurance.
  CLAIM_HMO: 45,
  CLAIM_COMMERCIAL: 45,
  CLAIM_OTHER: 45,
  NO_CLAIMS: 45,
};

/** Columns of the diagnoses A to D. E to H and I to L are below them. */
const DIAGNOSIS_COLUMNS = [3, 16, 29, 42];
const MODIFIER_COLUMNS = [33, 36, 39, 42];
const LETTERS = 'ABCDEFGHIJKL';

const digits = (text: string) => text.replace(/\D/g, '');
/** The form has no commas, dots and other signs inside a name or an address. */
const plain = (text: string | null) =>
  cleanText((text ?? '').replace(/[.,#;"()]/g, ' ')).replace(/\s+/g, ' ');

/** `2026-01-20` as its three parts in the order of the form. */
function dateParts(date: string): [month: string, day: string, year: string] {
  const [year = '', month = '', day = ''] = date.split('-');
  return [month, day, year];
}

/** Writes one sheet. */
class Sheet {
  readonly marks: FormMark[] = [];
  readonly byHand: { box: string; text: string }[] = [];

  /** Text that may be cut, such as a name. */
  text(box: string, line: number, column: number, width: number, text: string): void {
    const cut = text.slice(0, width).replace(/[\s,]+$/, '');
    if (cut !== '') {
      this.marks.push({ box, line, column, text: cut });
    }
  }

  /** A number or code. It is never cut. */
  exact(box: string, line: number, column: number, width: number, text: string): void {
    if (text.length > width) {
      this.byHand.push({ box, text });
    } else {
      this.text(box, line, column, width, text);
    }
  }

  cross(box: string, line: number, column: number): void {
    this.text(box, line, column, 1, 'X');
  }

  date(box: string, line: number, columns: readonly [number, number, number], date: string): void {
    dateParts(date).forEach((part, index) => {
      this.text(box, line, columns[index] ?? 0, 4, part);
    });
  }

  /** The dollars end at the line inside the box, and the cents stand behind it. */
  amount(box: string, line: number, column: number, width: number, amount: string): void {
    const [dollars = '', cents = '00'] = amount.split('.');
    if (dollars.length > width) {
      this.byHand.push({ box, text: amount });
    } else {
      this.text(box, line, column, width + 2, dollars.padStart(width) + cents);
    }
  }
}

const shortPlace = ({ address }: ClaimTrip['from']) =>
  `${plain(address.street)} ${address.zip.slice(0, 5)}`;

/** Puts the notes of a trip above its services. What has no room there is the rest. */
function placeNotes(trip: ClaimTrip, sendsAddresses: boolean): { above: string[]; rest: string } {
  const above = trip.lines.map(({ note }) => cleanText(note ?? ''));
  const rest: string[] = [];
  const addresses = sendsAddresses
    ? [`FROM ${shortPlace(trip.from)}`, `TO ${shortPlace(trip.to)}`]
    : [];
  let index = 0;
  for (const text of addresses) {
    const join = (line: string) => (line === '' ? text : `${line}${BETWEEN_NOTES}${text}`);
    while (index < above.length && join(above[index] ?? '').length + NOTE_START > NOTE_WIDTH) {
      index += 1;
    }
    if (index < above.length) {
      above[index] = join(above[index] ?? '');
    } else {
      rest.push(text);
    }
  }
  return { above, rest: rest.join(' ') };
}

type PrintedLine = ClaimTrip['lines'][number] & { serviceDate: string; above: string };

/** Keeps the services of a trip on one sheet when they fit. */
function splitIntoSheets(
  trips: readonly ClaimTrip[],
  sendsAddresses: boolean,
): { lines: PrintedLine[]; rest: string[] }[] {
  const sheets: { lines: PrintedLine[]; rest: string[] }[] = [];
  for (const trip of trips) {
    const { above, rest } = placeNotes(trip, sendsAddresses);
    let sheet = sheets.at(-1);
    trip.lines.forEach((line, index) => {
      const isFull =
        sheet === undefined ||
        sheet.lines.length >= LINES_PER_FORM ||
        (index === 0 &&
          trip.lines.length <= LINES_PER_FORM &&
          sheet.lines.length + trip.lines.length > LINES_PER_FORM);
      if (sheet === undefined || isFull) {
        sheet = { lines: [], rest: [] };
        sheets.push(sheet);
      }
      if (index === 0 && rest !== '') {
        sheet.rest.push(rest);
      }
      sheet.lines.push({ ...line, serviceDate: trip.serviceDate, above: above[index] ?? '' });
    });
  }
  return sheets;
}

/** The address as the payer wants to see it in a window envelope: at most three lines. */
function payerAddress(address: string | null): string[] {
  const lines = (address ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  const parsed = parseAddress(lines.join(', '));
  if (parsed === null) {
    return lines.slice(0, 3).map(plain);
  }
  const { street, unit, city, state, zip } = parsed;
  // The third line stays empty without a second line of the street.
  return [plain(street), plain(unit), `${plain(city)} ${state} ${digits(zip)}`];
}

/**
 * Fills in the paper form for every claim. The positions are from chapter 26 of the Medicare
 * Claims Processing Manual, and the rules for each box from the 1500 instruction manual of the
 * National Uniform Claim Committee. Only the text is ours: the red form itself must be bought.
 */
export function fillClaimForms(file: ClaimFile, mailingAddress: string | null): ClaimForm[] {
  const { sender, payer } = file;
  const isMedicare = payer.claimType === 'CLAIM_MEDICARE';

  return file.claims.flatMap((claim) => {
    const { patient, diagnoses, trips } = claim;
    const sheets = splitIntoSheets(trips, payer.sendsAddresses);
    const name = [patient.lastName, patient.firstName, plain(patient.middleName).slice(0, 1)]
      .map(plain)
      .filter((part) => part !== '')
      .join(', ');
    const street = plain([patient.address.street, patient.address.unit ?? ''].join(' '));
    const pointers = LETTERS.slice(0, Math.min(diagnoses.length, 4));

    return sheets.map(({ lines, rest }, index): ClaimForm => {
      const sheet = new Sheet();
      [plain(payer.name), ...payerAddress(mailingAddress)].forEach((text, row) => {
        sheet.text('', 4 + row, 38, 41, text);
      });
      if (sheets.length > 1) {
        const count = (value: number) => String(value).padStart(2, '0');
        sheet.text('', 8, 32, 14, `Page ${count(index + 1)} of ${count(sheets.length)}`);
      }

      sheet.cross('1', 10, TYPE_COLUMNS[payer.claimType]);
      sheet.exact('1a', 10, 50, 29, cleanText(patient.id));
      sheet.text('2', 12, 1, 28, name);
      sheet.date('3', 12, [31, 34, 37], patient.birthDate);
      const isSex = (sex: string) => patient.sex === sex;
      if (isSex('MALE') || isSex('FEMALE')) {
        sheet.cross('3', 12, isSex('MALE') ? 42 : 47);
      }
      sheet.text('5', 14, 1, 28, street);
      sheet.text('5', 16, 1, 24, plain(patient.address.city));
      sheet.text('5', 16, 26, 3, patient.address.state);
      sheet.text('5', 18, 1, 12, digits(patient.address.zip));
      // Medicare wants these boxes empty when no other insurance pays first.
      if (!isMedicare) {
        sheet.text('4', 12, 50, 29, name);
        sheet.cross('6', 14, 33);
        sheet.text('7', 14, 50, 29, street);
        sheet.text('7', 16, 50, 23, plain(patient.address.city));
        sheet.text('7', 16, 74, 4, patient.address.state);
        sheet.text('7', 18, 50, 12, digits(patient.address.zip));
      }
      // The 837P file says the same by not having an accident.
      sheet.cross('10a', 22, 41);
      sheet.cross('10b', 24, 41);
      sheet.cross('10c', 26, 41);
      sheet.text('12', 32, 8, 20, 'SIGNATURE ON FILE');
      sheet.text('13', 32, 57, 20, 'SIGNATURE ON FILE');

      if (claim.referrer !== null) {
        const { firstName, lastName, npi } = claim.referrer;
        sheet.text('17', 36, 1, 2, 'DN');
        sheet.text('17', 36, 4, 24, plain(`${firstName ?? ''} ${lastName}`));
        sheet.text('17b', 36, 32, 10, npi);
      }

      if (rest.length > 0) {
        const note = `NTEADD${rest.join(BETWEEN_NOTES)}`;
        if (note.length > CLAIM_NOTE_WIDTH) {
          sheet.byHand.push({ box: '19', text: rest.join(BETWEEN_NOTES) });
        } else {
          // A short note has room in the wide line below the title.
          const cut = note.length > 48 ? CLAIM_NOTE_FIRST : 0;
          sheet.text('19', 37, 26, CLAIM_NOTE_FIRST, note.slice(0, cut));
          sheet.text('19', 38, 1, 48, note.slice(cut));
        }
      }

      // 0 stands for ICD-10.
      sheet.text('21', 39, 42, 1, '0');
      diagnoses.forEach((code, position) => {
        const column = DIAGNOSIS_COLUMNS[position % 4] ?? 0;
        sheet.exact('21', 40 + Math.floor(position / 4), column, 7, code);
      });
      if (claim.replaces !== null) {
        sheet.text('22', 40, 50, 11, claimFrequency(claim));
        sheet.exact('22', 40, 61, 18, cleanText(claim.replaces));
      }
      // The box has room for one number. Medicare wants the ZIP code of an ambulance there.
      const pickupZip = claim.ambulance?.pickupZip?.slice(0, 5);
      sheet.exact(
        '23',
        42,
        50,
        29,
        pickupZip ?? cleanText(claim.authorization ?? '').replace(/[\s-]/g, ''),
      );

      lines.forEach((line, position) => {
        const row = FIRST_SERVICE_LINE + position * 2;
        if (line.above !== '') {
          sheet.text('24', row - 1, 1 + NOTE_START, NOTE_WIDTH - NOTE_START, line.above);
        }
        const [month, day, year] = dateParts(line.serviceDate);
        const short = `${month} ${day} ${year.slice(2)}`;
        sheet.text('24A', row, 1, 17, `${short} ${short}`);
        sheet.text('24B', row, 19, 2, payer.placeOfService);
        sheet.exact('24D', row, 25, 6, line.code);
        line.modifiers.forEach((modifier, at) => {
          sheet.text('24D', row, MODIFIER_COLUMNS[at] ?? 0, 2, modifier);
        });
        sheet.text('24E', row, 45, 4, pointers);
        sheet.amount('24F', row, 50, 6, line.amount);
        const units = line.units.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
        // The box has room for three digits and a point. With the point it starts at the edge.
        sheet.exact(
          '24G',
          row,
          units.length > 3 ? 58.4 : 59,
          digits(units).length > 3 ? 0 : 4,
          units,
        );
      });

      sheet.text('25', 58, 1, 15, digits(sender.taxId));
      sheet.cross('25', 58, 19);
      sheet.exact('26', 58, 23, 14, claim.number);
      sheet.cross('27', 58, 38);
      // Each sheet is added up on its own.
      sheet.amount('28', 58, 51, 7, addAmounts(lines.map(({ amount }) => amount)));

      const { address } = sender;
      const phone = digits(sender.phone).replace(/^1(?=\d{10}$)/, '');
      sheet.text('33', 59, 66, 3, phone.slice(0, 3));
      sheet.text('33', 59, 70, 9, phone.slice(3));
      sheet.text('33', 60, 50, 29, plain(sender.name));
      sheet.text('33', 61, 50, 29, plain([address.street, address.unit ?? ''].join(' ')));
      const cityEnd = ` ${address.state} ${digits(address.zip)}`;
      const city = plain(address.city).slice(0, 29 - cityEnd.length);
      sheet.text('33', 62, 50, 29, `${city}${cityEnd}`);
      sheet.text('33a', 63, 51, 10, sender.npi);
      sheet.exact(
        '33b',
        63,
        62,
        17,
        payer.providerNumber === null
          ? `ZZ${sender.taxonomy}`
          : `G2${cleanText(payer.providerNumber).replace(/[\s-]/g, '')}`,
      );

      return {
        claimNumber: claim.number,
        page: index + 1,
        pages: sheets.length,
        marks: sheet.marks,
        byHand: sheet.byHand,
      };
    });
  });
}

/**
 * Crosses and letters in the corners and in the middle of the form. A person holds the printed
 * sheet against an empty form and sees how far the printer is off.
 */
export const ALIGNMENT_MARKS: readonly FormMark[] = [
  { box: '', line: 8, column: 1, text: 'XXX' },
  { box: '', line: 8, column: 77, text: 'XXX' },
  { box: '1', line: 10, column: 1, text: 'X' },
  { box: '1', line: 10, column: 45, text: 'X' },
  { box: '11a', line: 22, column: 75, text: 'X' },
  { box: '20', line: 38, column: 52, text: 'X' },
  { box: '24A', line: 46, column: 1, text: 'MM DD YY MM DD YY' },
  { box: '24F', line: 46, column: 50, text: '99999900' },
  { box: '24A', line: 56, column: 1, text: 'MM DD YY MM DD YY' },
  { box: '24F', line: 56, column: 50, text: '99999900' },
  { box: '25', line: 58, column: 17, text: 'X X' },
  { box: '27', line: 58, column: 38, text: 'X' },
  { box: '33a', line: 63, column: 51, text: '9999999999' },
];
