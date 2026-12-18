'use client';

import {
  createdInvitationSchema,
  inviteSchema,
  recordSchema,
  teamSchema,
  type CreatedInvitation,
  type InviteInput,
  type TeamMember,
} from '@armoosa/contracts';
import { canManage, PRESETS, type AccessHolder, type Permission, type Role } from '@armoosa/domain';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Trash2, UserPlus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Controller, useWatch } from 'react-hook-form';
import type { z } from 'zod';
import { Avatar } from '@/components/avatar';
import { Button } from '@/components/button';
import { Badge, type Tone, EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Field, fieldAria, Input, Select } from '@/components/field';
import { Page, Panel } from '@/components/layout';
import { Sheet } from '@/components/sheet';
import { TablePanel } from '@/components/table-panel';
import { useCompany } from '@/features/auth/session';
import { ReferencePicker } from '@/features/records/reference-picker';
import { NAVIGATION } from '@/features/shell/navigation';
import { api } from '@/lib/api-client';
import { useFormat } from '@/lib/format';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { useZodForm } from '@/lib/use-zod-form';
import { PermissionEditor } from './permission-editor';
import { ResetTwoStep } from './reset-two-step';

const ROLES = ['ADMIN', 'EMPLOYEE', 'DRIVER'] as const;
const ROLE_TONES: Record<Role, Tone> = {
  OWNER: 'accent',
  ADMIN: 'good',
  EMPLOYEE: 'neutral',
  DRIVER: 'warning',
};
const NAME_FIELDS = ['firstName', 'lastName', 'email'] as const;

