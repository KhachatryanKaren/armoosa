import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { accountSchema, storageName, type Account } from './lib/account';
import { hasLogin, signOut } from './lib/api';
import { forget, forgetAccount, load, save } from './lib/storage';
import { LoginScreen } from './screens/login-screen';
import { WorkScreen } from './screens/work-screen';
import { useColors } from './theme';
import { leaveRecording } from './work/recorder';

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
    const previous = await load('account', accountSchema);
    if (previous !== null && previous.userId !== account.userId) {
      // The steps of the other driver wait for their next login. Their plan does not.
      await forget(storageName(previous, 'work'));
    }
    await save('account', account);
    setLogin({ step: 'signed-in', account });
  };
  /** Steps and positions that are not sent yet stay on the phone for the next login. */
  const leave = async (account: Account, hasSteps: boolean) => {
    const hasPositions = await leaveRecording(account);
    await signOut();
    await forget('account');
    if (hasSteps || hasPositions) {
      await forget(storageName(account, 'work'));
    } else {
      await forgetAccount(account);
    }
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
            onSignOut={(keeps) => leave(login.account, keeps)}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
