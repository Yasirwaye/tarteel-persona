import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.tilawah.app',
  appName: 'Tilawah',
  webDir: 'out',

  android: {
    allowMixedContent: false,
    captureInput: true,
    // WebView debugging: Capacitor's default (on in debug builds, off in release),
    // so a Play Store install cannot be inspected over USB
  },

  ios: {
    contentInset: 'always',
    scrollEnabled: true,
    // Shows behind the status bar (contentInset keeps the page below it): the
    // app's navy, not white
    backgroundColor: '#020617',
  },

  plugins: {
    LocalNotifications: {
      // White crescent (android/app/src/main/res/drawable/ic_stat_prayer.xml);
      // the adhan sound is set per notification channel in nativeNotifications.ts
      smallIcon: 'ic_stat_prayer',
      iconColor: '#10b981',
    },
    // Light clock/battery on the app's navy (DARK = for dark backgrounds)
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#020617',
      overlaysWebView: false,
    },
    SplashScreen: {
      launchShowDuration: 1500,
      backgroundColor: '#0a0a0a',
      showSpinner: false,
      androidSplashResourceName: 'splash',
    },
  },
};

export default config;
