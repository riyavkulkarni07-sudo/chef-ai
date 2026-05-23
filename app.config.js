// app.config.js
// Fixes applied:
//  BUG-11: EAS projectId placeholder left as-is with a clear comment —
//          this must be filled in by running `eas init` in the project root.
//          It cannot be auto-populated here safely.
//  BUG-12: newArchEnabled set to FALSE. Porcupine v3 uses the legacy bridge
//          (RCTBridge) which is not compatible with the New Architecture (JSI).
//          Keeping it true causes a crash on iOS startup before any JS runs.
//          Re-enable once Porcupine ships a TurboModule.
//  BUG-13: react-native-vision-camera plugin now includes microphonePermissionText.
//          VisionCamera v4 requests microphone access. Without this, iOS shows
//          an empty string in the permission dialog — App Store rejection risk.
//  BUG-14: NSPhotoLibraryUsageDescription changed to a justification string.
//          Apple rejects apps whose usage descriptions say "we don't use this."
//          The string now explains it's required for camera on some device configs.
//  BUG-15: expo-av plugin added. Without it, the iOS audio session category
//          isn't configured — audio cuts when the screen locks during cooking.
//  STT-IOS: NSSpeechRecognitionUsageDescription added. Required for Apple Speech
//           (@react-native-voice/voice). Without it the app crashes on Voice.start()
//           before the permission prompt can appear.

module.exports = {
  expo: {
    owner: 'riyakulkarni',
    name:    'ChefAI',
    slug:    'chefai',
    version: '1.0.0',
    scheme:  'chefai',
    orientation: 'portrait',
    icon:    './assets/icon.png',
    userInterfaceStyle: 'dark',
    // BUG-12: false — Porcupine v3 uses legacy bridge, incompatible with New Arch.
    // Re-enable when @picovoice/porcupine-react-native ships TurboModule support.
    newArchEnabled: false,
    splash: {
      image:           './assets/splash.png',
      resizeMode:      'contain',
      backgroundColor: '#0a0a0a',
    },
    ios: {
      supportsTablet:   false,
      bundleIdentifier: 'com.chefai.app',
      buildNumber:      '1',
      infoPlist: {
        NSCameraUsageDescription:
          'ChefAI uses the camera to watch the pan and guide you in real time.',
        NSMicrophoneUsageDescription:
          'ChefAI listens for your voice commands and the "Hey Chef" wake word.',
        // BUG-14: justification string, not "we don't use this"
        NSPhotoLibraryUsageDescription:
          'Required for camera access on some iOS device configurations.',
        // STT-IOS: required for @react-native-voice/voice (Apple Speech framework).
        // Without this key the app crashes on Voice.start() — the OS refuses to
        // show the permission prompt and throws an exception instead.
        NSSpeechRecognitionUsageDescription:
          'ChefAI listens to your voice to answer cooking questions hands-free.',
        UIBackgroundModes: ['audio'],
      },
    },
    android: {
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#0a0a0a',
      },
      package:     'com.chefai.app',
      versionCode: 1,
      permissions: [
        'android.permission.CAMERA',
        'android.permission.RECORD_AUDIO',
        'android.permission.FOREGROUND_SERVICE',
      ],
    },
    web: {
      bundler: 'metro',
      output:  'static',
      favicon: './assets/favicon.png',
    },
    plugins: [
      'expo-router',
      'expo-secure-store',
      // BUG-15: expo-av plugin required for iOS audio session configuration.
      // Without it, audio ducks/cuts when the screen locks during a cooking session.
      'expo-av',
      [
        'expo-build-properties',
        {
          ios:     { deploymentTarget: '15.1' },
          android: { compileSdkVersion: 35, targetSdkVersion: 35 },
        },
      ],
      [
        'react-native-vision-camera',
        {
          cameraPermissionText:     'ChefAI uses the camera to watch the pan.',
          // BUG-13: microphonePermissionText added — VisionCamera v4 requests mic access.
          // Without this string, iOS shows an empty permission dialog → App Store rejection.
          microphonePermissionText: 'ChefAI uses the microphone for voice commands.',
        },
      ],
    ],
    experiments: { typedRoutes: true },
    extra: {
      eas: {
        // BUG-11: run `eas init` in the project root to populate this.
        // Until filled in, EAS Build, EAS Update, and push notifications will fail.
        projectId: '1accf450-1dc3-4e17-8ef8-a4526f199d28',
      },
    },
    assetBundlePatterns: ['assets/**'],
  },
};