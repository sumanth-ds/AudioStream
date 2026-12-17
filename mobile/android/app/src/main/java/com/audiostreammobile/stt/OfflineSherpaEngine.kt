package com.audiostreammobile.stt

import android.content.Context
import android.util.Log
import com.k2fsa.sherpa.onnx.OfflineModelConfig
import com.k2fsa.sherpa.onnx.OfflineNemoEncDecCtcModelConfig
import com.k2fsa.sherpa.onnx.OfflineRecognizer
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig
import com.k2fsa.sherpa.onnx.OfflineTransducerModelConfig
import com.k2fsa.sherpa.onnx.OfflineWhisperModelConfig
import com.k2fsa.sherpa.onnx.SileroVadModelConfig
import com.k2fsa.sherpa.onnx.Vad
import com.k2fsa.sherpa.onnx.VadModelConfig
import java.io.File
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

class OfflineSherpaEngine(
    private val context: Context,
    private val modelId: String,
    private val numThreads: Int,
    private val vadSilenceMs: Int,
    private val onSpeechState: (Boolean) -> Unit,
    private val onTranscript: (String) -> Unit,
    private val onError: (String) -> Unit,
) {
    companion object {
        const val SAMPLE_RATE = 16000
        private const val SILERO_MODEL_ASSET = "silero_vad.onnx"
        private const val SILERO_THRESHOLD = 0.45f
        private const val SILERO_MIN_SPEECH_SEC = 0.25f
        private const val SILERO_MAX_SPEECH_SEC = 12.0f
        private const val SILERO_WINDOW_SIZE = 512
    }

    private val inferenceExecutor: ExecutorService = Executors.newSingleThreadExecutor { r ->
        Thread(r, "SherpaOnnxInference")
    }

    @Volatile
    private var recognizer: OfflineRecognizer? = null

    @Volatile
    private var vad: Vad? = null

    @Volatile
    private var released = false

    private var lastSpeechDetected = false

    fun initialize(): Boolean {
        val spec = OfflineModelManager.findSpec(modelId)
        if (spec == null) {
            onError("Unknown offline model: $modelId")
            return false
        }
        if (!OfflineModelManager.isModelDownloaded(context, modelId)) {
            onError("Offline model '${spec.name}' is not downloaded. Open Settings to download it.")
            return false
        }

        val dir = OfflineModelManager.getModelDir(context, modelId)
        val threads = numThreads.coerceIn(1, Runtime.getRuntime().availableProcessors().coerceAtLeast(2))

        return try {
            val sileroConfig = SileroVadModelConfig().apply {
                model = SILERO_MODEL_ASSET
                threshold = SILERO_THRESHOLD
                minSilenceDuration = vadSilenceMs.coerceIn(200, 1500) / 1000f
                minSpeechDuration = SILERO_MIN_SPEECH_SEC
                windowSize = SILERO_WINDOW_SIZE
                maxSpeechDuration = SILERO_MAX_SPEECH_SEC
            }
            val vadConfig = VadModelConfig().apply {
                sileroVadModelConfig = sileroConfig
                sampleRate = SAMPLE_RATE
                this.numThreads = 1
                provider = "cpu"
            }
            vad = Vad(context.assets, vadConfig)

            val modelConfig = OfflineModelConfig().apply {
                tokens = File(dir, "tokens.txt").absolutePath
                this.numThreads = threads
                provider = "cpu"
                when (spec.type) {
                    OfflineModelType.NEMO_CTC -> {
                        nemo = OfflineNemoEncDecCtcModelConfig().apply {
                            model = File(dir, "model.int8.onnx").absolutePath
                        }
                    }
                    OfflineModelType.NEMO_TRANSDUCER -> {
                        modelType = "nemo_transducer"
                        transducer = OfflineTransducerModelConfig().apply {
                            encoder = File(dir, "encoder.int8.onnx").absolutePath
                            decoder = File(dir, "decoder.int8.onnx").absolutePath
                            joiner = File(dir, "joiner.int8.onnx").absolutePath
                        }
                    }
                    OfflineModelType.WHISPER -> {
                        whisper = OfflineWhisperModelConfig().apply {
                            encoder = File(dir, "encoder.int8.onnx").absolutePath
                            decoder = File(dir, "decoder.int8.onnx").absolutePath
                            language = spec.language
                            task = "transcribe"
                        }
                    }
                }
            }

            val recognizerConfig = OfflineRecognizerConfig().apply {
                this.modelConfig = modelConfig
                decodingMethod = "greedy_search"
            }

            recognizer = OfflineRecognizer(null, recognizerConfig)
            Log.i(
                "OfflineSherpa",
                "Initialized modelId=$modelId type=${spec.type} lang=${spec.language} threads=$threads vadSilenceMs=$vadSilenceMs"
            )
            true
        } catch (t: Throwable) {
            Log.e("OfflineSherpa", "Init failed for $modelId", t)
            onError("Failed to load offline STT model: ${t.message ?: t.javaClass.simpleName}")
            false
        }
    }

    fun processPcm16(bytes: ByteArray, length: Int) {
        val activeVad = vad ?: return
        if (released || recognizer == null || length < 2) return

        val numSamples = length / 2
        val frame = FloatArray(numSamples)
        var sum = 0.0
        var i = 0
        var s = 0
        while (i + 1 < length) {
            val sample = ((bytes[i + 1].toInt() shl 8) or (bytes[i].toInt() and 0xff)).toShort()
            val norm = sample / 32768.0f
            frame[s++] = norm
            sum += norm
            i += 2
        }

        // Remove DC offset before neural VAD & acoustic features
        val mean = (sum / numSamples).toFloat()
        for (idx in 0 until numSamples) {
            frame[idx] = frame[idx] - mean
        }

        activeVad.acceptWaveform(frame)

        val speechNow = activeVad.isSpeechDetected()
        if (speechNow != lastSpeechDetected) {
            lastSpeechDetected = speechNow
            onSpeechState(speechNow)
        }

        drainVadSegments(activeVad)
    }

    fun flushPending() {
        val activeVad = vad ?: return
        if (released) return
        activeVad.flush()
        drainVadSegments(activeVad)
        if (lastSpeechDetected) {
            lastSpeechDetected = false
            onSpeechState(false)
        }
    }

    private fun drainVadSegments(activeVad: Vad) {
        while (!activeVad.empty() && !released) {
            val segment = activeVad.front()
            activeVad.pop()
            val samples = segment.samples
            if (samples.isNotEmpty()) {
                dispatchDecode(normalizeUtterance(samples))
            }
        }
    }

    private fun normalizeUtterance(samples: FloatArray): FloatArray {
        var peak = 0f
        for (v in samples) {
            val absV = if (v < 0f) -v else v
            if (absV > peak) peak = absV
        }
        var appliedGain = 1.0f
        if (peak in 0.02f..0.30f) {
            appliedGain = minOf(3.0f, 0.6f / peak)
            for (idx in samples.indices) {
                samples[idx] = (samples[idx] * appliedGain).coerceIn(-1.0f, 1.0f)
            }
        }
        val durationMs = (samples.size * 1000) / SAMPLE_RATE
        Log.i("OfflineSherpa", "Segment ready: ${durationMs}ms peak=${"%.3f".format(peak)} gain=${"%.2f".format(appliedGain)}")
        return samples
    }

    private fun dispatchDecode(samples: FloatArray) {
        if (released) return
        inferenceExecutor.execute {
            val rec = recognizer ?: return@execute
            if (released) return@execute
            try {
                val t0 = System.currentTimeMillis()
                rec.createStream().use { stream ->
                    stream.acceptWaveform(samples, SAMPLE_RATE)
                    rec.decode(stream)
                    val text = rec.getResult(stream).text.trim()
                    val elapsed = System.currentTimeMillis() - t0
                    Log.i("OfflineSherpa", "Decoded in ${elapsed}ms: \"$text\"")
                    if (text.isNotEmpty() && !released) {
                        onTranscript(text)
                    }
                }
            } catch (t: Throwable) {
                Log.e("OfflineSherpa", "Decode error", t)
                if (!released) {
                    onError("Offline decode error: ${t.message ?: t.javaClass.simpleName}")
                }
            }
        }
    }

    fun release() {
        released = true
        if (lastSpeechDetected) {
            lastSpeechDetected = false
            onSpeechState(false)
        }
        inferenceExecutor.shutdownNow()
        try {
            vad?.release()
        } catch (_: Exception) {
        }
        vad = null
        try {
            recognizer?.release()
        } catch (_: Exception) {
        }
        recognizer = null
    }
}
