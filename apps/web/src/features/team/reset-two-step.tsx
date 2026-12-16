import type { TeamMember } from '@armoosa/contracts';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/button';
import { Notice } from '@/components/feedback';
import { IdentityForm } from '@/features/account/identity-form';

interface ResetTwoStepProps {
  /** Of this person in the team. */
  readonly url: string;
  readonly member: TeamMember;
  readonly onReset: () => Promise<void>;
  readonly onBack: () => void;
  readonly onClose: () => void;
}

/** An owner helps a person who lost both the phone and the recovery codes. */
export function ResetTwoStep({ url, member, onReset, onBack, onClose }: ResetTwoStepProps) {
  const t = useTranslations('team');
  const [isDone, setIsDone] = useState(false);
  const { firstName: name } = member;
  return (
    <div className="flex flex-col items-start gap-4 overflow-y-auto p-5">
      <h3 className="font-semibold">{t('resetTwoStep')}</h3>
      {isDone ? (
        <>
          <Notice tone="good">{t('twoStepReset', { name })}</Notice>
          <Button onClick={onClose}>{t('close')}</Button>
        </>
      ) : (
        <>
          <Notice tone="warning">{t('resetWarning', { name })}</Notice>
          <IdentityForm
            url={`${url}/two-step/reset`}
            text={t('resetText', { name })}
            submit={t('resetTwoStep')}
            danger
            onCancel={onBack}
            onDone={async () => {
              setIsDone(true);
              await onReset();
            }}
          />
        </>
      )}
    </div>
  );
}
