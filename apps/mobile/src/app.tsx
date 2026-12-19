import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { accountSchema, type Account } from './lib/account';
import { api, hasLogin, signOut } from './lib/api';
import { watchFeed } from './lib/feed';
import { load } from './lib/storage';
import { LoginScreen } from './screens/login-screen';
import { WorkScreen } from './screens/work-screen';
import { useColors } from './theme';
import { enter, leave } from './work/stay';
import type { WatchOffice } from './work/use-work';

type Login =
  | { readonly step: 'loading' }
  | { readonly step: 'signed-out'; readonly hasEnded: boolean }
  | { readonly step: 'signed-in'; readonly account: Account };

async function findLogin(): Promise<Login> {
  const account = await load('account', accountSchema);
  return account !== null && (await hasLogin())
    ? { step: 'signed-in', account }
    : { step: 'signed-out', hasEnded: account !== null };
}

const watchOfficeOf =
  ({ companyId }: Account): WatchOffice =>
  (onChange) =>
    watchFeed((signal) => api.open(`companies/${companyId}/driver/changes`, signal), onChange);

export function App() {
  const colors = useColors();
  const [login, setLogin] = useState<Login>({ step: 'loading' });

  const account = login.step === 'signed-in' ? login.account : null;
  const watchOffice = useMemo(() => account && watchOfficeOf(account), [account]);

  useEffect(() => {
    void findLogin().then(setLogin);
  }, []);

  const signedIn = async (account: Account) => {
    await enter(account);
    setLogin({ step: 'signed-in', account });
  };
  const signedOut = async (account: Account, keeps: boolean) => {
    await leave(account, keeps, signOut);
    setLogin({ step: 'signed-out', hasEnded: false });
  };

  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.canvas }}>
        {login.step === 'loading' && (
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <ActivityIndicator color={colors.accent} />
          </View>
        )}
        {login.step === 'signed-out' && (
          <LoginScreen hasEnded={login.hasEnded} onSignedIn={(account) => void signedIn(account)} />
        )}
        {account !== null && watchOffice !== null && (
          <WorkScreen
            account={account}
            watchOffice={watchOffice}
            onEnded={() => setLogin({ step: 'signed-out', hasEnded: true })}
            onSignOut={(keeps) => signedOut(account, keeps)}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
