import { useEffect } from 'react';
import { View } from 'react-native';
import type { Account } from './lib/account';
import { WorkScreen } from './screens/work-screen';
import { useColors } from './theme';
import { enter, leave } from './work/stay';
import type { WatchOffice } from './work/use-work';

interface DriverWebProps {
  /** Use a `key` for another account. */
  readonly account: Account;
  /** The website has its own connection, which all tabs share. */
  readonly watchOffice: WatchOffice;
  readonly onEnded: () => void;
  readonly signOut: () => Promise<void>;
}

/** The screens of the driver app for the website. The website does the login itself. */
export function DriverWeb({ account, watchOffice, onEnded, signOut }: DriverWebProps) {
  const colors = useColors();
  useEffect(() => {
    void enter(account);
  }, [account]);
  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <WorkScreen
        account={account}
        watchOffice={watchOffice}
        onEnded={onEnded}
        onSignOut={(keeps) => leave(account, keeps, signOut)}
      />
    </View>
  );
}
