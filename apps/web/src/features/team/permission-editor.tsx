'use client';

import {
  AREA_NAMES,
  areaDefinition,
  isPermission,
  normalizePermissions,
  PRESET_NAMES,
  PRESETS,
  type Permission,
  type PermissionAction,
} from '@armoosa/domain';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/button';
import { Badge } from '@/components/feedback';
import { useCompany } from '@/features/auth/session';

const ACTIONS: readonly PermissionAction[] = ['view', 'edit', 'delete'];

interface PermissionEditorProps {
  readonly value: readonly Permission[];
  readonly onChange: (permissions: Permission[]) => void;
}

/** Rights that the person does not have themselves cannot be ticked. */
export function PermissionEditor({ value, onChange }: PermissionEditorProps) {
  const t = useTranslations('team');
  const { can } = useCompany();
  const chosen = new Set(value);

  const toggle = (permission: Permission, on: boolean) => {
    if (on) {
      onChange(normalizePermissions([...chosen, permission]));
      return;
    }
    // Without "view", "edit" and "delete" would bring it back.
    const area = permission.slice(0, permission.indexOf(':'));
    const removed = permission.endsWith(':view') ? `${area}:` : permission;
    onChange([...chosen].filter((item) => !item.startsWith(removed)));
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="mb-2 font-medium">{t('presets')}</p>
        <div className="flex flex-wrap gap-2">
          {PRESET_NAMES.map((name) => (
            <Button key={name} onClick={() => onChange(PRESETS[name].filter(can))}>
              {t(`preset.${name}`)}
            </Button>
          ))}
        </div>
      </div>
      <table className="w-full text-left">
        <thead>
          <tr className="text-muted border-line border-b text-xs">
            <th scope="col" className="py-2 font-medium">
              {t('area')}
            </th>
            {ACTIONS.map((action) => (
              <th key={action} scope="col" className="w-16 py-2 text-center font-medium">
                {t(`action.${action}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {AREA_NAMES.map((area) => {
            const { patientData, sensitive } = areaDefinition(area);
            return (
              <tr key={area} className="border-line border-b last:border-b-0">
                <th scope="row" className="py-2 pr-2 font-normal">
                  <span className="mr-2">{t(`areas.${area}`)}</span>
                  {patientData === true && <Badge tone="warning">{t('patientData')}</Badge>}
                  {sensitive === true && <Badge tone="warning">{t('sensitive')}</Badge>}
                </th>
                {ACTIONS.map((action) => {
                  const permission = `${area}:${action}`;
                  return (
                    <td key={action} className="py-2 text-center">
                      {isPermission(permission) && (
                        <input
                          type="checkbox"
                          className="accent-accent size-4"
                          aria-label={`${t(`areas.${area}`)}: ${t(`action.${action}`)}`}
                          checked={chosen.has(permission)}
                          disabled={!can(permission)}
                          onChange={(event) => toggle(permission, event.target.checked)}
                        />
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
