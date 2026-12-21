package com.audiostreammobile.bridge

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.text.TextUtils
import androidx.core.content.ContextCompat
import com.audiostreammobile.AudioStreamState
import com.audiostreammobile.DictationConfig
import com.audiostreammobile.accessibility.FlowAccessibilityService
import com.audiostreammobile.audio.RealtimeAudioService
import com.audiostreammobile.overlay.FloatingBubbleService
import com.audiostreammobile.stt.OfflineModelManager
import com.audiostreammobile.stt.OfflineModelType
import com.audiostreammobile.update.ApkUpdater
import com.facebook.react.bridge.Arguments
import kotlin.concurrent.thread
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.modules.core.DeviceEventManagerModule

class AudioStreamModule(private val reactCtx: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactCtx) {

    companion object {
        @Volatile
        private var activeContext: ReactApplicationContext? = null

        fun emitStatus(status: String, error: String?) {
            val ctx = activeContext ?: return
            if (!ctx.hasActiveReactInstance()) return
            val map = Arguments.createMap().apply {
                putString("status", status)
                if (error != null) putString("error", error)
            }
            ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("AudioStreamStatus", map)
        }

        fun emitDictation(text: String) {
            val ctx = activeContext ?: return
            if (!ctx.hasActiveReactInstance()) return
            val map = Arguments.createMap().apply {
                putString("text", text)
            }
            ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("AudioStreamDictation", map)
        }

        fun emitMicLevel(level: Float) {
            val ctx = activeContext ?: return
            if (!ctx.hasActiveReactInstance()) return
            val map = Arguments.createMap().apply {
                putDouble("level", level.toDouble())
            }
            ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("AudioStreamMicLevel", map)
        }

        fun emitSpeech(detected: Boolean) {
            val ctx = activeContext ?: return
            if (!ctx.hasActiveReactInstance()) return
            val map = Arguments.createMap().apply {
                putBoolean("detected", detected)
            }
            ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("AudioStreamSpeech", map)
        }

        fun emitTranscript(text: String, role: String, isFinal: Boolean, replace: Boolean = false) {
            val ctx = activeContext ?: return
            if (!ctx.hasActiveReactInstance()) return
            val map = Arguments.createMap().apply {
                putString("text", text)
                putString("role", role)
                putBoolean("isFinal", isFinal)
                putBoolean("replace", replace)
            }
            ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("AudioStreamTranscript", map)
        }

        fun emitWsEvent(direction: String, type: String) {
            val ctx = activeContext ?: return
            if (!ctx.hasActiveReactInstance()) return
            val map = Arguments.createMap().apply {
                putString("direction", direction)
                putString("type", type)
            }
            ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("AudioStreamWsEvent", map)
        }

        fun emitModelProgress(modelId: String, progress: Int, status: String) {
            val ctx = activeContext ?: return
            if (!ctx.hasActiveReactInstance()) return
            val map = Arguments.createMap().apply {
                putString("modelId", modelId)
                putInt("progress", progress)
                putString("status", status)
            }
            ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("AudioStreamModelProgress", map)
        }
    }

    init {
        activeContext = reactCtx
    }

    override fun getName(): String = "AudioStreamNative"

    @ReactMethod
    fun saveConfig(configMap: ReadableMap) {
        val config = DictationConfig(
            token = configMap.getString("token") ?: "",
            model = configMap.getString("model") ?: "gpt-realtime-2.1",
            mode = configMap.getString("mode") ?: "translate",
            transcriptionModel = configMap.getString("transcriptionModel") ?: "gpt-4o-transcribe",
            inputLanguage = configMap.getString("inputLanguage") ?: "auto",
            targetLanguage = configMap.getString("targetLanguage") ?: "English",
            sttEngine = if (configMap.hasKey("sttEngine")) configMap.getString("sttEngine") ?: "online" else "online",
            offlineModelId = if (configMap.hasKey("offlineModelId")) configMap.getString("offlineModelId") ?: "parakeet-en" else "parakeet-en",
            offlineThreads = if (configMap.hasKey("offlineThreads")) configMap.getInt("offlineThreads") else 4,
            offlineVadSilenceMs = if (configMap.hasKey("offlineVadSilenceMs")) configMap.getInt("offlineVadSilenceMs") else 500,
        )
        AudioStreamState.saveConfig(reactCtx, config)
    }

