import type { Permission } from '@armoosa/domain';
import { viewPermission, type Section } from '@/features/records/sections';

const record = (name: Section) => ({ name, permission: viewPermission(name) });

export type PageName =
  | Section
  | 'dashboard'
  | 'dispatch'
  | 'alerts'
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

interface NavigationGroup {
  readonly name: 'work' | 'fleet' | 'billing' | 'company';
  readonly items: readonly NavigationItem[];
}

/** Only pages that really exist. New phases add their pages here. */
export const NAVIGATION: readonly NavigationGroup[] = [
  {
    name: 'work',
    items: [
      { name: 'dashboard' },
      { name: 'dispatch', permission: 'dispatch:view' },
      { name: 'alerts', permission: 'dispatch:view' },
      { name: 'trips', permission: 'trips:view' },
      { name: 'trip-log', permission: 'trips:view' },
      record('runs'),
      record('scheduling'),
      record('members'),
      record('facilities'),
    ],
  },
  {
    name: 'fleet',
    items: [
      record('drivers'),
      record('vehicles'),
      { name: 'inspections', permission: 'vehicles:view' },
      record('costs'),
    ],
  },
  {
    name: 'billing',
    items: [
      { name: 'charges', permission: 'invoices:view' },
      { name: 'invoices', permission: 'invoices:view' },
      { name: 'claims', permission: 'claims:view' },
      record('payers'),
      record('authorizations'),
    ],
  },
  {
    name: 'company',
    items: [
      { name: 'reports', permission: 'reports:view' },
      { name: 'team', permission: 'team:view' },
      record('reference'),
      { name: 'settings', permission: 'settings:view' },
      { name: 'audit', permission: 'audit:view' },
    ],
  },
];
