/** Codes that the app explains. The payers have many more, and those are shown as they are. */
export const KNOWN_REASONS = [
  '1',
  '2',
  '3',
  '4',
  '5',
  '11',
  '15',
  '16',
  '18',
  '22',
  '23',
  '24',
  '26',
  '27',
  '29',
  '31',
  '45',
  '50',
  '96',
  '97',
  '109',
  '119',
  '140',
  '151',
  '197',
  '198',
  '204',
  '208',
  '242',
  '252',
  '253',
  'B7',
  'B13',
] as const;
export type KnownReason = (typeof KNOWN_REASONS)[number];

const KNOWN_STATUSES = ['4', '19', '20', '21', '22'] as const;
export type KnownStatus = (typeof KNOWN_STATUSES)[number];

const find = <Code extends string>(codes: readonly Code[], code: string | undefined) =>
  codes.find((known) => known === code);

export interface Reason {
  /** As it was written, for example `CO-45 12.50`. */
  readonly text: string;
  readonly reason?: KnownReason | undefined;
  /** What the payer did with the whole claim. */
  readonly status?: KnownStatus | undefined;
  /** The payer says that the patient owes this amount. */
  readonly isPatients: boolean;
}

/** Finds the codes in a note, which can also be written by a person. */
export function readReasons(note: string): Reason[] {
  return note.split(/;\s*/).flatMap((part) => {
    const text = part.trim();
    if (text === '') {
      return [];
    }
    const [, group, code] =
      /^(CO|PR|OA|PI|CR|CLP)-([A-Z]?\d{1,3})(?: -?\d+\.\d\d)?$/.exec(text) ?? [];
    return [
      {
        text,
        reason: group === 'CLP' ? undefined : find(KNOWN_REASONS, code),
        status: group === 'CLP' ? find(KNOWN_STATUSES, code) : undefined,
        isPatients: group === 'PR',
      },
    ];
  });
}
