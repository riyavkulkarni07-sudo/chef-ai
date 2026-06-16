// app.config.js
// Fixes applied:
//  BUG-11: EAS projectId populated via `eas init`.
//  newArchEnabled kept FALSE. The current native module set (vision-camera,
//          expo-av, purchases) is validated against the legacy bridge for this
//          build. Flip to true only after re-testing all native modules on the
//          New Architecture. (Porcupine has been removed entirely.)
//  BUG-13: react-native-vision-camera plugin includes microphonePermissionText.
//          VisionCamera v4 requests microphone access. Without this, iOS shows
//          an empty string in the permission dialog — App Store rejection risk.
//  BUG-14: NSPhotoLibraryUsageDescription is a justification string.
//          Apple rejects apps whose usage descriptions say "we don't use this."
//  BUG-15: expo-av plugin added. Without it, the iOS audio session category
//          isn't configured — audio cuts when the screen locks during cooking.
//  STT-IOS: NSSpeechRecognitionUsageDescription added. Required for speech
//           recognition on iOS. Without it the app crashes before the permission
//           prompt can appear.
//  WAKE-WORD ENGINE: ./plugins/withWakeWord (Porcupine) REMOVED and replaced
//          with on-device ONNX inference via onnxruntime-react-native +
//          react-native-live-audio-stream. Models live in assets/models/:
//            melspectrogram.onnx, embedding_model.onnx, hey_chef.onnx
//          Metro bundles them via assetExts in metro.config.js.
//          WakeWordEngine.ts runs the full openWakeWord pipeline on-device.
//  ONNX-ANDROID: ./plugins/withOnnxRuntimeFix pins onnxruntime-android to a
//          fixed version. onnxruntime-react-native requests
//          "latest.integration@aar", which makes Gradle read maven-metadata.xml
//          and fail on the EAS build image (SAXNotRecognizedException). Pinning
//          the version skips that metadata lookup.
//  BILLING: com.android.vending.BILLING added to Android permissions (RevenueCat).
//  SDK35: Android compileSdkVersion bumped to 35.

module.exports = {
  expo: {
    owner: 'riyakulkarni',
    name:    'Solis',
    slug:    'chefai',
    version: '1.0.0',
    scheme:  'chefai',
    orientation: 'portrait',
    icon:    './assets/icon.png',
    userInterfaceStyle: 'dark',
    // Kept false — validated against the legacy bridge for the current native
    // module set. Porcupine has been removed; wake word now runs off-device.
    newArchEnabled: false,
    splash: {
      image:           './assets/splash.png',
      resizeMode:      'cover',
      backgroundColor: '#0a0a0a',
    },
    ios: {
      supportsTablet:   false,
      bundleIdentifier: 'com.chefai.app',
      buildNumber:      '1',
      infoPlist: {
        NSCameraUsageDescription:
          'Solis uses the camera to watch the pan and guide you in real time.',
        // Wake word detection now runs on-device via ONNX (openWakeWord).
        NSMicrophoneUsageDescription:
          'Solis listens for "Hey Chef" and your voice commands.',
        // BUG-14: justification string, not "we don't use this"
        NSPhotoLibraryUsageDescription:
          'Required for camera access on some iOS device configurations.',
        // STT-IOS: required for speech recognition on iOS.
        NSSpeechRecognitionUsageDescription:
          'Solis listens to your voice to answer cooking questions hands-free.',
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
        // Required for RevenueCat in-app purchases on Android.
        'com.android.vending.BILLING',
      ],
    },
    web: {
      bundler: 'metro',
      output:  'static',
      favicon: './assets/favicon.png',
    },
    plugins: [
      'expo-router',
      // expo-splash-screen configures splash behaviour (resizeMode etc.) in the
      // native layer. Absent in previous revision — added to match your config.
      'expo-splash-screen',
      'expo-secure-store',
      // BUG-15: expo-av plugin required for iOS audio session configuration.
      // Without it, audio ducks/cuts when the screen locks during a cooking session.
      'expo-av',
      // ONNX-ANDROID: pins onnxruntime-android to a fixed version so Gradle
      // fetches the AAR directly instead of resolving "latest.integration"
      // (which fails to parse maven-metadata.xml on the EAS build image).
      './plugins/withOnnxRuntimeFix',
      // NOTE: ./plugins/withWakeWord has been REMOVED. It was a Porcupine config
      // plugin that patched the native Android/iOS build for wake-word detection.
      // Porcupine is gone; keeping the plugin would cause `expo prebuild` to crash
      // because the referenced module no longer exists.
      [
        'expo-build-properties',
        {
          ios:     { deploymentTarget: '15.1' },
          // compileSdkVersion bumped to 35 to match your config.
          android: {
            compileSdkVersion: 35,
            targetSdkVersion: 34,
            // onnxruntime-react-native + react-native-live-audio-stream both
            // bundle native .so files that collide with React Native's own
            // libreactnative.so at packaging time ("More than one file with OS
            // independent path"). pickFirst tells Gradle to take the first copy
            // instead of failing the build. Idempotent — a no-op if there is no
            // actual collision. libc++_shared.so is included pre-emptively since
            // native ML libs commonly duplicate it too.
            packagingOptions: {
              pickFirst: [
                '**/libreactnative.so',
                '**/libc++_shared.so',
              ],
            },
          },
        },
      ],
      [
        'react-native-vision-camera',
        {
          cameraPermissionText:     'Solis uses the camera to watch the pan.',
          // BUG-13: microphonePermissionText — VisionCamera v4 requests mic access.
          microphonePermissionText: 'Solis uses the microphone for voice commands.',
        },
      ],
    ],
    experiments: { typedRoutes: true },
    extra: {
      eas: {
        projectId: '1accf450-1dc3-4e17-8ef8-a4526f199d28',
      },
    },
    assetBundlePatterns: [
      'assets/**',
      // ONNX wake-word models — must be included so EAS Build bundles them.
      'assets/models/*.onnx',
    ],
  },
};