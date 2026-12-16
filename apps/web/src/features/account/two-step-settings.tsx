'use client';

import {
  confirmTwoStepSchema,
  recoveryCodesSchema,
  startTwoStepSchema,
  twoStepProofSchema,
  twoStepSchema,
  twoStepSecretSchema,
  type ConfirmTwoStepInput,
  type StartTwoStepInput,
  type TwoStepProof,
  type TwoStepSecret,
} from '@armoosa/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { QRCodeSVG } from 'qrcode.react';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/button';
import { Badge, Notice, Skeleton } from '@/components/feedback';
import { Field, fieldAria, Input } from '@/components/field';
import { CodeField } from '@/features/auth/code-field';
import { SESSION_KEY, useSession } from '@/features/auth/session';
import { api, namesFields } from '@/lib/api-client';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { useZodForm } from '@/lib/use-zod-form';

const URL = '/auth/two-step';
const FEW_CODES = 3;

type Step =
  | { readonly name: 'state' | 'password' | 'off' | 'renew' }
  | { readonly name: 'scan'; readonly secret: TwoStepSecret }
  | { readonly name: 'codes'; readonly codes: readonly string[] };

/** Turns two-step login on and off. The recovery codes stay until the person has saved them. */
export function TwoStepSettings({ onDone }: { onDone?: () => void }) {
  const t = useTranslations('twoStep');
  const errorText = useErrorText();
  const client = useQueryClient();
  const session = useSession();
  const [step, setStep] = useState<Step>({ name: 'state' });
  const state = useQuery({ queryKey: [URL], queryFn: () => api.get(URL, twoStepSchema) });

  const show = () => setStep({ name: 'state' });
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: [URL] });
    await client.invalidateQueries({ queryKey: SESSION_KEY });
  };

  if (step.name === 'password') {
    return (
      <PasswordForm onCancel={show} onStarted={(secret) => setStep({ name: 'scan', secret })} />
    );
  }
  if (step.name === 'scan') {
    return (
      <ScanForm
        secret={step.secret}
        email={session.data?.user.email ?? ''}
        onCancel={show}
        onTurnedOn={(codes) => setStep({ name: 'codes', codes })}
      />
    );
  }
  if (step.name === 'codes') {
    return (
      <RecoveryCodeList
        codes={step.codes}
        onSaved={async () => {
          await refresh();
          show();
          onDone?.();
        }}
      />
    );
  }
  if (step.name === 'off' || step.name === 'renew') {
    return (
      <ProofForm
        action={step.name}
        onCancel={show}
        onDone={async (codes) => {
          if (codes === null) {
            await refresh();
            show();
          } else {
            setStep({ name: 'codes', codes });
          }
        }}
      />
    );
  }

  if (state.isError) {
    return <Notice tone="danger">{errorText(state.error)}</Notice>;
  }
  if (state.data === undefined) {
    return <Skeleton rows={2} />;
  }
  const { isOn, recoveryCodesLeft } = state.data;
  if (!isOn) {
    return (
      <div className="flex flex-col items-start gap-4">
        <p className="text-muted max-w-prose">{t('offText')}</p>
        <Button variant="primary" onClick={() => setStep({ name: 'password' })}>
          {t('turnOn')}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-start gap-4">
      <Badge tone="good">{t('on')}</Badge>
      <p className="text-muted max-w-prose">{t('onText')}</p>
      {recoveryCodesLeft <= FEW_CODES ? (
        <Notice tone="warning">{t('fewCodes', { count: recoveryCodesLeft })}</Notice>
      ) : (
        <p>{t('codesLeft', { count: recoveryCodesLeft })}</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setStep({ name: 'renew' })}>{t('renew')}</Button>
        <Button variant="danger" onClick={() => setStep({ name: 'off' })}>
          {t('turnOff')}
        </Button>
      </div>
    </div>
  );
}

interface StepFormProps {
  readonly text?: string;
  readonly error: unknown;
  readonly busy: boolean;
  readonly submit: string;
  readonly danger?: boolean;
  readonly onCancel: () => void;
  readonly onSubmit: () => void;
  readonly children: ReactNode;
}

function StepForm({
  text,
  error,
  busy,
  submit,
  danger = false,
  onCancel,
  onSubmit,
  children,
}: StepFormProps) {
  const t = useTranslations('twoStep');
  const errorText = useErrorText();
  return (
    <form
      method="post"
      noValidate
      className="flex max-w-sm flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      {text !== undefined && <p className="text-muted">{text}</p>}
      {error !== null && !namesFields(error) && <Notice tone="danger">{errorText(error)}</Notice>}
      {children}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant={danger ? 'danger' : 'primary'} busy={busy}>
          {submit}
        </Button>
        <Button onClick={onCancel}>{t('cancel')}</Button>
      </div>
    </form>
  );
}

interface PasswordFormProps {
  readonly onCancel: () => void;
  readonly onStarted: (secret: TwoStepSecret) => void;
}

function PasswordForm({ onCancel, onStarted }: PasswordFormProps) {
  const t = useTranslations('twoStep');
  const fieldError = useFieldErrorText();
  const form = useZodForm<StartTwoStepInput, StartTwoStepInput>({
    schema: startTwoStepSchema,
    defaultValues: { password: '' },
  });
  const start = useMutation({
    mutationFn: (input: StartTwoStepInput) =>
      api.submit('POST', `${URL}/start`, input, twoStepSecretSchema),
    onSuccess: onStarted,
    onError: form.showApiProblems,
  });
  const error = fieldError(form.formState.errors.password?.message);
  return (
    <StepForm
      text={t('passwordText')}
      error={start.error}
      busy={start.isPending}
      submit={t('next')}
      onCancel={onCancel}
      onSubmit={() => void form.handleSubmit((input) => start.mutate(input))()}
    >
      <Field id="password" label={t('password')} error={error}>
        <Input
          type="password"
          autoComplete="current-password"
          autoFocus
          {...fieldAria('password', error)}
          {...form.register('password')}
        />
      </Field>
    </StepForm>
  );
}

interface ScanFormProps {
  readonly secret: TwoStepSecret;
  readonly email: string;
  readonly onCancel: () => void;
  readonly onTurnedOn: (codes: readonly string[]) => void;
}

function ScanForm({ secret: { secret, uri }, email, onCancel, onTurnedOn }: ScanFormProps) {
  const t = useTranslations('twoStep');
  const fieldError = useFieldErrorText();
  const form = useZodForm<ConfirmTwoStepInput, ConfirmTwoStepInput>({
    schema: confirmTwoStepSchema,
    defaultValues: { code: '' },
  });
  const confirm = useMutation({
    mutationFn: (input: ConfirmTwoStepInput) =>
      api.submit('POST', `${URL}/confirm`, input, recoveryCodesSchema),
    onSuccess: ({ codes }) => onTurnedOn(codes),
    onError: form.showApiProblems,
  });
  return (
    <StepForm
      error={confirm.error}
      busy={confirm.isPending}
      submit={t('turnOn')}
      onCancel={onCancel}
      onSubmit={() => void form.handleSubmit((input) => confirm.mutate(input))()}
    >
      <ol className="flex list-decimal flex-col gap-4 pl-5">
        <li>{t('scan1')}</li>
        <li>
          <p>{t('scan2')}</p>
          {/* Always dark on white: many cameras cannot read the opposite. */}
          <div className="mt-3 w-fit rounded-lg bg-white p-3">
            <QRCodeSVG value={uri} size={176} title={t('qrCode')} />
          </div>
          <details className="mt-3">
            <summary className="text-muted">{t('noCamera')}</summary>
            <p className="text-muted mt-2">{t('typeSecret', { email })}</p>
            <p className="mt-1 font-mono break-all select-all">
              {secret.replace(/(.{4})(?=.)/g, '$1 ')}
            </p>
          </details>
        </li>
        <li>{t('scan3')}</li>
      </ol>
      <CodeField
        hint={t('appCodeHint')}
        error={fieldError(form.formState.errors.code?.message)}
        {...form.register('code')}
      />
    </StepForm>
  );
}

interface ProofFormProps {
  readonly action: 'off' | 'renew';
  readonly onCancel: () => void;
  /** New recovery codes, or `null` after turning off. */
  readonly onDone: (codes: readonly string[] | null) => Promise<void>;
}

function ProofForm({ action, onCancel, onDone }: ProofFormProps) {
  const t = useTranslations('twoStep');
  const fieldError = useFieldErrorText();
  const form = useZodForm<TwoStepProof, TwoStepProof>({
    schema: twoStepProofSchema,
    defaultValues: { password: '', code: '' },
  });
  const send = useMutation({
    mutationFn: async (proof: TwoStepProof): Promise<readonly string[] | null> => {
      if (action === 'off') {
        await api.send('POST', `${URL}/off`, proof);
        return null;
      }
      const { codes } = await api.submit(
        'POST',
        `${URL}/recovery-codes`,
        proof,
        recoveryCodesSchema,
      );
      return codes;
    },
    onSuccess: onDone,
    onError: form.showApiProblems,
  });
  const { errors } = form.formState;
  const passwordError = fieldError(errors.password?.message);
  return (
    <StepForm
      text={t(`${action}Question`)}
      error={send.error}
      busy={send.isPending}
      submit={action === 'off' ? t('turnOff') : t('renew')}
      danger={action === 'off'}
      onCancel={onCancel}
      onSubmit={() => void form.handleSubmit((proof) => send.mutate(proof))()}
    >
      <Field id="password" label={t('password')} error={passwordError}>
        <Input
          type="password"
          autoComplete="current-password"
          autoFocus
          {...fieldAria('password', passwordError)}
          {...form.register('password')}
        />
      </Field>
      <CodeField
        hint={t('codeHint')}
        error={fieldError(errors.code?.message)}
        {...form.register('code')}
      />
    </StepForm>
  );
}

interface RecoveryCodeListProps {
  readonly codes: readonly string[];
  readonly onSaved: () => Promise<void>;
}

function RecoveryCodeList({ codes, onSaved }: RecoveryCodeListProps) {
  const t = useTranslations('twoStep');
  const [copied, setCopied] = useState(false);
  const save = useMutation({ mutationFn: onSaved });
  return (
    <div className="flex max-w-md flex-col gap-4">
      <Notice tone="good">{t('codesReady')}</Notice>
      <p>{t('codesText')}</p>
      <ul className="border-line grid grid-cols-1 gap-x-6 gap-y-1.5 rounded-md border p-4 font-mono sm:grid-cols-2">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button
          onClick={() =>
            void navigator.clipboard.writeText(codes.join('\n')).then(() => setCopied(true))
          }
        >
          {copied ? t('copied') : t('copy')}
        </Button>
        <Button variant="primary" busy={save.isPending} onClick={() => save.mutate()}>
          {t('codesSaved')}
        </Button>
      </div>
    </div>
  );
}
