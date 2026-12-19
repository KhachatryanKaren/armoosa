/** What a list of trips says about a passenger. */
export interface ListedPassenger {
  readonly firstName: string;
  readonly lastName: string;
  readonly memberNumber: string | null;
  readonly birthDate: string | null;
  readonly phone: string | null;
}

export interface KnownPassenger extends Omit<ListedPassenger, 'phone'> {
  readonly id: string;
  readonly phones: readonly string[];
}

export type PassengerMatch =
  | {
      readonly id: string;
      /** `false` when only the name or only the number fits, so a person should look at it. */
      readonly isSure: boolean;
    }
  | 'NEW'
  /** More than one saved passenger fits. */
  | 'SEVERAL'
  /** The number belongs to somebody with another name. */
  | 'OTHER_PERSON';

const signs = (text: string | null) => (text ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const nameOf = ({ firstName, lastName }: ListedPassenger | KnownPassenger) =>
  `${signs(firstName)} ${signs(lastName)}`;
/** Without the country code, which many lists leave out. */
const phoneOf = (phone: string) => phone.replace(/\D/g, '').slice(-10);

/**
 * Finds the passengers of a list among the saved ones. Two people must never become one, so every
 * doubt is told: a new record is easier to correct than trips in the record of somebody else.
 */
export function passengerFinder(saved: readonly KnownPassenger[]) {
  const byNumber = new Map<string, KnownPassenger[]>();
  const byName = new Map<string, KnownPassenger[]>();
  const put = (map: Map<string, KnownPassenger[]>, key: string, person: KnownPassenger) => {
    if (key !== '') {
      map.set(key, [...(map.get(key) ?? []), person]);
    }
  };
  const add = (person: KnownPassenger) => {
    put(byNumber, signs(person.memberNumber), person);
    put(byName, nameOf(person), person);
  };
  saved.forEach(add);

  const find = (listed: ListedPassenger): PassengerMatch => {
    const sameBirth = ({ birthDate }: KnownPassenger) =>
      birthDate !== null && birthDate === listed.birthDate;
    const otherBirth = ({ birthDate }: KnownPassenger) =>
      birthDate !== null && listed.birthDate !== null && birthDate !== listed.birthDate;
    const samePhone = ({ phones }: KnownPassenger) =>
      listed.phone !== null &&
      phones.some((phone) => phoneOf(phone) === phoneOf(listed.phone ?? ''));
    const sameName = (person: KnownPassenger) => nameOf(person) === nameOf(listed);

    const numbered = byNumber.get(signs(listed.memberNumber)) ?? [];
    if (numbered.length > 0) {
      const sure = numbered.filter(
        (person) => sameBirth(person) || (sameName(person) && !otherBirth(person)),
      );
      // Members of one family can share a number, so another first name is not enough.
      const likely = numbered.filter(
        (person) =>
          sameName(person) ||
          (signs(person.lastName) === signs(listed.lastName) && !otherBirth(person)),
      );
      const [found = [], isSure] = sure.length > 0 ? [sure, true] : [likely, false];
      const exact = found.length > 1 ? found.filter(sameName) : found;
      const [person] = exact;
      if (person === undefined) {
        return found.length === 0 ? 'OTHER_PERSON' : 'SEVERAL';
      }
      return exact.length === 1 ? { id: person.id, isSure } : 'SEVERAL';
    }

    const named = (byName.get(nameOf(listed)) ?? []).filter((person) => !otherBirth(person));
    const sure = named.filter((person) => sameBirth(person) || samePhone(person));
    const open = named.filter(
      ({ memberNumber }) => memberNumber === null || listed.memberNumber === null,
    );
    const found = sure.length > 0 ? sure : open;
    const [person] = found;
    if (person === undefined) {
      return 'NEW';
    }
    return found.length === 1 ? { id: person.id, isSure: sure.length > 0 } : 'SEVERAL';
  };

  return { add, find };
}
