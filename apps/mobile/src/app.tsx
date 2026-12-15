import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { accountSchema, type Account } from './lib/account';
import { hasLogin, signOut } from './lib/api';
import { load } from './lib/storage';
import { LoginScreen } from './screens/login-screen';
import { WorkScreen } from './screens/work-screen';
import { useColors } from './theme';
import { enter, leave } from './work/stay';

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

export function App() {
  const colors = useColors();
  const [login, setLogin] = useState<Login>({ step: 'loading' });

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
        {login.step === 'signed-in' && (
          <WorkScreen
            account={login.account}
            onEnded={() => setLogin({ step: 'signed-out', hasEnded: true })}
            onSignOut={(keeps) => signedOut(login.account, keeps)}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
