/** The time zones of the United States, from east to west. The whole list has more than 400. */
const UNITED_STATES = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Phoenix',
  'America/Los_Angeles',
  'America/Anchorage',
  'Pacific/Honolulu',
];

/** First the saved one and those of the United States, then all others. */
export function timezones(saved: string): { near: string[]; others: string[] } {
  const near = [...new Set([...UNITED_STATES, saved])];
  return {
    near,
    others: Intl.supportedValuesOf('timeZone').filter((zone) => !near.includes(zone)),
  };
}
