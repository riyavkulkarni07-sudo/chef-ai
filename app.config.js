// app.config.js

module.exports = ({ config }) => ({
  ...config,

  name: 'ChefAI',
  slug: 'chefai',
  version: '1.0.0',
  orientation: 'portrait',
  userInterfaceStyle: 'dark',

  icon: './assets/icon.png',
  splash: {
    image: './assets/splash.png',
    resizeMode: 'contain',
    backgroundColor: '#0f0f0f',
  },

  assetBundlePatterns: [
    'assets/**/*',
  ],

  ios: {
    bundleIdentifier: 'com.chefai.app',
    buildNumber: '1',
    supportsTablet: false,
    infoPlist: {
      NSCameraUsageDescription:
        'ChefAI watches your food through the camera to give you real-time cooking guidance.',
      NSMicrophoneUsageDescription:
        'ChefAI answers your questions while you cook by tapping the microphone icon.',
      NSPhotoLibraryUsageDescription:
        'ChefAI does not access your photo library.',
      UIBackgroundModes: ['audio'],
    },
    appStoreUrl: 'https://apps.apple.com/app/chefai/id0000000000',
  },

  android: {
    package: 'com.chefai.app',
    versionCode: 1,
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      backgroundColor: '#1a0800',
    },
    permissions: [
      'CAMERA',
      'RECORD_AUDIO',
      'VIBRATE',
      'FOREGROUND_SERVICE',
      'FOREGROUND_SERVICE_MEDIA_PLAYBACK',
    ],
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.chefai.app',
  },

  scheme: 'chefai',
  web: {
    bundler: 'metro',
  },

  plugins: [
    'expo-router',

    [
      'expo-build-properties',
      {
        android: {
          minSdkVersion: 26,
          kotlinVersion: '1.9.25',
        },
        ios: {
          deploymentTarget: '15.1',
        },
      },
    ],

    [
      'react-native-vision-camera',
      {
        cameraPermissionText:
          'ChefAI watches your food through the camera to give you real-time cooking guidance.',
        enableMicrophonePermission: false,
        enableCodeScanner: false,
      },
    ],

    [
      'expo-av',
      {
        microphonePermission:
          'ChefAI listens for "Hey Chef" so you can ask questions hands-free while cooking.',
      },
    ],

    'expo-secure-store',
    'expo-file-system',

    [
      'expo-splash-screen',
      {
        backgroundColor: '#0f0f0f',
        image: './assets/splash.png',
        imageWidth: 200,
      },
    ],
  ],

  extra: {
    eas: {
      projectId: '1accf450-1dc3-4e17-8ef8-a4526f199d28',
    },
  },
});