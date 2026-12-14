import { describe, expect, it } from 'vitest';
import {
  ALL_PERMISSIONS,
  areaDefinition,
  can,
  canManage,
  effectivePermissions,
  isPermission,
  missingToGrant,
  normalizePermissions,
  PRESET_NAMES,
  PRESETS,
  type AccessHolder,
  type Area,
} from './permissions.js';

const owner: AccessHolder = { role: 'OWNER', permissions: [] };
const admin: AccessHolder = { role: 'ADMIN', permissions: PRESETS.admin };

describe('permissions', () => {
  it('adds view to edit and delete, and removes duplicates', () => {
    expect(normalizePermissions(['trips:edit', 'trips:edit', 'vehicles:delete'])).toEqual([
      'trips:view',
      'trips:edit',
      'vehicles:view',
      'vehicles:delete',
    ]);
  });

  it('does not invent a view right for an area that has none', () => {
    expect(normalizePermissions(['tripCorrections:edit'])).toEqual(['tripCorrections:edit']);
  });

  it('rejects unknown permissions', () => {
    expect(isPermission('trips:edit')).toBe(true);
    expect(isPermission('audit:edit')).toBe(false);
    expect(isPermission('constructor')).toBe(false);
  });

  it.each(PRESET_NAMES)('keeps patient data and sensitive rights out of the %s preset', (name) => {
    const onPurpose = PRESETS[name].filter((permission) => {
      const area = areaDefinition(permission.split(':')[0] as Area);
      return area.patientData === true || area.sensitive === true;
    });
    expect(onPurpose).toEqual([]);
  });

  it('gives owners everything and drivers nothing', () => {
    expect(effectivePermissions(owner)).toEqual(ALL_PERMISSIONS);
    expect(effectivePermissions({ role: 'DRIVER', permissions: ['trips:edit'] })).toEqual([]);
  });

  it('reports what a person cannot pass on', () => {
    const employee: AccessHolder = { role: 'EMPLOYEE', permissions: ['members:view'] };
    expect(can(admin, 'members:view')).toBe(false);
    expect(missingToGrant(admin, employee)).toEqual(['members:view']);
    expect(missingToGrant(owner, employee)).toEqual([]);
  });

  it('protects owners and people with more access', () => {
    const stronger: AccessHolder = { role: 'EMPLOYEE', permissions: ['audit:view'] };
    const weaker: AccessHolder = { role: 'EMPLOYEE', permissions: ['trips:view'] };

    expect(canManage(owner, owner)).toBe(false);
    expect(canManage(admin, owner)).toBe(false);
    expect(canManage(admin, stronger)).toBe(false);
    expect(canManage(admin, weaker)).toBe(true);
    expect(canManage(weaker, weaker)).toBe(false);
  });
});
