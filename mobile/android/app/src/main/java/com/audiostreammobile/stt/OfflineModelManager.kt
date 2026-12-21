package com.audiostreammobile.stt

import android.content.Context
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.TimeUnit

private const val DEFAULT_HF_BASE_URL =
    "https://huggingface.co/NiranjanYadavIN/indicconformer-sherpa-onnx/resolve/main"

enum class OfflineModelType {
    NEMO_CTC,
    NEMO_TRANSDUCER,
    AUTO_LID,
}

data class OfflineModelFileSpec(
    val remotePath: String,
    val localName: String,
)

data class OfflineModelSpec(
    val id: String,
    val name: String,
    val language: String,
    val type: OfflineModelType,
    val approxSizeMb: Int,
    val files: List<OfflineModelFileSpec>,
    val storageId: String = id,
    val baseUrl: String = DEFAULT_HF_BASE_URL,
)

object OfflineModelManager {
    private const val BASE_URL =
        "https://huggingface.co/NiranjanYadavIN/indicconformer-sherpa-onnx/resolve/main"

    private val httpClient = OkHttpClient.Builder()
        .connectTimeout(30, TimeUnit.SECONDS)
        .readTimeout(120, TimeUnit.SECONDS)
        .followRedirects(true)
        .build()

    private fun indicSpec(id: String, name: String): OfflineModelSpec = OfflineModelSpec(
        id = id,
        name = "$name (IndicConformer)",
        language = id,
        type = OfflineModelType.NEMO_CTC,
        approxSizeMb = 190,
        files = listOf(
            OfflineModelFileSpec("$id/model.int8.onnx", "model.int8.onnx"),
            OfflineModelFileSpec("tokens.txt", "tokens.txt"),
        ),
    )

    val catalog: List<OfflineModelSpec> = listOf(
        // Automatic on-device Language ID + dynamic IndicConformer/English router
        OfflineModelSpec(
            id = "auto-indic-lid",
            name = "Auto-Detect Indic/EN (LID · CPU Light)",
            language = "auto",
            type = OfflineModelType.AUTO_LID,
            approxSizeMb = 98,
            baseUrl = "https://huggingface.co/csukuangfj/sherpa-onnx-whisper-tiny/resolve/main",
            files = listOf(
                OfflineModelFileSpec("tiny-encoder.int8.onnx", "tiny-encoder.int8.onnx"),
                OfflineModelFileSpec("tiny-decoder.int8.onnx", "tiny-decoder.int8.onnx"),
            ),
        ),
        // IndicConformer models on top
        indicSpec("hi", "Hindi"),
        indicSpec("bn", "Bengali"),
        indicSpec("te", "Telugu"),
        indicSpec("mr", "Marathi"),
        indicSpec("ta", "Tamil"),
        indicSpec("gu", "Gujarati"),
        indicSpec("kn", "Kannada"),
        indicSpec("ml", "Malayalam"),
        indicSpec("pa", "Punjabi"),
        indicSpec("or", "Odia"),
        indicSpec("as", "Assamese"),
        indicSpec("ur", "Urdu"),
        indicSpec("ne", "Nepali"),
        indicSpec("sa", "Sanskrit"),
        indicSpec("kok", "Konkani"),
        indicSpec("mai", "Maithili"),
        indicSpec("doi", "Dogri"),
        indicSpec("brx", "Bodo"),
        indicSpec("ks", "Kashmiri"),
        indicSpec("mni", "Manipuri"),
        indicSpec("sat", "Santali"),
        indicSpec("sd", "Sindhi"),
        // Best English Model (High Accuracy, punctuation & capitalization)
        OfflineModelSpec(
            id = "parakeet-en",
            name = "English (Parakeet TDT 0.6B · Best)",
            language = "en",
            type = OfflineModelType.NEMO_TRANSDUCER,
            approxSizeMb = 650,
            baseUrl = "https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8/resolve/main",
            files = listOf(
                OfflineModelFileSpec("encoder.int8.onnx", "encoder.int8.onnx"),
                OfflineModelFileSpec("decoder.int8.onnx", "decoder.int8.onnx"),
                OfflineModelFileSpec("joiner.int8.onnx", "joiner.int8.onnx"),
                OfflineModelFileSpec("tokens.txt", "tokens.txt"),
            ),
        ),
    )

    fun findSpec(modelId: String): OfflineModelSpec? = catalog.find { it.id == modelId }

