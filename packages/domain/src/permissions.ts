export const ROLES = ['OWNER', 'ADMIN', 'EMPLOYEE', 'DRIVER'] as const;
export type Role = (typeof ROLES)[number];

export type PermissionAction = 'view' | 'edit' | 'delete';

interface AreaDefinition {
  readonly actions: readonly PermissionAction[];
  /** Contains patient data: never part of a preset, always granted on purpose. */
  readonly patientData?: boolean;
  /** A right with special weight: never part of a preset, always granted on purpose. */
  readonly sensitive?: boolean;
}

const FULL = ['view', 'edit', 'delete'] as const;

export const AREAS = {
  dispatch: { actions: ['view', 'edit'] },
  dispatcherAssignment: { actions: ['edit'], sensitive: true },
  trips: { actions: FULL },
  tripCorrections: { actions: ['edit'], sensitive: true },
  runs: { actions: FULL },
  schedules: { actions: FULL },
  members: { actions: FULL, patientData: true },
  drivers: { actions: FULL },
  vehicles: { actions: FULL },
  costs: { actions: FULL },
  payers: { actions: FULL },
  authorizations: { actions: FULL },
  invoices: { actions: ['view', 'edit'], patientData: true },
  claims: { actions: ['view', 'edit'], patientData: true },
  facilities: { actions: FULL },
  reference: { actions: FULL },
  reports: { actions: ['view'] },
  reportAdjustments: { actions: ['edit'], sensitive: true },
  audit: { actions: ['view'], patientData: true },
  team: { actions: ['view', 'edit'] },
  settings: { actions: ['view', 'edit'] },
} as const satisfies Record<string, AreaDefinition>;

export type Area = keyof typeof AREAS;
export type Permission = { [A in Area]: `${A}:${(typeof AREAS)[A]['actions'][number]}` }[Area];

export const AREA_NAMES = Object.keys(AREAS) as Area[];

export function areaDefinition(area: Area): AreaDefinition {
  return AREAS[area];
}

export const ALL_PERMISSIONS: readonly Permission[] = AREA_NAMES.flatMap((area) =>
  areaDefinition(area).actions.map((action) => `${area}:${action}` as Permission),
);

const KNOWN: ReadonlySet<string> = new Set(ALL_PERMISSIONS);

export function isPermission(value: string): value is Permission {
  return KNOWN.has(value);
}

/** Removes duplicates and adds `view` wherever `edit` or `delete` is given. */
export function normalizePermissions(permissions: Iterable<Permission>): Permission[] {
  const result = new Set<Permission>(permissions);
  for (const permission of [...result]) {
    const view = `${permission.slice(0, permission.indexOf(':'))}:view`;
    if (isPermission(view)) {
      result.add(view);
    }
  }
  return ALL_PERMISSIONS.filter((permission) => result.has(permission));
}

/** Everything in an area except what must be granted on purpose. */
function ordinary(actions: readonly PermissionAction[], areas: readonly Area[]): Permission[] {
  return areas.flatMap((area) =>
    actions
      .filter((action) => areaDefinition(area).actions.includes(action))
      .map((action) => `${area}:${action}` as Permission),
  );
}

const ORDINARY_AREAS = AREA_NAMES.filter((area) => {
  const { patientData, sensitive } = areaDefinition(area);
  return patientData !== true && sensitive !== true;
});

export const PRESETS = {
  admin: ordinary(FULL, ORDINARY_AREAS),
  dispatcher: normalizePermissions([
    ...ordinary(['edit'], ['dispatch', 'trips', 'runs']),
    ...ordinary(
      ['view'],
      ['drivers', 'vehicles', 'payers', 'authorizations', 'facilities', 'reference'],
    ),
  ]),
  scheduler: normalizePermissions([
    ...ordinary(['edit'], ['trips', 'runs', 'schedules']),
    ...ordinary(['view'], ['payers', 'authorizations', 'facilities', 'reference']),
  ]),
  billing: normalizePermissions([
    ...ordinary(['edit'], ['payers', 'authorizations']),
    ...ordinary(['view'], ['trips', 'runs', 'reports']),
  ]),
  fleetManager: normalizePermissions([
    ...ordinary(['edit'], ['drivers', 'vehicles', 'costs']),
    ...ordinary(['view'], ['reports']),
  ]),
} as const satisfies Record<string, readonly Permission[]>;

export type PresetName = keyof typeof PRESETS;
export const PRESET_NAMES = Object.keys(PRESETS) as PresetName[];

export interface AccessHolder {
  readonly role: Role;
  readonly permissions: readonly Permission[];
}

/** Owners can do everything. Drivers only use the driver app, whatever is stored for them. */
export function effectivePermissions(holder: AccessHolder): readonly Permission[] {
  switch (holder.role) {
    case 'OWNER':
      return ALL_PERMISSIONS;
    case 'DRIVER':
      return [];
    case 'ADMIN':
    case 'EMPLOYEE':
      return normalizePermissions(holder.permissions);
  }
}

export function can(holder: AccessHolder, permission: Permission): boolean {
  return effectivePermissions(holder).includes(permission);
}

/** Nobody can give access they do not have themselves. Returns what is missing. */
export function missingToGrant(actor: AccessHolder, granted: AccessHolder): Permission[] {
  const own = new Set(effectivePermissions(actor));
  return effectivePermissions(granted).filter((permission) => !own.has(permission));
}

/** Whether `actor` may change or remove `target`. Owners cannot be changed by anyone. */
export function canManage(actor: AccessHolder, target: AccessHolder): boolean {
  return (
    target.role !== 'OWNER' && can(actor, 'team:edit') && missingToGrant(actor, target).length === 0
  );
}
