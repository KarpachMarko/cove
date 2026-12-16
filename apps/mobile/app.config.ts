import type { ExpoConfig } from 'expo/config';
const config: ExpoConfig = {
  name: 'Cove',
  slug: 'cove',
  icon: './assets/icon.png',
  scheme: 'cove',
  version: '0.1.0',
  platforms: ['ios', 'android'],
  orientation: 'default',
  userInterfaceStyle: 'light',
  ios: { bundleIdentifier: 'app.cove.music', supportsTablet: true },
  android: {
    package: 'app.cove.music',
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      backgroundImage: './assets/adaptive-background.png',
      backgroundColor: '#f13c66',
    },
    blockedPermissions: [
      'android.permission.RECORD_AUDIO',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
    ],
  },
  plugins: [
    [
      'expo-build-properties',
      {
        android: {
          minSdkVersion: 31,
          // Room constructs WorkManager's database by reflection during Android startup.
          extraProguardRules:
            '-keep class androidx.work.impl.WorkDatabase_Impl { public <init>(); }',
        },
      },
    ],
    'expo-dev-client',
    'expo-asset',
    'expo-sqlite',
    'expo-background-task',
    './plugins/with-offline-backup.ts',
    './plugins/with-clear-navigation-bar.ts',
    'expo-secure-store',
    // Expo runs manifest mods from the last registered plugin first.
    './plugins/with-car-media.ts',
    [
      'expo-audio',
      {
        enableBackgroundPlayback: true,
        enableBackgroundRecording: false,
        recordAudioAndroid: false,
        microphonePermission: false,
      },
    ],
  ],
};
export default config;
