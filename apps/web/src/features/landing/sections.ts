/** The parts of the front page that the menus lead to. */
export const SECTIONS = ['overview', 'highlights', 'ride', 'privacy'] as const;
export type SectionName = (typeof SECTIONS)[number];
