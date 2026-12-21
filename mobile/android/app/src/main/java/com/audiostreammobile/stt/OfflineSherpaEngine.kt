package com.audiostreammobile.stt

import android.content.Context
import android.util.Log
import com.k2fsa.sherpa.onnx.OfflineModelConfig
import com.k2fsa.sherpa.onnx.OfflineNemoEncDecCtcModelConfig
import com.k2fsa.sherpa.onnx.OfflineRecognizer
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig
import com.k2fsa.sherpa.onnx.OfflineTransducerModelConfig
import com.k2fsa.sherpa.onnx.SileroVadModelConfig
import com.k2fsa.sherpa.onnx.SpokenLanguageIdentification
import com.k2fsa.sherpa.onnx.SpokenLanguageIdentificationConfig
import com.k2fsa.sherpa.onnx.SpokenLanguageIdentificationWhisperConfig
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
    private val onLanguageDetected: ((String) -> Unit)? = null,
) {
    companion object {
        const val SAMPLE_RATE = 16000
        private const val SILERO_MODEL_ASSET = "silero_vad.onnx"
        private const val SILERO_THRESHOLD = 0.45f
        private const val SILERO_MIN_SPEECH_SEC = 0.25f
        private const val SILERO_MAX_SPEECH_SEC = 12.0f
        private const val SILERO_WINDOW_SIZE = 512
        private const val LID_MIN_SAMPLES_TO_SWITCH = 9600 // 0.6s @ 16kHz
        private const val MAX_CACHED_RECOGNIZERS = 3
        private val INDIC_LANG_CODES = setOf(
            "as", "bn", "brx", "doi", "gu", "hi", "kn", "ks", "kok", "mai",
            "ml", "mni", "mr", "ne", "or", "pa", "sa", "sat", "sd", "ta", "te", "ur", "si"
        )
    }

    private val inferenceExecutor: ExecutorService = Executors.newSingleThreadExecutor { r ->
        Thread(r, "SherpaOnnxInference")
    }

    @Volatile
    private var recognizer: OfflineRecognizer? = null

    @Volatile
    private var lid: SpokenLanguageIdentification? = null

    private var isAutoLidMode = false
    private var autoTargets: Map<String, OfflineModelSpec> = emptyMap()
    private val recognizerCache = object : LinkedHashMap<String, OfflineRecognizer>(MAX_CACHED_RECOGNIZERS, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, OfflineRecognizer>?): Boolean {
            if (size > MAX_CACHED_RECOGNIZERS && eldest != null) {
                try {
                    eldest.value.release()
                } catch (_: Exception) {
                }
                return true
            }
            return false
        }
    }
    private var activeLang: String? = null
    private var activeThreads: Int = 4
    private val warnedMissingLangs = mutableSetOf<String>()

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
        activeThreads = threads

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

            if (spec.type == OfflineModelType.AUTO_LID) {
                autoTargets = OfflineModelManager.getDownloadedAutoTargets(context)
                if (autoTargets.isEmpty()) {
                    onError("Download at least one IndicConformer or English offline model to use Auto-Detect LID.")
                    return false
                }
                val lidWhisperConfig = SpokenLanguageIdentificationWhisperConfig().apply {
                    encoder = File(dir, "tiny-encoder.int8.onnx").absolutePath
                    decoder = File(dir, "tiny-decoder.int8.onnx").absolutePath
                    tailPaddings = -1
                }
                val lidConfig = SpokenLanguageIdentificationConfig().apply {
                    whisper = lidWhisperConfig
                    this.numThreads = minOf(threads, 4)
                    debug = false
                    provider = "cpu"
                }
                lid = SpokenLanguageIdentification(null, lidConfig)
                isAutoLidMode = true
                activeLang = if (autoTargets.containsKey("en")) "en" else autoTargets.keys.first()
                onLanguageDetected?.invoke(activeLang!!)
                Log.i(
                    "OfflineSherpa",
                    "Initialized AUTO_LID with targets=${autoTargets.keys} initial=$activeLang threads=$threads"
                )
                return true
            }

            recognizer = createRecognizerForSpec(spec, dir, threads)
            autoTargets = OfflineModelManager.getDownloadedAutoTargets(context)
            val initLang = spec.language.lowercase().trim()
            if (initLang.isNotEmpty() && initLang != "auto") {
                activeLang = initLang
                recognizer?.let { recognizerCache[initLang] = it }
                onLanguageDetected?.invoke(initLang)
            }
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

    private fun createRecognizerForSpec(
        spec: OfflineModelSpec,
        dir: File,
        threads: Int,
    ): OfflineRecognizer {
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
                OfflineModelType.AUTO_LID -> {
                    throw IllegalArgumentException("AUTO_LID is not a direct recognizer spec")
                }
            }
        }

        val recognizerConfig = OfflineRecognizerConfig().apply {
            this.modelConfig = modelConfig
            decodingMethod = "greedy_search"
        }

        return OfflineRecognizer(null, recognizerConfig)
    }

    private fun getOrLoadAutoRecognizer(lang: String): OfflineRecognizer? {
        recognizerCache[lang]?.let { return it }
        val targetSpec = autoTargets[lang] ?: return null
        val targetDir = OfflineModelManager.getModelDir(context, targetSpec.id)
        val t0 = System.currentTimeMillis()
        val loaded = createRecognizerForSpec(targetSpec, targetDir, activeThreads)
        recognizerCache[lang] = loaded
        Log.i("OfflineSherpa", "Loaded auto target lang=$lang model=${targetSpec.id} in ${System.currentTimeMillis() - t0}ms")
        return loaded
    }

    private fun detectLanguageWithHysteresis(samples: FloatArray): String? {
        val activeLid = lid ?: return activeLang
        if (samples.size < LID_MIN_SAMPLES_TO_SWITCH && activeLang != null) {
            return activeLang
        }
        val detected: String = try {
            val stream = activeLid.createStream()
            try {
                stream.acceptWaveform(samples, SAMPLE_RATE)
                activeLid.compute(stream).trim().lowercase()
            } finally {
                stream.release()
            }
        } catch (t: Throwable) {
            Log.w("OfflineSherpa", "LID compute failed: ${t.message}")
            return activeLang
        }
        if (detected.isEmpty()) return activeLang

        val durMs = (samples.size * 1000) / SAMPLE_RATE
        val downloadedIndic = autoTargets.keys.filter { it in INDIC_LANG_CODES }
        val resolved = when {
            autoTargets.containsKey(detected) -> detected
            detected in INDIC_LANG_CODES && downloadedIndic.size == 1 -> downloadedIndic.first()
            else -> {
                if (warnedMissingLangs.add(detected)) {
                    Log.w("OfflineSherpa", "Detected lang='$detected' is not downloaded; keeping '$activeLang'")
                }
                activeLang ?: autoTargets.keys.firstOrNull()
            }
        }
        Log.i("OfflineSherpa", "LID raw='$detected' dur=${durMs}ms resolved='$resolved' targets=${autoTargets.keys}")

        if (resolved != null && resolved != activeLang) {
            Log.i("OfflineSherpa", "Auto-switched language: $activeLang -> $resolved (raw LID=$detected)")
            activeLang = resolved
            onLanguageDetected?.invoke(resolved)
        }
        return resolved
    }

    fun processPcm16(bytes: ByteArray, length: Int) {
        val activeVad = vad ?: return
        if (released || (!isAutoLidMode && recognizer == null) || length < 2) return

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

    fun getActiveLanguage(): String? = activeLang

    fun switchToLanguage(langCode: String): Boolean {
        val targetLang = langCode.lowercase().trim()
        if (targetLang.isEmpty()) return false
        if (autoTargets.isEmpty()) {
            autoTargets = OfflineModelManager.getDownloadedAutoTargets(context)
        }
        if (!autoTargets.containsKey(targetLang)) return false
        activeLang = targetLang
        onLanguageDetected?.invoke(targetLang)
        inferenceExecutor.execute {
            if (!released) {
                try {
                    val rec = getOrLoadAutoRecognizer(targetLang)
                    if (rec != null && !isAutoLidMode) {
                        recognizer = rec
                    }
                    Log.i("OfflineSherpa", "1-tap switched active language to '$targetLang'")
                } catch (t: Throwable) {
                    Log.e("OfflineSherpa", "1-tap switch failed for '$targetLang'", t)
                }
            }
        }
        return true
    }

    private fun dispatchDecode(samples: FloatArray) {
        if (released) return
        inferenceExecutor.execute {
            if (released) return@execute
            try {
                val rec = if (isAutoLidMode) {
                    val lang = detectLanguageWithHysteresis(samples) ?: return@execute
                    getOrLoadAutoRecognizer(lang) ?: return@execute
                } else {
                    val lang = activeLang
                    if (lang != null) getOrLoadAutoRecognizer(lang) ?: recognizer else recognizer
                } ?: return@execute
                val t0 = System.currentTimeMillis()
                rec.createStream().use { stream ->
                    stream.acceptWaveform(samples, SAMPLE_RATE)
                    rec.decode(stream)
                    val text = rec.getResult(stream).text.trim()
                    val elapsed = System.currentTimeMillis() - t0
                    Log.i("OfflineSherpa", "Decoded (lang=${activeLang ?: modelId}) in ${elapsed}ms: \"$text\"")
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
            lid?.release()
        } catch (_: Exception) {
        }
        lid = null
        for (cached in recognizerCache.values) {
            try {
                cached.release()
            } catch (_: Exception) {
            }
        }
        recognizerCache.clear()
        recognizer = null
    }
}
