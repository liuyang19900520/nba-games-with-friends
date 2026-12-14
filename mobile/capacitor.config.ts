import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.liuyang19900520.nbagames',
  appName: 'MVB&Kings',
  webDir: '../app/dist/h5',
  ios: {
    contentInset: 'automatic',
    backgroundColor: '#0B1220',
    preferredContentMode: 'mobile',
    scheme: 'MVBKings',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: true,
      backgroundColor: '#1D314A',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0B1220',
    },
  },
};

export default config;
