/** A bare `12` after the street looks like a mistake, so it becomes `#12`. */
export const unitText = (unit: string): string => unit.replace(/^(?:\d+[a-z]?|[a-z]\d*)$/i, '#$&');

interface PostalAddress {
  readonly street: string | null;
  readonly unit: string | null;
  readonly city: string | null;
  readonly state: string | null;
  readonly zip: string | null;
}

/** The two lines on an envelope. `null` without a street or a city. */
export function postalAddress({ street, unit, city, state, zip }: PostalAddress): string | null {
  if (street === null || city === null) {
    return null;
  }
  const region = [state, zip].filter((part) => part !== null).join(' ');
  const line = (...parts: readonly (string | null)[]) => parts.filter(Boolean).join(', ');
  return `${line(street, unit && unitText(unit))}\n${line(city, region)}`;
}

/** The whole address in one line, as it is saved in a trip. Missing parts are left out. */
export function addressLine({ street, unit, city, state, zip }: PostalAddress): string {
  const region = [state, zip].filter(Boolean).join(' ');
  return [street, unit && unitText(unit), city, region].filter(Boolean).join(', ');
}