export function TeamPage() {
  const t = useTranslations('team');
  const roles = useTranslations('companies.roles');
  const records = useTranslations('records');
  const errorText = useErrorText();
  const format = useFormat();
  const { path, can, company, user } = useCompany();
  const client = useQueryClient();
  const url = path('team');
  const mayView = can('team:view');
  const [opened, setOpened] = useState<TeamMember | 'invite' | null>(null);
  const [removes, setRemoves] = useState(false);
  const [openedAt] = useState(() => Date.now());

  const team = useQuery({
    queryKey: [url],
    enabled: mayView,
    queryFn: () => api.get(url, teamSchema),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api.send('DELETE', `${url}/invitations/${id}`),
    onSuccess: () => client.invalidateQueries({ queryKey: [url] }),
  });

  const renew = useMutation({
    mutationFn: (id: string) =>
      api.submit('POST', `${url}/invitations/${id}/renew`, undefined, createdInvitationSchema),
    onSuccess: () => client.invalidateQueries({ queryKey: [url] }),
  });

  if (!mayView) {
    return <EmptyState title={records('noAccessTitle')} text={records('noAccessText')} />;
  }
  const self: AccessHolder = { role: company.role, permissions: company.permissions };
  const { members = [], invitations = [] } = team.data ?? {};

  return (
    <Page
      title={t('title')}
      text={t('text')}
      actions={
        can('team:edit') && (
          <Button variant="primary" onClick={() => setOpened('invite')}>
            <UserPlus aria-hidden className="size-4" />
            {t('invite')}
          </Button>
        )
      }
    >
      {team.isError && <Notice tone="danger">{errorText(team.error)}</Notice>}
      <TablePanel>
        {team.isPending && <Skeleton />}
        {members.length > 0 && (
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{t('person')}</th>
                <th scope="col">{t('role')}</th>
                <th scope="col">{t('access')}</th>
                <th scope="col">{t('twoStep')}</th>
                <th scope="col">
                  <span className="sr-only">{t('actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => (
                <tr key={member.id}>
                  <td>
                    <span className="flex items-center gap-3">
                      <Avatar name={`${member.firstName} ${member.lastName}`} />
                      <span className="min-w-0">
                        <span className="font-medium">
                          {`${member.firstName} ${member.lastName}`}
                          {member.userId === user.id && (
                            <span className="text-muted font-normal">{` · ${t('you')}`}</span>
                          )}
                        </span>
                        <span className="text-muted block text-xs break-all">
                          {[member.jobTitle, member.email].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                    </span>
                  </td>
                  <td data-label={t('role')}>
                    <Badge tone={ROLE_TONES[member.role]}>{roles(member.role)}</Badge>
                  </td>
                  <td data-label={t('access')} className="text-muted">
                    {member.role === 'OWNER' && t('everything')}
                    {member.role === 'DRIVER' &&
                      (member.driverName === null ? (
                        <Badge tone="warning">{t('noDriver')}</Badge>
                      ) : (
                        t('driverApp', { name: member.driverName })
                      ))}
                    {(member.role === 'ADMIN' || member.role === 'EMPLOYEE') && (
                      <PageNames permissions={member.permissions} />
                    )}
                  </td>
                  <td data-label={t('twoStep')} className="text-muted">
                    {member.twoStep ? t('twoStepOn') : t('twoStepOff')}
                  </td>
                  <td className="md:text-right">
                    {member.userId !== user.id && canManage(self, member) && (
                      <span className="flex justify-end">
                        {(['change', 'remove'] as const).map((name) => {
                          const Icon = name === 'change' ? KeyRound : Trash2;
                          return (
                            <Button
                              key={name}
                              variant="quiet"
                              iconOnly
                              title={t(name)}
                              aria-label={`${t(name)}: ${member.firstName} ${member.lastName}`}
                              onClick={() => {
                                setOpened(member);
                                setRemoves(name === 'remove');
                              }}
                            >
                              <Icon aria-hidden className="size-4" />
                            </Button>
                          );
                        })}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </TablePanel>
      {invitations.length > 0 && (
        <Panel>
          <h2 className="border-line border-b px-4 py-3 font-semibold">{t('waiting')}</h2>
          {renew.isError && <Notice tone="danger">{errorText(renew.error)}</Notice>}
          {revoke.isError && <Notice tone="danger">{errorText(revoke.error)}</Notice>}
          <ul className="divide-line divide-y">
            {invitations.map((invitation) => (
              <li key={invitation.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="font-medium">{`${invitation.firstName} ${invitation.lastName}`}</span>
                <span className="text-muted break-all">{invitation.email}</span>
                <Badge>{roles(invitation.role)}</Badge>
                <span className="text-muted ml-auto">
                  {Date.parse(invitation.expiresAt) > openedAt ? (
                    t('validUntil', { time: format.moment(invitation.expiresAt) })
                  ) : (
                    <Badge tone="warning">{t('expired')}</Badge>
                  )}
                </span>
                {can('team:edit') && canManage(self, invitation) && (
                  <Button
                    className="min-h-8"
                    busy={renew.isPending && renew.variables === invitation.id}
                    onClick={() => renew.mutate(invitation.id)}
                  >
                    {t('renewInvitation')}
                  </Button>
                )}
                {can('team:edit') && canManage(self, invitation) && (
                  <Button
                    className="min-h-8"
                    busy={revoke.isPending && revoke.variables === invitation.id}
                    onClick={() => revoke.mutate(invitation.id)}
                  >
                    {t('cancelInvitation')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {renew.isSuccess && (
        <Sheet
          title={`${renew.data.invitation.firstName} ${renew.data.invitation.lastName}`}
          closeLabel={t('close')}
          onClose={() => renew.reset()}
        >
          <InvitationLink created={renew.data} onClose={() => renew.reset()} />
        </Sheet>
      )}
      {opened !== null && (
        <AccessSheet
          url={url}
          member={opened === 'invite' ? null : opened}
          startsWithRemove={opened !== 'invite' && removes}
          onClose={() => setOpened(null)}
        />
      )}
    </Page>
  );
}

const NAMED_PAGES = 2;

/** The first pages that a person can open, and how many more. The others are in the title. */
function PageNames({ permissions }: { permissions: readonly Permission[] }) {
  const t = useTranslations('team');
  const pages = useTranslations('navigation.items');
  const names = NAVIGATION.flatMap(({ items }) => items)
    .filter(({ permission }) => permission !== undefined && permissions.includes(permission))
    .map(({ name }) => pages(name));
  if (names.length === 0) {
    return t('noPages');
  }
  const more = names.length - NAMED_PAGES;
  return (
    <span title={names.join(', ')}>
      {names.slice(0, NAMED_PAGES).join(', ')}
      {more > 0 && <span className="text-ink font-medium">{` +${more}`}</span>}
    </span>
  );
}

interface AccessSheetProps {
  readonly url: string;
  /** `null` to invite a new person. */
  readonly member: TeamMember | null;
  /** The bin in the list was pressed. The question is asked at once. */
  readonly startsWithRemove: boolean;
  readonly onClose: () => void;
}

function AccessSheet({ url, member, startsWithRemove, onClose }: AccessSheetProps) {
  const t = useTranslations('team');
  const fieldNames = useTranslations('fields');
  const roles = useTranslations('companies.roles');
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const { can, path, company } = useCompany();
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: [url] });
  const [asksToRemove, setAsksToRemove] = useState(startsWithRemove);
  const [resetsTwoStep, setResetsTwoStep] = useState(false);

  const form = useZodForm<z.input<typeof inviteSchema>, InviteInput>({
    schema: inviteSchema,
    defaultValues: {
      email: member?.email ?? '',
      firstName: member?.firstName ?? '',
      lastName: member?.lastName ?? '',
      role: member === null || member.role === 'OWNER' ? 'EMPLOYEE' : member.role,
      jobTitle: member?.jobTitle ?? '',
      driverId: member?.driverId ?? null,
      permissions: member?.permissions ?? PRESETS.dispatcher.filter(can),
    },
  });
  const [role, driverId, firstName, lastName] = useWatch({
    control: form.control,
    name: ['role', 'driverId', 'firstName', 'lastName'],
  });
  const personName = `${firstName} ${lastName}`.trim();
  const { errors } = form.formState;
  const jobTitleError = fieldError(errors.jobTitle?.message);

  const save = useMutation({
    mutationFn: async (input: InviteInput): Promise<CreatedInvitation | null> => {
      if (member !== null) {
        const { role: newRole, permissions, jobTitle, driverId } = input;
        const access = { role: newRole, permissions, jobTitle, driverId };
        await api.send('PUT', `${url}/${member.id}`, access);
        return null;
      }
      return api.submit('POST', `${url}/invitations`, input, createdInvitationSchema);
    },
    onSuccess: async (created) => {
      await refresh();
      if (created === null) {
        onClose();
      }
    },
    onError: form.showApiProblems,
  });
  const addDriver = useMutation({
    mutationFn: () =>
      api.submit(
        'POST',
        path('records/drivers'),
        { firstName, lastName, urgentButton: true, status: 'ACTIVE' },
        recordSchema,
      ),
    onSuccess: async ({ id }) => {
      form.setValue('driverId', id, { shouldDirty: true, shouldValidate: true });
      await client.invalidateQueries({ queryKey: [path('records/drivers')] });
    },
  });
  const signOut = useMutation({
    mutationFn: () => api.send('POST', `${url}/${member?.id}/sign-out`),
  });
  const remove = useMutation({
    mutationFn: () => api.send('DELETE', `${url}/${member?.id}`),
    onSuccess: async () => {
      await refresh();
      onClose();
    },
  });

  const title = member === null ? t('invite') : `${member.firstName} ${member.lastName}`;
  if (save.data) {
    return (
      <Sheet title={title} closeLabel={t('close')} onClose={onClose}>
        <InvitationLink created={save.data} onClose={onClose} />
      </Sheet>
    );
  }
  if (member !== null && resetsTwoStep) {
    return (
      <Sheet title={title} closeLabel={t('close')} onClose={onClose}>
        <ResetTwoStep
          url={`${url}/${member.id}`}
          member={member}
          onReset={refresh}
          onBack={() => setResetsTwoStep(false)}
          onClose={onClose}
        />
      </Sheet>
    );
  }

  return (
    <Sheet title={title} closeLabel={t('close')} onClose={onClose}>
      <form
        noValidate
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(event) => void form.handleSubmit((input) => save.mutate(input))(event)}
      >
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
          {save.isError && <Notice tone="danger">{errorText(save.error)}</Notice>}
          {remove.isError && <Notice tone="danger">{errorText(remove.error)}</Notice>}
          {signOut.isError && <Notice tone="danger">{errorText(signOut.error)}</Notice>}
          <div className="grid gap-4 sm:grid-cols-2">
            {member === null &&
              NAME_FIELDS.map((name) => {
                const error = fieldError(errors[name]?.message);
                return (
                  <Field key={name} id={name} label={t(name)} required error={error}>
                    <Input
                      type={name === 'email' ? 'email' : 'text'}
                      autoComplete="off"
                      {...fieldAria(name, error)}
                      {...form.register(name)}
                    />
                  </Field>
                );
              })}
            <Field id="role" label={t('role')}>
              <Select id="role" {...form.register('role')}>
                {ROLES.map((name) => (
                  <option key={name} value={name}>
                    {roles(name)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              id="jobTitle"
              label={fieldNames('jobTitle')}
              hint={t('jobTitleHint')}
              error={jobTitleError}
            >
              <Input
                autoComplete="off"
                maxLength={60}
                {...fieldAria('jobTitle', jobTitleError, t('jobTitleHint'))}
                {...form.register('jobTitle')}
              />
            </Field>
          </div>
          {role === 'DRIVER' ? (
            <>
              <Notice>{t('driverText')}</Notice>
              <Controller
                name="driverId"
                control={form.control}
                render={({ field }) => (
                  <Field
                    id="driverId"
                    label={t('driver')}
                    required
                    hint={t('driverHint')}
                    error={fieldError(errors.driverId?.message)}
                  >
                    <ReferencePicker
                      kind="drivers"
                      value={field.value ?? ''}
                      savedName={addDriver.isSuccess ? personName : (member?.driverName ?? '')}
                      required
                      onChange={(id) => field.onChange(id === '' ? null : id)}
                      {...fieldAria('driverId', errors.driverId?.message, t('driverHint'))}
                    />
                  </Field>
                )}
              />
              {addDriver.isError && <Notice tone="danger">{errorText(addDriver.error)}</Notice>}
              {can('drivers:edit') && driverId === null && (
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-muted">{t('addDriverText')}</p>
                  <Button
                    busy={addDriver.isPending}
                    disabled={firstName.trim() === '' || lastName.trim() === ''}
                    onClick={() => addDriver.mutate()}
                  >
                    {personName === '' ? t('addDriver') : t('addDriverNamed', { name: personName })}
                  </Button>
                </div>
              )}
            </>
          ) : (
            <Controller
              name="permissions"
              control={form.control}
              render={({ field }) => (
                <PermissionEditor value={field.value} onChange={field.onChange} />
              )}
            />
          )}
          {member !== null && (
            <section className="border-line flex flex-col items-start gap-3 border-t pt-5">
              <h3 className="font-semibold">{t('lostDevice')}</h3>
              {signOut.isSuccess ? (
                <Notice tone="good">{t('signedOut')}</Notice>
              ) : (
                <>
                  <p className="text-muted max-w-prose">{t('lostDeviceText')}</p>
                  <Button busy={signOut.isPending} onClick={() => signOut.mutate()}>
                    {t('signOut')}
                  </Button>
                </>
              )}
            </section>
          )}
          {member?.twoStep === true && company.role === 'OWNER' && (
            <section className="border-line flex flex-col items-start gap-3 border-t pt-5">
              <h3 className="font-semibold">{t('lostCodes')}</h3>
              <p className="text-muted max-w-prose">{t('lostCodesText')}</p>
              <Button onClick={() => setResetsTwoStep(true)}>{t('resetTwoStep')}</Button>
            </section>
          )}
        </div>
        <footer className="border-line flex flex-wrap items-center justify-end gap-2 border-t px-5 py-3.5">
          {asksToRemove ? (
            <>
              <p role="alert" className="mr-auto font-medium">
                {t('removeQuestion')}
              </p>
              <Button onClick={() => setAsksToRemove(false)}>{t('cancel')}</Button>
              <Button variant="danger" busy={remove.isPending} onClick={() => remove.mutate()}>
                {t('remove')}
              </Button>
            </>
          ) : (
            <>
              {member !== null && (
                <Button variant="quiet" className="mr-auto" onClick={() => setAsksToRemove(true)}>
                  {t('remove')}
                </Button>
              )}
              <Button onClick={onClose}>{t('cancel')}</Button>
              <Button type="submit" variant="primary" busy={save.isPending}>
                {member === null ? t('createLink') : t('save')}
              </Button>
            </>
          )}
        </footer>
      </form>
    </Sheet>
  );
}

interface InvitationLinkProps {
  readonly created: CreatedInvitation;
  readonly onClose: () => void;
}

function InvitationLink({ created, onClose }: InvitationLinkProps) {
  const t = useTranslations('team');
  const { delivery, invitation, token } = created;
  const link = `${window.location.origin}/invite#${token}`;
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-4 p-5">
      <Notice tone={delivery === 'failed' ? 'warning' : 'good'}>
        {t(`delivery.${delivery}`, { email: invitation.email })}
      </Notice>
      <Field id="link" label={t('link')} hint={t('linkHint')}>
        <Input
          readOnly
          value={link}
          {...fieldAria('link', undefined, t('linkHint'))}
          onFocus={(event) => event.target.select()}
        />
      </Field>
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>{t('close')}</Button>
        <Button
          variant="primary"
          onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true))}
        >
          {copied ? t('copied') : t('copy')}
        </Button>
      </div>
    </div>
  );
}
