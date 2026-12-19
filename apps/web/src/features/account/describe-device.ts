interface DeviceDescription {
  /** Name of the browser, or `null` when it is unknown. */
  readonly program: string | null;
  readonly system: string | null;
  readonly isPhone: boolean;
}

// The order matters: most browsers also name Chrome or Safari, which they are made of.
const PROGRAMS: readonly (readonly [RegExp, string])[] = [
  [/okhttp|CFNetwork/, 'driverApp'],
  [/Edg(e|A|iOS)?\//, 'Edge'],
  [/OPR\//, 'Opera'],
  [/SamsungBrowser\//, 'Samsung Internet'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];
const SYSTEMS: readonly (readonly [RegExp, string])[] = [
  [/iPhone/, 'iPhone'],
  [/iPad/, 'iPad'],
  [/CFNetwork/, 'iPhone'],
  [/Android|okhttp/, 'Android'],
  [/Windows/, 'Windows'],
  [/CrOS/, 'ChromeOS'],
  [/Macintosh/, 'Mac'],
  [/Linux/, 'Linux'],
];
const PHONES = new Set(['iPhone', 'iPad', 'Android']);

const firstMatch = (list: readonly (readonly [RegExp, string])[], text: string) =>
  list.find(([pattern]) => pattern.test(text))?.[1] ?? null;

/** Reads the name that a browser or the driver app gives itself. Only a hint: it can be faked. */
export function describeDevice(userAgent: string | null): DeviceDescription {
  const text = userAgent ?? '';
  const system = firstMatch(SYSTEMS, text);
  return {
    program: firstMatch(PROGRAMS, text),
    system,
    isPhone: system !== null && PHONES.has(system),
  };
}