    @ReactMethod
    fun loadConfig(promise: Promise) {
        val cfg = AudioStreamState.loadConfig(reactCtx)
        val map = Arguments.createMap().apply {
            putString("token", cfg.token)
            putString("model", cfg.model)
            putString("mode", cfg.mode)
            putString("transcriptionModel", cfg.transcriptionModel)
            putString("inputLanguage", cfg.inputLanguage)
            putString("targetLanguage", cfg.targetLanguage)
            putString("sttEngine", cfg.sttEngine)
            putString("offlineModelId", cfg.offlineModelId)
            putInt("offlineThreads", cfg.offlineThreads)
            putInt("offlineVadSilenceMs", cfg.offlineVadSilenceMs)
        }
        promise.resolve(map)
    }

    @ReactMethod
    fun getPermissionStatus(promise: Promise) {
        val micGranted = ContextCompat.checkSelfPermission(
            reactCtx,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED
        val overlayGranted = Settings.canDrawOverlays(reactCtx)
        val a11yGranted = isAccessibilityServiceEnabled()
        val notificationsGranted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                reactCtx,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }

        val map = Arguments.createMap().apply {
            putBoolean("microphone", micGranted)
            putBoolean("notifications", notificationsGranted)
            putBoolean("overlay", overlayGranted)
            putBoolean("accessibility", a11yGranted)
        }
        promise.resolve(map)
    }

    @ReactMethod
    fun openOverlaySettings() {
        val intent = Intent(
            Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
            Uri.parse("package:${reactCtx.packageName}")
        ).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        reactCtx.startActivity(intent)
    }

    @ReactMethod
    fun openAccessibilitySettings() {
        val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        reactCtx.startActivity(intent)
    }

    @ReactMethod
    fun showFloatingOrb() {
        FloatingBubbleService.show(reactCtx)
    }

    @ReactMethod
    fun hideFloatingOrb() {
        FloatingBubbleService.hide(reactCtx)
    }

    @ReactMethod
    fun startDictation() {
        RealtimeAudioService.start(reactCtx)
    }

    @ReactMethod
    fun stopDictation() {
        RealtimeAudioService.stop(reactCtx)
    }

    @ReactMethod
    fun setMuted(muted: Boolean) {
        AudioStreamState.isMuted = muted
        if (muted) {
            AudioStreamState.currentRms = 0f
            emitMicLevel(0f)
        }
    }

    @ReactMethod
    fun cycleOfflineLanguage() {
        RealtimeAudioService.cycleLanguage(reactCtx)
    }

    @ReactMethod
    fun switchOfflineLanguage(langCode: String) {
        RealtimeAudioService.switchLanguage(reactCtx, langCode)
    }

    @ReactMethod
    fun copyToClipboard(text: String) {
        val cm = reactCtx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        cm.setPrimaryClip(ClipData.newPlainText("AudioStream Transcript", text))
    }

    @ReactMethod
    fun getOfflineModels(promise: Promise) {
        val list = Arguments.createArray()
        for (spec in OfflineModelManager.catalog) {
            val downloaded = OfflineModelManager.isModelDownloaded(reactCtx, spec.id)
            val sizeMb = if (downloaded) OfflineModelManager.getDownloadedSizeMb(reactCtx, spec.id) else 0.0
            val item = Arguments.createMap().apply {
                putString("id", spec.id)
                putString("name", spec.name)
                putString("language", spec.language)
                putString(
                    "type",
                    when (spec.type) {
                        OfflineModelType.AUTO_LID -> "auto_lid"
                        OfflineModelType.NEMO_TRANSDUCER -> "nemo_transducer"
                        OfflineModelType.NEMO_CTC -> "nemo_ctc"
                    }
                )
                putInt("approxSizeMb", spec.approxSizeMb)
                putBoolean("isDownloaded", downloaded)
                putDouble("downloadedSizeMb", sizeMb)
            }
            list.pushMap(item)
        }
        promise.resolve(list)
    }

