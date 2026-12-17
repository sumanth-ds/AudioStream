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
    WHISPER,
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

    private fun whisperMultilingualSpec(
        variantId: String,
        variantLabel: String,
        folder: String,
        approxSizeMb: Int,
        langCode: String,
        langLabel: String,
    ): OfflineModelSpec = OfflineModelSpec(
        id = "$variantId-${langCode.ifBlank { "auto" }}",
        name = "$langLabel ($variantLabel)",
        language = langCode,
        type = OfflineModelType.WHISPER,
        approxSizeMb = approxSizeMb,
        storageId = folder,
        files = listOf(
            OfflineModelFileSpec("$folder/encoder.int8.onnx", "encoder.int8.onnx"),
            OfflineModelFileSpec("$folder/decoder.int8.onnx", "decoder.int8.onnx"),
            OfflineModelFileSpec("$folder/tokens.txt", "tokens.txt"),
        ),
    )

    val catalog: List<OfflineModelSpec> = listOf(
        // Best English Models (Fast + High Accuracy, English-only output)
        OfflineModelSpec(
            id = "en",
            name = "English (NeMo FastConformer · Fast)",
            language = "en",
            type = OfflineModelType.NEMO_CTC,
            approxSizeMb = 170,
            files = listOf(
                OfflineModelFileSpec("en/model.int8.onnx", "model.int8.onnx"),
                OfflineModelFileSpec("en/tokens.txt", "tokens.txt"),
            ),
        ),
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
        // High-accuracy Multilingual Whisper Small (~360 MB shared download)
        whisperMultilingualSpec("whisper-swift", "Whisper Small", "whisper-multilingual-swift", 360, "", "Auto-Detect Indian/Global"),
        whisperMultilingualSpec("whisper-swift", "Whisper Small", "whisper-multilingual-swift", 360, "hi", "Hindi"),
        whisperMultilingualSpec("whisper-swift", "Whisper Small", "whisper-multilingual-swift", 360, "en", "English"),
        whisperMultilingualSpec("whisper-swift", "Whisper Small", "whisper-multilingual-swift", 360, "ta", "Tamil"),
        whisperMultilingualSpec("whisper-swift", "Whisper Small", "whisper-multilingual-swift", 360, "te", "Telugu"),
        whisperMultilingualSpec("whisper-swift", "Whisper Small", "whisper-multilingual-swift", 360, "kn", "Kannada"),
        whisperMultilingualSpec("whisper-swift", "Whisper Small", "whisper-multilingual-swift", 360, "ml", "Malayalam"),
        whisperMultilingualSpec("whisper-swift", "Whisper Small", "whisper-multilingual-swift", 360, "bn", "Bengali"),
        whisperMultilingualSpec("whisper-swift", "Whisper Small", "whisper-multilingual-swift", 360, "mr", "Marathi"),
        whisperMultilingualSpec("whisper-swift", "Whisper Small", "whisper-multilingual-swift", 360, "gu", "Gujarati"),
        whisperMultilingualSpec("whisper-swift", "Whisper Small", "whisper-multilingual-swift", 360, "pa", "Punjabi"),
        whisperMultilingualSpec("whisper-swift", "Whisper Small", "whisper-multilingual-swift", 360, "ur", "Urdu"),
        // Highest-accuracy Whisper Large-V3 Turbo (~990 MB shared download)
        whisperMultilingualSpec("whisper-apex", "Whisper Turbo", "whisper-multilingual-apex", 990, "", "Auto-Detect Indian/Global"),
        whisperMultilingualSpec("whisper-apex", "Whisper Turbo", "whisper-multilingual-apex", 990, "hi", "Hindi"),
        whisperMultilingualSpec("whisper-apex", "Whisper Turbo", "whisper-multilingual-apex", 990, "en", "English"),
        whisperMultilingualSpec("whisper-apex", "Whisper Turbo", "whisper-multilingual-apex", 990, "ta", "Tamil"),
        whisperMultilingualSpec("whisper-apex", "Whisper Turbo", "whisper-multilingual-apex", 990, "te", "Telugu"),
        whisperMultilingualSpec("whisper-apex", "Whisper Turbo", "whisper-multilingual-apex", 990, "kn", "Kannada"),
        whisperMultilingualSpec("whisper-apex", "Whisper Turbo", "whisper-multilingual-apex", 990, "ml", "Malayalam"),
        whisperMultilingualSpec("whisper-apex", "Whisper Turbo", "whisper-multilingual-apex", 990, "bn", "Bengali"),
        whisperMultilingualSpec("whisper-apex", "Whisper Turbo", "whisper-multilingual-apex", 990, "mr", "Marathi"),
        whisperMultilingualSpec("whisper-apex", "Whisper Turbo", "whisper-multilingual-apex", 990, "gu", "Gujarati"),
        whisperMultilingualSpec("whisper-apex", "Whisper Turbo", "whisper-multilingual-apex", 990, "pa", "Punjabi"),
        whisperMultilingualSpec("whisper-apex", "Whisper Turbo", "whisper-multilingual-apex", 990, "ur", "Urdu"),
        indicSpec("hi", "Hindi"),
        OfflineModelSpec(
            id = "hi-hinglish-swift",
            name = "Hinglish Swift (Whisper)",
            language = "hi",
            type = OfflineModelType.WHISPER,
            approxSizeMb = 150,
            files = listOf(
                OfflineModelFileSpec("hi-hinglish-swift/encoder.int8.onnx", "encoder.int8.onnx"),
                OfflineModelFileSpec("hi-hinglish-swift/decoder.int8.onnx", "decoder.int8.onnx"),
                OfflineModelFileSpec("hi-hinglish-swift/tokens.txt", "tokens.txt"),
            ),
        ),
        OfflineModelSpec(
            id = "hi-hinglish-apex",
            name = "Hinglish Apex (Whisper)",
            language = "hi",
            type = OfflineModelType.WHISPER,
            approxSizeMb = 1000,
            files = listOf(
                OfflineModelFileSpec("hi-hinglish-apex/encoder.int8.onnx", "encoder.int8.onnx"),
                OfflineModelFileSpec("hi-hinglish-apex/decoder.int8.onnx", "decoder.int8.onnx"),
                OfflineModelFileSpec("hi-hinglish-apex/tokens.txt", "tokens.txt"),
            ),
        ),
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
    )

    fun findSpec(modelId: String): OfflineModelSpec? = catalog.find { it.id == modelId }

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
