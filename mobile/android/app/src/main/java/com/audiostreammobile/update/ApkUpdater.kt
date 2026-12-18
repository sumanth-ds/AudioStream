package com.audiostreammobile.update

import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.Settings
import androidx.core.content.FileProvider
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.WritableMap
import java.io.File

/**
 * Downloads a release APK via Android's system DownloadManager so transfers survive
 * app backgrounding and report real byte progress, then installs via FileProvider.
 */
object ApkUpdater {
    private const val PREFS_NAME = "audiostream_apk_updater"
    private const val FILE_KEY_PREFIX = "apk_file_"
    private const val JOB_JSON_KEY = "apk_update_job_json"
    private const val APK_MIME = "application/vnd.android.package-archive"

    private fun prefs(context: Context) =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private fun downloadManager(context: Context) =
        context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager

    private fun sanitizeFileName(raw: String): String {
        val trimmed = raw.trim().replace(Regex("[^A-Za-z0-9._-]"), "_")
        val base = trimmed.ifBlank { "AudioStream-release.apk" }
        return if (base.endsWith(".apk", ignoreCase = true)) base else "$base.apk"
    }

    fun getAppVersion(context: Context): WritableMap {
        val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            context.packageManager.getPackageInfo(
                context.packageName,
                PackageManager.PackageInfoFlags.of(0)
            )
        } else {
            @Suppress("DEPRECATION")
            context.packageManager.getPackageInfo(context.packageName, 0)
        }
        val versionCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            info.longVersionCode
        } else {
            @Suppress("DEPRECATION")
            info.versionCode.toLong()
        }
        return Arguments.createMap().apply {
            putString("versionName", info.versionName ?: "1.0")
            putDouble("versionCode", versionCode.toDouble())
        }
    }

    fun saveJobJson(context: Context, json: String?) {
        val editor = prefs(context).edit()
        if (json.isNullOrBlank()) {
            editor.remove(JOB_JSON_KEY)
        } else {
            editor.putString(JOB_JSON_KEY, json)
        }
        editor.apply()
    }

    fun loadJobJson(context: Context): String? = prefs(context).getString(JOB_JSON_KEY, null)

    fun enqueue(
        context: Context,
        url: String,
        fileName: String,
        title: String,
        description: String
    ): Long {
        val safeName = sanitizeFileName(fileName)
        val downloadsDir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: context.filesDir
        val destination = File(downloadsDir, safeName)
        if (destination.exists()) {
            destination.delete()
        }

        val request = DownloadManager.Request(Uri.parse(url))
            .setTitle(title)
            .setDescription(description)
            .setMimeType(APK_MIME)
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setAllowedOverMetered(true)
            .setAllowedOverRoaming(false)
            .setDestinationInExternalFilesDir(context, Environment.DIRECTORY_DOWNLOADS, safeName)

        return downloadManager(context).enqueue(request).also { downloadId ->
            prefs(context).edit().putString("$FILE_KEY_PREFIX$downloadId", safeName).apply()
        }
    }

    fun query(context: Context, downloadId: Long): WritableMap {
        val cursor = downloadManager(context).query(DownloadManager.Query().setFilterById(downloadId))
            ?: return unknownSnapshot(context, downloadId)

        cursor.use {
            if (!it.moveToFirst()) return unknownSnapshot(context, downloadId)

            val status = it.getInt(it.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))
            val downloaded = it.getLong(it.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR))
            val totalRaw = it.getLong(it.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES))
            val reasonIdx = it.getColumnIndex(DownloadManager.COLUMN_REASON)
            val file = resolveDownloadedFile(context, downloadId)

            return Arguments.createMap().apply {
                putDouble("downloadId", downloadId.toDouble())
                putString("status", mapStatus(status))
                putDouble("bytesDownloaded", maxOf(0L, downloaded).toDouble())
                putDouble("totalBytes", maxOf(0L, totalRaw).toDouble())
                if (status == DownloadManager.STATUS_FAILED && reasonIdx >= 0) {
                    putString("reason", mapReason(it.getInt(reasonIdx)))
                } else {
                    putNull("reason")
                }
                putString("localUri", file?.takeIf { f -> f.exists() }?.absolutePath)
                putBoolean("canInstall", canInstallPackages(context))
            }
        }
    }

    fun cancel(context: Context, downloadId: Long): Boolean {
        val existing = resolveDownloadedFile(context, downloadId)
        downloadManager(context).remove(downloadId)
        if (existing != null && existing.exists()) {
            existing.delete()
        }
        prefs(context).edit().remove("$FILE_KEY_PREFIX$downloadId").apply()
        return true
    }

    fun install(context: Context, downloadId: Long): String {
        val cursor = downloadManager(context).query(DownloadManager.Query().setFilterById(downloadId))
            ?: return "not_found"

        var status = -1
        cursor.use {
            if (!it.moveToFirst()) return "not_found"
            status = it.getInt(it.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))
        }
        if (status != DownloadManager.STATUS_SUCCESSFUL) return "not_ready"

        if (!canInstallPackages(context)) {
            openInstallPermissionSettings(context)
            return "permission_required"
        }

        val apk = resolveDownloadedFile(context, downloadId)
        val apkUri = if (apk != null && apk.exists() && apk.length() > 0L) {
            FileProvider.getUriForFile(context, "${context.packageName}.apkupdater", apk)
        } else {
            downloadManager(context).getUriForDownloadedFile(downloadId)
        } ?: return "missing"

        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(apkUri, APK_MIME)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        return try {
            context.startActivity(intent)
            "launched"
        } catch (_: Throwable) {
            "failed"
        }
    }

    fun canInstallPackages(context: Context): Boolean =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.packageManager.canRequestPackageInstalls()
        } else {
            true
        }

    fun openInstallPermissionSettings(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val intent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}")
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
        }
    }

    private fun resolveDownloadedFile(context: Context, downloadId: Long): File? {
        val name = prefs(context).getString("$FILE_KEY_PREFIX$downloadId", null) ?: return null
        val dir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: context.filesDir
        return File(dir, name)
    }

    private fun unknownSnapshot(context: Context, downloadId: Long): WritableMap =
        Arguments.createMap().apply {
            putDouble("downloadId", downloadId.toDouble())
            putString("status", "unknown")
            putDouble("bytesDownloaded", 0.0)
            putDouble("totalBytes", 0.0)
            putString("reason", "The system download record is no longer available.")
            putNull("localUri")
            putBoolean("canInstall", canInstallPackages(context))
        }

    private fun mapStatus(status: Int): String = when (status) {
        DownloadManager.STATUS_PENDING -> "pending"
        DownloadManager.STATUS_RUNNING -> "downloading"
        DownloadManager.STATUS_PAUSED -> "paused"
        DownloadManager.STATUS_SUCCESSFUL -> "completed"
        DownloadManager.STATUS_FAILED -> "failed"
        else -> "unknown"
    }

    private fun mapReason(reason: Int): String = when (reason) {
        DownloadManager.ERROR_CANNOT_RESUME -> "Download could not resume."
        DownloadManager.ERROR_DEVICE_NOT_FOUND -> "Storage is unavailable."
        DownloadManager.ERROR_FILE_ALREADY_EXISTS -> "Target APK file already exists."
        DownloadManager.ERROR_FILE_ERROR -> "Could not write the APK to storage."
        DownloadManager.ERROR_HTTP_DATA_ERROR -> "Network data error while downloading APK."
        DownloadManager.ERROR_INSUFFICIENT_SPACE -> "Not enough free storage space."
        DownloadManager.ERROR_TOO_MANY_REDIRECTS -> "Too many network redirects."
        DownloadManager.ERROR_UNHANDLED_HTTP_CODE -> "Server returned an unexpected HTTP response."
        else -> "Download failed (code $reason)."
    }
}
