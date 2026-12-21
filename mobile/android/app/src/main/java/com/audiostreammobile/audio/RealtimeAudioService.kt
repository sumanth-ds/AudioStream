package com.audiostreammobile.audio

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.media.audiofx.NoiseSuppressor
import android.os.Build
import android.os.IBinder
import android.util.Base64
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.audiostreammobile.AudioStreamState
import com.audiostreammobile.DictationConfig
import com.audiostreammobile.accessibility.FlowAccessibilityService
import com.audiostreammobile.bridge.AudioStreamModule
import com.audiostreammobile.overlay.FloatingBubbleService
import com.audiostreammobile.stt.OfflineModelManager
import com.audiostreammobile.stt.OfflineSherpaEngine
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import kotlin.math.sqrt

class RealtimeAudioService : Service() {

    companion object {
        private const val CHANNEL_ID = "audiostream_dictation"
        private const val NOTIFICATION_ID = 4102
        private const val ACTION_START = "com.audiostreammobile.audio.START"
        private const val ACTION_STOP = "com.audiostreammobile.audio.STOP"
        private const val ACTION_TOGGLE_MIC = "com.audiostreammobile.audio.TOGGLE_MIC"
        private const val ACTION_CYCLE_LANG = "com.audiostreammobile.audio.CYCLE_LANG"
        private const val ACTION_SWITCH_LANG = "com.audiostreammobile.audio.SWITCH_LANG"
        private const val EXTRA_LANG = "lang"
        private const val SAMPLE_RATE = 24000

        fun start(context: Context) {
            val intent = Intent(context, RealtimeAudioService::class.java).apply {
                action = ACTION_START
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }

        fun stop(context: Context) {
            val intent = Intent(context, RealtimeAudioService::class.java).apply {
                action = ACTION_STOP
            }
            context.startService(intent)
        }

        fun toggleRecording(context: Context) {
            val intent = Intent(context, RealtimeAudioService::class.java).apply {
                action = ACTION_TOGGLE_MIC
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }

        fun cycleLanguage(context: Context) {
            val intent = Intent(context, RealtimeAudioService::class.java).apply {
                action = ACTION_CYCLE_LANG
            }
            context.startService(intent)
        }

        fun switchLanguage(context: Context, langCode: String) {
            val intent = Intent(context, RealtimeAudioService::class.java).apply {
                action = ACTION_SWITCH_LANG
                putExtra(EXTRA_LANG, langCode)
            }
            context.startService(intent)
        }
    }

    private val okHttpClient = OkHttpClient.Builder()
        .pingInterval(20, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .build()

    private var webSocket: WebSocket? = null
    private var offlineEngine: OfflineSherpaEngine? = null
    private var audioRecord: AudioRecord? = null
    private var noiseSuppressor: NoiseSuppressor? = null
    private var captureThread: Thread? = null

    private fun isSessionActive(): Boolean = webSocket != null || offlineEngine != null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> {
                if (isSessionActive() && !AudioStreamState.isRecording) {
                    resumeMic()
                } else {
                    startSession()
                }
            }
            ACTION_STOP -> stopSession()
            ACTION_TOGGLE_MIC -> {
                if (!isSessionActive()) {
                    startSession()
                } else if (AudioStreamState.isRecording) {
                    pauseMic()
                } else {
                    resumeMic()
                }
            }
            ACTION_CYCLE_LANG -> handleCycleLanguage()
            ACTION_SWITCH_LANG -> {
                val lang = intent.getStringExtra(EXTRA_LANG) ?: ""
                handleSwitchLanguage(lang)
            }
        }
        return START_NOT_STICKY
    }

    private fun handleCycleLanguage() {
        val targets = OfflineModelManager.getDownloadedAutoTargets(this)
        if (targets.size < 2) return
        val keys = targets.keys.toList()
        val current = (offlineEngine?.getActiveLanguage() ?: AudioStreamState.activeLangCode).lowercase()
        val idx = keys.indexOf(current)
        val nextLang = keys[(idx + 1) % keys.size]
        handleSwitchLanguage(nextLang)
    }

    private fun handleSwitchLanguage(langCode: String) {
        val targets = OfflineModelManager.getDownloadedAutoTargets(this)
        val spec = targets[langCode.lowercase()] ?: return
        val lang = spec.language.lowercase()
        AudioStreamState.activeLangCode = lang.uppercase()
        val currentCfg = AudioStreamState.loadConfig(this)
        if (currentCfg.offlineModelId != "auto-indic-lid") {
            AudioStreamState.saveConfig(this, currentCfg.copy(offlineModelId = spec.id))
        }
        offlineEngine?.switchToLanguage(lang)
        AudioStreamModule.emitWsEvent("in", "language.detected:${lang.uppercase()}")
        FloatingBubbleService.refreshState(this)
    }

    override fun onDestroy() {
        super.onDestroy()
        stopSession()
    }

    private fun startSession() {
        if (isSessionActive()) return

        val config = AudioStreamState.loadConfig(this)
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
            != PackageManager.PERMISSION_GRANTED
        ) {
            AudioStreamModule.emitStatus("error", "Microphone permission not granted.")
            stopSelf()
            return
        }

        if (config.sttEngine == "offline") {
            startOfflineSession(config)
            return
        }

        if (config.token.isBlank()) {
            AudioStreamModule.emitStatus("error", "Missing JWT token. Open AudioStream Settings.")
            stopSelf()
            return
        }

        ensureNotificationChannel()
        startForeground(NOTIFICATION_ID, buildNotification("Listening & streaming..."))

        AudioStreamState.isRecording = true
        AudioStreamState.isMuted = false
        FloatingBubbleService.refreshState(this)
        AudioStreamModule.emitStatus("connecting", null)

        val encodedModel = URLEncoder.encode(config.model, "UTF-8")
        val url = "wss://api.openai.com/v1/realtime?model=$encodedModel"
        val request = Request.Builder()
            .url(url)
            .addHeader("Authorization", "Bearer ${config.token}")
            .build()

        webSocket = okHttpClient.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(ws: WebSocket, response: Response) {
                AudioStreamModule.emitStatus("connected", null)
                startAudioCapture(ws = ws, engine = null, sampleRate = SAMPLE_RATE)
            }

            override fun onMessage(ws: WebSocket, text: String) {
                handleServerMessage(ws, text)
            }

            override fun onFailure(ws: WebSocket, t: Throwable, response: Response?) {
                val msg = t.message ?: "WebSocket connection failed"
                AudioStreamModule.emitStatus("error", msg)
                stopSession()
            }

            override fun onClosed(ws: WebSocket, code: Int, reason: String) {
                if (webSocket != null) {
                    stopSession()
                }
            }
        })
    }

    private fun startOfflineSession(config: DictationConfig) {
        ensureNotificationChannel()
        startForeground(NOTIFICATION_ID, buildNotification("Loading offline STT (${config.offlineModelId})..."))

        AudioStreamState.isRecording = true
        AudioStreamState.isMuted = false
        FloatingBubbleService.refreshState(this)
        AudioStreamModule.emitStatus("connecting", null)

        val engine = OfflineSherpaEngine(
            context = this,
            modelId = config.offlineModelId,
            numThreads = config.offlineThreads,
            vadSilenceMs = config.offlineVadSilenceMs,
            onSpeechState = { detected ->
                AudioStreamModule.emitSpeech(detected)
            },
            onTranscript = { text ->
                AudioStreamModule.emitTranscript(text, "user", true)
                FlowAccessibilityService.instance?.injectText(text)
                AudioStreamModule.emitDictation(text)
            },
            onError = { msg ->
                AudioStreamModule.emitStatus("error", msg)
                stopSession()
            },
            onLanguageDetected = { lang ->
                val upper = lang.uppercase()
                AudioStreamState.activeLangCode = upper
                AudioStreamModule.emitWsEvent("in", "language.detected:$upper")
                FloatingBubbleService.refreshState(this)
                if (offlineEngine != null) {
                    val mgr = getSystemService(NotificationManager::class.java)
                    mgr.notify(NOTIFICATION_ID, buildNotification("Offline STT (${upper})"))
                }
            },
        )
        offlineEngine = engine

        thread(start = true, name = "OfflineSttInit") {
            val ready = engine.initialize()
            if (!ready || offlineEngine !== engine) {
                if (offlineEngine === engine) {
                    stopSession()
                }
                return@thread
            }

            val mgr = getSystemService(NotificationManager::class.java)
            mgr.notify(NOTIFICATION_ID, buildNotification("Offline STT Listening (${config.offlineModelId})"))
            AudioStreamModule.emitStatus("connected", null)
            startAudioCapture(ws = null, engine = engine, sampleRate = OfflineSherpaEngine.SAMPLE_RATE)
        }
    }

    private fun handleServerMessage(ws: WebSocket, raw: String) {
        try {
            val json = JSONObject(raw)
            val eventType = json.optString("type")
            if (eventType.isNotEmpty() && eventType != "response.audio.delta") {
                AudioStreamModule.emitWsEvent("in", eventType)
            }
            when (eventType) {
                "session.created" -> sendSessionUpdate(ws)
                "input_audio_buffer.speech_started" -> AudioStreamModule.emitSpeech(true)
                "input_audio_buffer.speech_stopped" -> AudioStreamModule.emitSpeech(false)
                "conversation.item.input_audio_transcription.completed" -> {
                    val cfg = AudioStreamState.loadConfig(this)
                    val transcript = json.optString("transcript", "").trim()
                    if (transcript.isNotEmpty()) {
                        AudioStreamModule.emitTranscript(transcript, "user", true)
                        if (cfg.mode == "transcription") {
                            FlowAccessibilityService.instance?.injectText(transcript)
                            AudioStreamModule.emitDictation(transcript)
                        }
                    }
                }
                "response.output_text.delta", "response.text.delta", "response.audio_transcript.delta" -> {
                    val delta = json.optString("delta", "")
                    if (delta.isNotEmpty()) {
                        AudioStreamModule.emitTranscript(delta, "assistant", false)
                    }
                }
                "response.output_text.done", "response.text.done", "response.audio_transcript.done" -> {
                    val cfg = AudioStreamState.loadConfig(this)
                    val text = json.optString("text", "").ifBlank {
                        json.optString("transcript", "")
                    }.trim()
                    if (text.isNotEmpty()) {
                        AudioStreamModule.emitTranscript(text, "assistant", true)
                        if (cfg.mode == "translate" || cfg.mode == "assistant") {
                            FlowAccessibilityService.instance?.injectText(text)
                            AudioStreamModule.emitDictation(text)
                        }
                    }
                }
                "error" -> {
                    val errMsg = json.optJSONObject("error")?.optString("message")
                        ?: "Realtime API error"
                    AudioStreamModule.emitStatus("error", errMsg)
                }
            }
        } catch (_: Exception) {
        }
    }

    private fun sendSessionUpdate(ws: WebSocket) {
        val cfg = AudioStreamState.loadConfig(this)
        val createResponse = cfg.mode == "translate" || cfg.mode == "assistant"

        val transcription = JSONObject().apply {
            put("model", cfg.transcriptionModel)
            if (cfg.inputLanguage != "auto") {
                put("language", cfg.inputLanguage)
            }
        }

        val inputObj = JSONObject().apply {
            put("format", JSONObject().apply {
                put("type", "audio/pcm")
                put("rate", SAMPLE_RATE)
            })
            put("transcription", transcription)
            put("turn_detection", JSONObject().apply {
                put("type", "server_vad")
                put("threshold", 0.5)
                put("prefix_padding_ms", 300)
                put("silence_duration_ms", 500)
                put("create_response", createResponse)
            })
        }

        val sessionObj = JSONObject().apply {
            put("type", "realtime")
            put("output_modalities", JSONArray().apply { put("text") })
            put("audio", JSONObject().apply {
                put("input", inputObj)
            })
            if (cfg.mode == "translate") {
                put(
                    "instructions",
                    "You are a real-time translator. Listen to the user's speech in any language and output ONLY the accurate ${cfg.targetLanguage} translation. Do not answer questions, add commentary, or repeat the original text."
                )
            } else if (cfg.mode == "assistant") {
                put(
                    "instructions",
                    "You are a helpful, concise real-time assistant. Respond clearly and directly to the user."
                )
            }
        }

        val payload = JSONObject().apply {
            put("type", "session.update")
            put("session", sessionObj)
        }
        ws.send(payload.toString())
        AudioStreamModule.emitWsEvent("out", "session.update")
    }

    private fun startAudioCapture(
        ws: WebSocket?,
        engine: OfflineSherpaEngine?,
        sampleRate: Int,
    ) {
        val minBuf = AudioRecord.getMinBufferSize(
            sampleRate,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT
        )
        val bufferSize = maxOf(minBuf, sampleRate / 5 * 2) // ~200ms

        val audioSource = if (engine != null) {
            MediaRecorder.AudioSource.MIC
        } else {
            MediaRecorder.AudioSource.VOICE_RECOGNITION
        }
        val recorder = AudioRecord(
            audioSource,
            sampleRate,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
            bufferSize
        )
        audioRecord = recorder
        recorder.startRecording()

        captureThread = thread(start = true, name = "AudioStreamCapture") {
            // 40ms chunk in offline mode for low VAD latency, 100ms in online mode
            val chunkSamples = if (engine != null) sampleRate / 25 else sampleRate / 10
            val chunkBytes = ByteArray(chunkSamples * 2)
            while (AudioStreamState.isRecording) {
                val read = recorder.read(chunkBytes, 0, chunkBytes.size)
                if (read > 0) {
                    if (AudioStreamState.isMuted) {
                        AudioStreamState.currentRms = 0f
                        AudioStreamModule.emitMicLevel(0f)
                        continue
                    }
                    val rms = computeRms(chunkBytes, read)
                    AudioStreamState.currentRms = rms
                    AudioStreamModule.emitMicLevel(rms)
                    if (engine != null) {
                        engine.processPcm16(chunkBytes, read)
                    } else if (ws != null) {
                        val encoded = Base64.encodeToString(chunkBytes, 0, read, Base64.NO_WRAP)
                        val frame = JSONObject().apply {
                            put("type", "input_audio_buffer.append")
                            put("audio", encoded)
                        }
                        ws.send(frame.toString())
                    }
                }
            }
        }
    }

    private fun computeRms(bytes: ByteArray, length: Int): Float {
        var sumSq = 0.0
        var samples = 0
        var i = 0
        while (i + 1 < length) {
            val sample = ((bytes[i + 1].toInt() shl 8) or (bytes[i].toInt() and 0xff)).toShort()
            val norm = sample / 32768.0
            sumSq += norm * norm
            samples++
            i += 2
        }
        if (samples == 0) return 0f
        return (sqrt(sumSq / samples) * 6.0).toFloat().coerceIn(0f, 1f)
    }

    private fun pauseMic() {
        AudioStreamState.isRecording = false
        AudioStreamState.currentRms = 0f
        AudioStreamModule.emitMicLevel(0f)
        AudioStreamModule.emitSpeech(false)
        offlineEngine?.flushPending()

        try {
            noiseSuppressor?.release()
        } catch (_: Exception) {
        }
        noiseSuppressor = null

        try {
            audioRecord?.stop()
            audioRecord?.release()
        } catch (_: Exception) {
        }
        audioRecord = null
        captureThread = null

        val mgr = getSystemService(NotificationManager::class.java)
        mgr.notify(NOTIFICATION_ID, buildNotification("Connected (Standby)"))
        FloatingBubbleService.refreshState(this)
    }

    private fun resumeMic() {
        if (!isSessionActive() || AudioStreamState.isRecording) return
        AudioStreamState.isRecording = true
        val mgr = getSystemService(NotificationManager::class.java)
        val engine = offlineEngine
        val ws = webSocket
        if (engine != null) {
            mgr.notify(NOTIFICATION_ID, buildNotification("Offline STT Listening"))
            FloatingBubbleService.refreshState(this)
            startAudioCapture(ws = null, engine = engine, sampleRate = OfflineSherpaEngine.SAMPLE_RATE)
        } else if (ws != null) {
            mgr.notify(NOTIFICATION_ID, buildNotification("Listening & streaming..."))
            FloatingBubbleService.refreshState(this)
            startAudioCapture(ws = ws, engine = null, sampleRate = SAMPLE_RATE)
        }
    }

    private fun stopSession() {
        AudioStreamState.isRecording = false
        AudioStreamState.isMuted = false
        AudioStreamState.currentRms = 0f
        AudioStreamModule.emitMicLevel(0f)
        AudioStreamModule.emitSpeech(false)

        try {
            noiseSuppressor?.release()
        } catch (_: Exception) {
        }
        noiseSuppressor = null

        try {
            audioRecord?.stop()
            audioRecord?.release()
        } catch (_: Exception) {
        }
        audioRecord = null
        captureThread = null

        try {
            offlineEngine?.release()
        } catch (_: Exception) {
        }
        offlineEngine = null

        try {
            webSocket?.close(1000, "Stopped")
            webSocket?.cancel()
        } catch (_: Exception) {
        }
        webSocket = null

        FloatingBubbleService.refreshState(this)
        AudioStreamModule.emitStatus("disconnected", null)

        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "AudioStream Dictation",
                NotificationManager.IMPORTANCE_LOW
            )
            val mgr = getSystemService(NotificationManager::class.java)
            mgr.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(text: String): Notification {
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("AudioStream Active")
            .setContentText(text)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setOngoing(true)
            .build()
    }
}
