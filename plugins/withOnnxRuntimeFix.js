// plugins/withOnnxRuntimeFix.js
//
// onnxruntime-react-native's android/build.gradle (line ~247) requests:
//   com.microsoft.onnxruntime:onnxruntime-android:latest.integration@aar
// The "latest.integration" dynamic version forces Gradle to read
// maven-metadata.xml to list every published version. On the EAS build
// image that parse fails with:
//   org.xml.sax.SAXNotRecognizedException: ...accessExternalSchema...
// Pinning to a fixed version makes Gradle fetch the AAR directly and skip
// the metadata lookup entirely, sidestepping the parser bug.
const { withProjectBuildGradle } = require('@expo/config-plugins');

const ORT_ANDROID_VERSION = '1.24.3'; // matches the onnxruntime-react-native npm version

const FORCE_BLOCK = `
// ── ONNX Runtime native version pin (added by withOnnxRuntimeFix) ──
allprojects {
    configurations.all {
        resolutionStrategy.eachDependency { details ->
            if (details.requested.group == 'com.microsoft.onnxruntime' &&
                details.requested.name.startsWith('onnxruntime-android')) {
                details.useVersion '${ORT_ANDROID_VERSION}'
                details.because 'Pin ONNX Runtime Android to avoid latest.integration metadata lookup'
            }
        }
    }
}
// ──────────────────────────────────────────────────────────────────
`;

module.exports = function withOnnxRuntimeFix(config) {
  return withProjectBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') {
      throw new Error('withOnnxRuntimeFix: root build.gradle is not Groovy; cannot patch.');
    }
    if (!cfg.modResults.contents.includes('withOnnxRuntimeFix')) {
      cfg.modResults.contents += FORCE_BLOCK;
    }
    return cfg;
  });
};