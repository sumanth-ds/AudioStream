package com.audiostreammobile

import android.content.Context

data class DictationConfig(
    val token: String = "",
    val model: String = "gpt-realtime-2.1",
    val mode: String = "translate",
    val transcriptionModel: String = "gpt-4o-transcribe",
    val inputLanguage: String = "auto",
    val targetLanguage: String = "English",
    val sttEngine: String = "online",
    val offlineModelId: String = "parakeet-en",
    val offlineThreads: Int = 4,
    val offlineVadSilenceMs: Int = 500,
)

object AudioStreamState {
    private const val PREFS_NAME = "audiostream_prefs"

    @Volatile
    var isRecording: Boolean = false

    @Volatile
    var isMuted: Boolean = false

    @Volatile
    var currentRms: Float = 0f

    @Volatile
    var activeLangCode: String = ""

    fun saveConfig(context: Context, config: DictationConfig) {
        val cleanedToken = config.token.trim().let {
            if (it.lowercase().startsWith("bearer ")) it.substring(7).trim() else it
        }
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().apply {
            putString("token", cleanedToken)
            putString("model", config.model.ifBlank { "gpt-realtime-2.1" })
            putString("mode", config.mode.ifBlank { "translate" })
            putString("transcriptionModel", config.transcriptionModel.ifBlank { "gpt-4o-transcribe" })
            putString("inputLanguage", config.inputLanguage.ifBlank { "auto" })
            putString("targetLanguage", config.targetLanguage.ifBlank { "English" })
            putString("sttEngine", if (config.sttEngine == "offline") "offline" else "online")
            putString("offlineModelId", config.offlineModelId.ifBlank { "parakeet-en" })
            putInt("offlineThreads", config.offlineThreads.coerceIn(1, 8))
            putInt("offlineVadSilenceMs", config.offlineVadSilenceMs.coerceIn(200, 1500))
            apply()
        }
    }

    fun loadConfig(context: Context): DictationConfig {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return DictationConfig(
            token = prefs.getString("token", "") ?: "",
            model = prefs.getString("model", "gpt-realtime-2.1") ?: "gpt-realtime-2.1",
            mode = prefs.getString("mode", "translate") ?: "translate",
            transcriptionModel = prefs.getString("transcriptionModel", "gpt-4o-transcribe") ?: "gpt-4o-transcribe",
            inputLanguage = prefs.getString("inputLanguage", "auto") ?: "auto",
            targetLanguage = prefs.getString("targetLanguage", "English") ?: "English",
            sttEngine = prefs.getString("sttEngine", "online") ?: "online",
            offlineModelId = prefs.getString("offlineModelId", "parakeet-en") ?: "parakeet-en",
            offlineThreads = prefs.getInt("offlineThreads", 4).coerceIn(1, 8),
            offlineVadSilenceMs = prefs.getInt("offlineVadSilenceMs", 500).coerceIn(200, 1500),
        )
    }
}
