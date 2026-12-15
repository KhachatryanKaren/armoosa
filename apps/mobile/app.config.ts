import type { ExpoConfig } from 'expo/config';

const WHY_LOCATION =
  'Your location is saved during your shift, so the office knows where you are, and as proof that you were at the address.';

/** Set by the build service. Without it the app uses the computer that runs `pnpm run dev:mobile`. */
const apiUrl = process.env.DRIVER_API_URL as string | undefined;

const config: ExpoConfig = {
  // The final name and icon wait for the owner of the product.
  name: 'Armoosa Driver',
  slug: 'armoosa-driver',
  version: '0.1.0',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: 'com.armoosa.driver',
    supportsTablet: true,
    infoPlist: { NSLocationWhenInUseUsageDescription: WHY_LOCATION },
  },
  android: {
    package: 'com.armoosa.driver',
    // Saved trips must not be copied to the cloud account of the driver.
    allowBackup: false,
    permissions: ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION'],
  },
  web: { bundler: 'metro', output: 'single' },
  plugins: [
    'expo-secure-store',
    'expo-task-manager',
    [
      'expo-location',
      {
        locationWhenInUsePermission: WHY_LOCATION,
        locationAlwaysAndWhenInUsePermission: WHY_LOCATION,
        locationAlwaysPermission: false,
        motionUsagePermission: false,
        isIosBackgroundLocationEnabled: true,
        // A visible notification during the shift, and no permission for "all the time".
        isAndroidForegroundServiceEnabled: true,
        isAndroidBackgroundLocationEnabled: false,
      },
    ],
  ],
  extra: { apiUrl },
};

export default config;