    @ReactMethod
    fun downloadOfflineModel(modelId: String, promise: Promise) {
        thread(start = true, name = "OfflineModelDownload") {
            try {
                OfflineModelManager.downloadModel(reactCtx, modelId) { pct, statusText ->
                    emitModelProgress(modelId, pct, statusText)
                }
                promise.resolve(true)
            } catch (t: Throwable) {
                promise.reject("DOWNLOAD_ERROR", t.message ?: "Model download failed", t)
            }
        }
    }

    @ReactMethod
    fun deleteOfflineModel(modelId: String, promise: Promise) {
        val ok = OfflineModelManager.deleteModel(reactCtx, modelId)
        promise.resolve(ok)
    }

    @ReactMethod
    fun getAppVersion(promise: Promise) {
        try {
            promise.resolve(ApkUpdater.getAppVersion(reactCtx))
        } catch (t: Throwable) {
            promise.reject("VERSION_ERROR", t.message ?: "Failed to read app version", t)
        }
    }

    @ReactMethod
    fun enqueueApkDownload(
        url: String,
        fileName: String,
        title: String,
        description: String,
        promise: Promise
    ) {
        try {
            val id = ApkUpdater.enqueue(reactCtx, url, fileName, title, description)
            promise.resolve(id.toDouble())
        } catch (t: Throwable) {
            promise.reject("APK_ENQUEUE_ERROR", t.message ?: "Failed to enqueue APK download", t)
        }
    }

    @ReactMethod
    fun queryApkDownload(downloadId: Double, promise: Promise) {
        try {
            promise.resolve(ApkUpdater.query(reactCtx, downloadId.toLong()))
        } catch (t: Throwable) {
            promise.reject("APK_QUERY_ERROR", t.message ?: "Failed to query APK download", t)
        }
    }

    @ReactMethod
    fun cancelApkDownload(downloadId: Double, promise: Promise) {
        try {
            promise.resolve(ApkUpdater.cancel(reactCtx, downloadId.toLong()))
        } catch (t: Throwable) {
            promise.reject("APK_CANCEL_ERROR", t.message ?: "Failed to cancel APK download", t)
        }
    }

    @ReactMethod
    fun installDownloadedApk(downloadId: Double, promise: Promise) {
        try {
            promise.resolve(ApkUpdater.install(reactCtx, downloadId.toLong()))
        } catch (t: Throwable) {
            promise.reject("APK_INSTALL_ERROR", t.message ?: "Failed to launch APK installer", t)
        }
    }

    @ReactMethod
    fun canInstallPackages(promise: Promise) {
        promise.resolve(ApkUpdater.canInstallPackages(reactCtx))
    }

    @ReactMethod
    fun openInstallPermissionSettings(promise: Promise) {
        try {
            ApkUpdater.openInstallPermissionSettings(reactCtx)
            promise.resolve(true)
        } catch (t: Throwable) {
            promise.reject("INSTALL_PERM_ERROR", t.message ?: "Failed to open install settings", t)
        }
    }

    @ReactMethod
    fun saveApkUpdateJob(json: String?, promise: Promise) {
        ApkUpdater.saveJobJson(reactCtx, json)
        promise.resolve(true)
    }

    @ReactMethod
    fun loadApkUpdateJob(promise: Promise) {
        promise.resolve(ApkUpdater.loadJobJson(reactCtx))
    }

    @ReactMethod
    fun addListener(eventName: String) {
        // Required for RN NativeEventEmitter
    }

    @ReactMethod
    fun removeListeners(count: Int) {
        // Required for RN NativeEventEmitter
    }

    private fun isAccessibilityServiceEnabled(): Boolean {
        val expected = ComponentName(reactCtx, FlowAccessibilityService::class.java)
        val enabledServices = Settings.Secure.getString(
            reactCtx.contentResolver,
            Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
        ) ?: return false

        val splitter = TextUtils.SimpleStringSplitter(':')
        splitter.setString(enabledServices)
        while (splitter.hasNext()) {
            val component = ComponentName.unflattenFromString(splitter.next())
            if (component == expected) return true
        }
        return false
    }
}
