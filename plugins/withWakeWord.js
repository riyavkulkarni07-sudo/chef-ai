// plugins/withWakeWord.js
// Expo config plugin for the OpenWakeWord Android native module.
//
// What this does during `eas build`:
//   1. Adds ONNX Runtime dependency to android/app/build.gradle
//   2. Writes WakeWordModule.kt — the core native module
//   3. Writes WakeWordPackage.kt — registers it with React Native
//   4. Modifies MainApplication.kt to include the package
//   5. Copies the three .onnx model files into the APK assets
//
// The plugin runs at build time — you never edit the generated Android
// files directly. Change this file and rebuild.

const {
  withAppBuildGradle,
  withMainApplication,
  withDangerousMod,
} = require('@expo/config-plugins');
const fs   = require('fs');
const path = require('path');

// ─── Step 1: Add ONNX Runtime to build.gradle ─────────────────────────────────

function addOnnxDependency(config) {
  return withAppBuildGradle(config, (mod) => {
    const gradle = mod.modResults.contents;
    const dep    = "    implementation 'com.microsoft.onnxruntime:onnxruntime-android:1.17.3'";

    if (!gradle.includes('onnxruntime-android')) {
      mod.modResults.contents = gradle.replace(
        /dependencies\s*\{/,
        `dependencies {\n${dep}`
      );
    }
    return mod;
  });
}

// ─── Step 2: Write Kotlin source files ────────────────────────────────────────

const WAKE_WORD_MODULE_KT = `package com.chefai.app

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.util.Log
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.File
import java.io.FileOutputStream
import java.nio.FloatBuffer
import java.nio.ShortBuffer
import kotlin.math.abs

/**
 * WakeWordModule — OpenWakeWord "Hey Chef" detector.
 *
 * Pipeline:
 *   AudioRecord (16kHz PCM) → mel spectrogram (ONNX) → embedding (ONNX)
 *   → wake word classifier (hey_chef.onnx) → confidence score
 *   If score > threshold → emit WAKE_WORD_DETECTED event to React Native
 *
 * All inference runs on a dedicated background thread. The module
 * never blocks the JS thread or the UI thread.
 */
class WakeWordModule(private val reactContext: ReactApplicationContext)
    : ReactContextBaseJavaModule(reactContext) {

    override fun getName() = "WakeWordModule"

    companion object {
        private const val TAG             = "WakeWordModule"
        private const val SAMPLE_RATE     = 16000
        private const val FRAME_SIZE      = 1280   // 80ms at 16kHz
        private const val WINDOW_FRAMES   = 8      // 640ms window for embedding
        private const val EVENT_NAME      = "WAKE_WORD_DETECTED"
        private const val SMOOTHING_WINDOW = 3     // average last N scores
    }

    private var ortEnv: OrtEnvironment?  = null
    private var melSession: OrtSession?  = null
    private var embSession: OrtSession?  = null
    private var wkwSession: OrtSession?  = null

    private var audioRecord: AudioRecord? = null
    private var listenerThread: Thread?   = null
    @Volatile private var isActive = false
    private var threshold = 0.5f

    // Ring buffer holding the last WINDOW_FRAMES audio frames
    private val audioBuffer = ArrayDeque<ShortArray>()
    // Smoothing buffer — average last N confidence scores
    private val scoreBuffer = ArrayDeque<Float>(SMOOTHING_WINDOW)

    // ── Module lifecycle ──────────────────────────────────────────────────────

    @ReactMethod
    fun startListening(threshold: Double, promise: Promise) {
        if (isActive) { promise.resolve(null); return }
        this.threshold = threshold.toFloat()
        try {
            initSessions()
            startAudioRecord()
            promise.resolve(null)
            Log.i(TAG, "Wake word listener started (threshold=\${this.threshold})")
        } catch (e: Exception) {
            Log.e(TAG, "startListening failed: \${e.message}")
            promise.reject("WAKE_WORD_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun stopListening(promise: Promise) {
        isActive = false
        listenerThread?.join(2000)
        listenerThread = null
        audioRecord?.stop()
        audioRecord?.release()
        audioRecord = null
        audioBuffer.clear()
        scoreBuffer.clear()
        Log.i(TAG, "Wake word listener stopped")
        promise.resolve(null)
    }

    @ReactMethod
    fun isListening(promise: Promise) {
        promise.resolve(isActive)
    }

    // Required for NativeEventEmitter on Android
    @ReactMethod fun addListener(eventName: String) {}
    @ReactMethod fun removeListeners(count: Int) {}

    // ── Session initialisation ────────────────────────────────────────────────

    private fun initSessions() {
        ortEnv = OrtEnvironment.getEnvironment()
        melSession = loadSession("melspectrogram.onnx")
        embSession = loadSession("embedding_model.onnx")
        wkwSession = loadSession("hey_chef.onnx")
    }

    private fun loadSession(modelFileName: String): OrtSession {
        val outFile = File(reactContext.cacheDir, modelFileName)
        if (!outFile.exists()) {
            // Copy from APK assets on first run
            reactContext.assets.open("models/\$modelFileName").use { input ->
                FileOutputStream(outFile).use { output -> input.copyTo(output) }
            }
        }
        return ortEnv!!.createSession(outFile.absolutePath)
    }

    // ── Audio capture loop ────────────────────────────────────────────────────

    private fun startAudioRecord() {
        val minBuf = AudioRecord.getMinBufferSize(
            SAMPLE_RATE,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT
        )
        val bufSize = maxOf(minBuf, FRAME_SIZE * 4)

        audioRecord = AudioRecord(
            MediaRecorder.AudioSource.MIC,
            SAMPLE_RATE,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
            bufSize
        )
        audioRecord!!.startRecording()
        isActive = true

        listenerThread = Thread {
            val frame = ShortArray(FRAME_SIZE)
            while (isActive) {
                val read = audioRecord?.read(frame, 0, FRAME_SIZE) ?: break
                if (read <= 0) continue
                processFrame(frame.copyOf())
            }
        }.apply { name = "WakeWordThread"; isDaemon = true; start() }
    }

    // ── Inference pipeline ────────────────────────────────────────────────────

    private fun processFrame(frame: ShortArray) {
        // Accumulate frames into ring buffer
        audioBuffer.addLast(frame)
        if (audioBuffer.size > WINDOW_FRAMES) audioBuffer.removeFirst()
        if (audioBuffer.size < WINDOW_FRAMES) return  // need full window

        try {
            val score = runInference()
            scoreBuffer.addLast(score)
            if (scoreBuffer.size > SMOOTHING_WINDOW) scoreBuffer.removeFirst()

            val smoothed = scoreBuffer.average().toFloat()
            if (smoothed >= threshold) {
                Log.d(TAG, "Wake word detected (score=\${"%.3f".format(smoothed)})")
                emitEvent()
                // Brief cooldown — clear buffers to prevent repeated triggers
                audioBuffer.clear()
                scoreBuffer.clear()
                Thread.sleep(1500)
            }
        } catch (e: Exception) {
            Log.w(TAG, "Inference error: \${e.message}")
        }
    }

    private fun runInference(): Float {
        val env = ortEnv ?: return 0f

        // Flatten window frames into a single float array (normalised to -1..1)
        val flatSize = FRAME_SIZE * WINDOW_FRAMES
        val flat = FloatArray(flatSize)
        audioBuffer.forEachIndexed { fi, frame ->
            frame.forEachIndexed { si, sample ->
                flat[fi * FRAME_SIZE + si] = sample / 32768.0f
            }
        }

        // Step 1: mel spectrogram
        val melInput  = OnnxTensor.createTensor(env, FloatBuffer.wrap(flat), longArrayOf(1, flatSize.toLong()))
        val melOutput = melSession!!.run(mapOf(melSession!!.inputNames.first() to melInput))
        val melData   = (melOutput.first().value as Array<*>)

        // Step 2: embedding
        val embInput  = OnnxTensor.createTensor(env, melData, melSession!!.outputInfo.values.first().info.shape)
        val embOutput = embSession!!.run(mapOf(embSession!!.inputNames.first() to embInput))
        val embData   = (embOutput.first().value as Array<*>)

        // Step 3: wake word classifier
        val wkwInput  = OnnxTensor.createTensor(env, embData, embSession!!.outputInfo.values.first().info.shape)
        val wkwOutput = wkwSession!!.run(mapOf(wkwSession!!.inputNames.first() to wkwInput))
        val score     = ((wkwOutput.first().value as Array<*>)[0] as FloatArray)[0]

        melInput.close(); melOutput.close()
        embInput.close(); embOutput.close()
        wkwInput.close(); wkwOutput.close()

        return score
    }

    // ── Event emission ────────────────────────────────────────────────────────

    private fun emitEvent() {
        reactContext
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit(EVENT_NAME, null)
    }

    override fun onCatalystInstanceDestroy() {
        isActive = false
        audioRecord?.stop()
        audioRecord?.release()
        melSession?.close()
        embSession?.close()
        wkwSession?.close()
        ortEnv?.close()
    }
}
`;

const WAKE_WORD_PACKAGE_KT = `package com.chefai.app

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class WakeWordPackage : ReactPackage {
    override fun createNativeModules(ctx: ReactApplicationContext): List<NativeModule> =
        listOf(WakeWordModule(ctx))
    override fun createViewManagers(ctx: ReactApplicationContext): List<ViewManager<*, *>> =
        emptyList()
}
`;

function writeKotlinFiles(config) {
  return withDangerousMod(config, [
    'android',
    async (mod) => {
      const root    = mod.modRequest.platformProjectRoot;
      const pkgPath = path.join(root, 'app', 'src', 'main', 'java', 'com', 'chefai', 'app');

      fs.mkdirSync(pkgPath, { recursive: true });

      fs.writeFileSync(path.join(pkgPath, 'WakeWordModule.kt'), WAKE_WORD_MODULE_KT);
      fs.writeFileSync(path.join(pkgPath, 'WakeWordPackage.kt'), WAKE_WORD_PACKAGE_KT);

      // Copy ONNX model assets into the Android assets folder
      const modelsOut = path.join(root, 'app', 'src', 'main', 'assets', 'models');
      fs.mkdirSync(modelsOut, { recursive: true });

      const projectRoot = mod.modRequest.projectRoot;
      const modelsSrc   = path.join(projectRoot, 'assets', 'models');

      for (const fname of ['hey_chef.onnx', 'melspectrogram.onnx', 'embedding_model.onnx']) {
        const src = path.join(modelsSrc, fname);
        const dst = path.join(modelsOut, fname);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, dst);
          console.log(`[withWakeWord] Copied ${fname} → android assets`);
        } else {
          console.warn(`[withWakeWord] WARNING: ${src} not found — wake word will not work`);
        }
      }

      return mod;
    },
  ]);
}

// ─── Step 3: Register WakeWordPackage in MainApplication ─────────────────────

function registerPackage(config) {
  return withMainApplication(config, (mod) => {
    const src = mod.modResults.contents;

    // Add import if not already there
    if (!src.includes('WakeWordPackage')) {
      mod.modResults.contents = src
        // Add import after the last import line
        .replace(
          /(import com\.facebook\.react\.ReactApplication)/,
          `import com.chefai.app.WakeWordPackage\n$1`
        )
        // Add package to the list
        .replace(
          /packages\.add\(PackageList\(this\)\.packages\)/,
          `packages.add(PackageList(this).packages)\n        packages.add(WakeWordPackage())`
        );
    }

    return mod;
  });
}

// ─── Compose all steps ────────────────────────────────────────────────────────

module.exports = function withWakeWord(config) {
  config = addOnnxDependency(config);
  config = writeKotlinFiles(config);
  config = registerPackage(config);
  return config;
};