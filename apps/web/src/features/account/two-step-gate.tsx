'use client';

import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/button';
import { AuthCard } from '@/features/auth/auth-card';
import { useSignOut } from '@/features/auth/session';
import { TwoStepSettings } from './two-step-settings';

interface TwoStepGateProps {
  readonly companyName: string;
  /** The company asks for two-step login and this person does not use it yet. */
  readonly needed: boolean;
  readonly children: ReactNode;
}

/** Shows the setup in place of the company pages, which the API keeps closed until then. */
export function TwoStepGate({ companyName, needed, children }: TwoStepGateProps) {
  const t = useTranslations('twoStep');
  const account = useTranslations('account');
  const signOut = useSignOut();
  // Stays open until the recovery codes are saved, also when the session already knows more.
  const [isOpen, setIsOpen] = useState(needed);
  if (needed && !isOpen) {
    setIsOpen(true);
  }
  if (!isOpen) {
    return children;
  }
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <AuthCard title={t('neededTitle')} text={t('neededText', { company: companyName })}>
        <TwoStepSettings onDone={() => setIsOpen(false)} />
        <Button variant="quiet" className="self-start" onClick={() => void signOut()}>
          {account('signOut')}
        </Button>
      </AuthCard>
    </main>
  );
}
