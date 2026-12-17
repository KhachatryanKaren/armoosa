import type { Permission } from '@armoosa/domain';
import { viewPermission, type Section } from '@/features/records/sections';

const record = (name: Section) => ({ name, permission: viewPermission(name) });

export type PageName =
  | Section
  | 'dashboard'
  | 'dispatch'
  | 'alerts'
  | 'messages'
  | 'trips'
  | 'trip-log'
  | 'charges'
  | 'invoices'
  | 'claims'
  | 'reports'
  | 'inspections'
  | 'team'
  | 'settings'
  | 'audit';

interface NavigationItem {
  readonly name: PageName;
  /** Missing when everybody in the office may open the page. */
  readonly permission?: Permission;
}

export const GROUP_NAMES = [
  'operations',
  'scheduling',
  'people',
  'fleet',
  'billing',
  'reference',
  'reports',
  'administration',
] as const;
export type GroupName = (typeof GROUP_NAMES)[number];

interface NavigationGroup {
  readonly name: GroupName;
  readonly items: readonly NavigationItem[];
}

/** Only pages that really exist. New phases add their pages here. */
export const NAVIGATION: readonly NavigationGroup[] = [
  {
    name: 'operations',
    items: [
      { name: 'dashboard' },
      { name: 'dispatch', permission: 'dispatch:view' },
      { name: 'alerts', permission: 'dispatch:view' },
      { name: 'messages', permission: 'dispatch:view' },
      { name: 'trips', permission: 'trips:view' },
      { name: 'trip-log', permission: 'trips:view' },
      record('runs'),
    ],
  },
  { name: 'scheduling', items: [record('scheduling')] },
  { name: 'people', items: [record('members'), record('drivers')] },
  {
    name: 'fleet',
    items: [
      record('vehicles'),
      { name: 'inspections', permission: 'vehicles:view' },
      record('costs'),
    ],
  },
  {
    name: 'billing',
    items: [
      record('payers'),
      { name: 'charges', permission: 'invoices:view' },
      { name: 'invoices', permission: 'invoices:view' },
      { name: 'claims', permission: 'claims:view' },
      record('authorizations'),
    ],
  },
  { name: 'reference', items: [record('facilities'), record('reference')] },
  { name: 'reports', items: [{ name: 'reports', permission: 'reports:view' }] },
  {
    name: 'administration',
    items: [
      { name: 'team', permission: 'team:view' },
      { name: 'audit', permission: 'audit:view' },
      { name: 'settings', permission: 'settings:view' },
    ],
  },
];
