import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.akfinance.paymentdesk',
  appName: 'Ak Finance',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: true,
  },
  android: {
    allowMixedContent: true,
    captureInput: false,
    webContentsDebuggingEnabled: true,
    backgroundColor: '#F7F8F6',
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'disable',
      style: 'LIGHT',
    },
    SplashScreen: {
      launchShowDuration: 1500,
      backgroundColor: '#14503F',
      showSpinner: false,
    },
  },
};

export default config;
