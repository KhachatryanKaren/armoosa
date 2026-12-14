import type { Permission } from '@armoosa/domain';
import { viewPermission, type Section } from '@/features/records/sections';

const record = (name: Section) => ({ name, permission: viewPermission(name) });

interface NavigationItem {
  readonly name: Section | 'dashboard' | 'team' | 'settings' | 'audit';
  /** Missing when everybody in the office may open the page. */
  readonly permission?: Permission;
}

interface NavigationGroup {
  readonly name: 'work' | 'fleet' | 'billing' | 'company';
  readonly items: readonly NavigationItem[];
}

/** Only pages that really exist. New phases add their pages here. */
export const NAVIGATION: readonly NavigationGroup[] = [
  { name: 'work', items: [{ name: 'dashboard' }, record('members'), record('facilities')] },
  { name: 'fleet', items: [record('drivers'), record('vehicles'), record('costs')] },
  { name: 'billing', items: [record('payers'), record('authorizations')] },
  {
    name: 'company',
    items: [
      { name: 'team', permission: 'team:view' },
      record('reference'),
      { name: 'settings', permission: 'settings:view' },
      { name: 'audit', permission: 'audit:view' },
    ],
  },
];
