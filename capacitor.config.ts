import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.tilawah.app',
  appName: 'Tilawah',
  webDir: 'out',
  // Behind the web view, and in the status/navigation bar areas it is inset from
  backgroundColor: '#020617',

  android: {
    allowMixedContent: false,
    captureInput: true,
    // No WebView debugging in store builds (CAP_WEBVIEW_DEBUG=1 for test builds)
    webContentsDebuggingEnabled: process.env.CAP_WEBVIEW_DEBUG === '1',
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
    // Light clock/battery icons on the app's navy (DARK = for dark backgrounds);
    // Capacitor 8.6+ handles the bars with SystemBars, older code with StatusBar
    SystemBars: {
      style: 'DARK',
    },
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
