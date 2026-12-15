import { sessionSchema, type SessionCompany } from '@armoosa/contracts';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { api, signIn, signOut } from '../lib/api';
import { RefusedError } from '../lib/api-errors';
import type { Account } from '../lib/account';
import { errorText, texts } from '../texts';
import { Button, Input, Label, Notice } from '../ui';

interface LoginScreenProps {
  /** The server ended the login, so the driver did not sign out. */
  readonly hasEnded: boolean;
  readonly onSignedIn: (account: Account) => void;
}

export function LoginScreen({ hasEnded, onSignedIn }: LoginScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [choice, setChoice] = useState<{ userId: string; companies: SessionCompany[] } | null>(
    null,
  );

  const submit = async () => {
    setIsBusy(true);
    setProblem(null);
    try {
      await signIn(email.trim(), password);
      const { user, companies } = await api.get('auth/session', sessionSchema);
      const own = companies.filter(({ role }) => role === 'DRIVER');
      const [first] = own;
      if (first === undefined) {
        await signOut();
        setProblem(texts.login.noDriver);
      } else if (own.length === 1) {
        onSignedIn({ userId: user.id, companyId: first.id, companyName: first.name });
      } else {
        setChoice({ userId: user.id, companies: own });
      }
    } catch (error) {
      setProblem(errorText(error instanceof RefusedError ? error.code : 'unreachable'));
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 20, gap: 18 }}
    >
      <Label size="title" strong accessibilityRole="header">
        {choice === null ? texts.appName : texts.login.choose}
      </Label>
      {choice !== null ? (
        choice.companies.map(({ id, name }) => (
          <Button
            key={id}
            title={name}
            onPress={() => onSignedIn({ userId: choice.userId, companyId: id, companyName: name })}
          />
        ))
      ) : (
        <>
          <Label tone="muted">{texts.login.text}</Label>
          {hasEnded && problem === null && <Notice tone="warning">{texts.login.ended}</Notice>}
          {problem !== null && <Notice tone="danger">{problem}</Notice>}
          <Input
            label={texts.login.email}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            keyboardType="email-address"
            textContentType="username"
          />
          <Input
            label={texts.login.password}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="current-password"
            textContentType="password"
            onSubmitEditing={() => void submit()}
          />
          <Button
            kind="primary"
            title={texts.login.submit}
            busy={isBusy}
            disabled={email.trim() === '' || password === ''}
            onPress={() => void submit()}
          />
        </>
      )}
    </ScrollView>
  );
}