    /**
     * Returns downloaded single-language offline models keyed by ISO-639-1 code
     * for automatic LID routing. Prefers fast CPU NEMO_CTC (IndicConformer / FastConformer)
     * over heavier transducer or Whisper variants.
     */
    fun getDownloadedAutoTargets(context: Context): Map<String, OfflineModelSpec> {
        val chosen = linkedMapOf<String, OfflineModelSpec>()
        val priority = mapOf(
            OfflineModelType.NEMO_CTC to 0,
            OfflineModelType.NEMO_TRANSDUCER to 1,
            OfflineModelType.AUTO_LID to 99,
        )
        for (spec in catalog) {
            if (spec.type == OfflineModelType.AUTO_LID) continue
            val lang = spec.language.lowercase().trim()
            if (lang.isEmpty() || lang == "auto") continue
            if (!isModelDownloaded(context, spec.id)) continue
            val existing = chosen[lang]
            if (existing == null || (priority[spec.type] ?: 99) < (priority[existing.type] ?: 99)) {
                chosen[lang] = spec
            }
        }
        return chosen
    }

    fun getModelDir(context: Context, modelId: String): File {
        val folder = findSpec(modelId)?.storageId ?: modelId
        return File(File(context.filesDir, "sherpa-models"), folder)
    }

    fun isModelDownloaded(context: Context, modelId: String): Boolean {
        val spec = findSpec(modelId) ?: return false
        val dir = getModelDir(context, modelId)
        return spec.files.all { fileSpec ->
            val f = File(dir, fileSpec.localName)
            f.exists() && f.length() > 0L
        }
    }

    fun getDownloadedSizeMb(context: Context, modelId: String): Double {
        val dir = getModelDir(context, modelId)
        if (!dir.exists()) return 0.0
        val bytes = dir.listFiles()?.sumOf { it.length() } ?: 0L
        return bytes / (1024.0 * 1024.0)
    }

    fun deleteModel(context: Context, modelId: String): Boolean {
        val dir = getModelDir(context, modelId)
        return if (dir.exists()) dir.deleteRecursively() else true
    }

    fun downloadModel(
        context: Context,
        modelId: String,
        onProgress: (percent: Int, statusText: String) -> Unit,
    ) {
        val spec = findSpec(modelId)
            ?: throw IllegalArgumentException("Unknown offline model: $modelId")

        val dir = getModelDir(context, modelId)
        if (!dir.exists() && !dir.mkdirs()) {
            throw IllegalStateException("Unable to create model directory")
        }

        val totalFiles = spec.files.size
        spec.files.forEachIndexed { index, fileSpec ->
            val targetFile = File(dir, fileSpec.localName)
            if (targetFile.exists() && targetFile.length() > 0L) {
                val basePct = ((index + 1) * 100) / totalFiles
                onProgress(basePct, "Verified ${fileSpec.localName}")
                return@forEachIndexed
            }

            val tmpFile = File(dir, "${fileSpec.localName}.tmp")
            val url = "${spec.baseUrl}/${fileSpec.remotePath}"
            val request = Request.Builder().url(url).build()

            httpClient.newCall(request).execute().use { response ->
                if (!response.isSuccessful) {
                    throw IllegalStateException("Download failed (${response.code}) for ${fileSpec.remotePath}")
                }
                val body = response.body
                    ?: throw IllegalStateException("Empty response body for ${fileSpec.remotePath}")
                val contentLength = body.contentLength()
                var downloaded = 0L
                var lastPct = -1

                body.byteStream().use { input ->
                    FileOutputStream(tmpFile).use { output ->
                        val buffer = ByteArray(64 * 1024)
                        while (true) {
                            val read = input.read(buffer)
                            if (read == -1) break
                            output.write(buffer, 0, read)
                            downloaded += read

                            val fileFraction = if (contentLength > 0) {
                                downloaded.toDouble() / contentLength.toDouble()
                            } else {
                                0.5
                            }
                            val overallPct = (((index + fileFraction) / totalFiles) * 100.0)
                                .toInt()
                                .coerceIn(0, 99)
                            if (overallPct != lastPct) {
                                lastPct = overallPct
                                onProgress(overallPct, "Downloading ${fileSpec.localName}...")
                            }
                        }
                    }
                }
            }

            if (targetFile.exists()) {
                targetFile.delete()
            }
            if (!tmpFile.renameTo(targetFile)) {
                throw IllegalStateException("Failed to finalize ${fileSpec.localName}")
            }
        }
        onProgress(100, "Ready")
    }
}
