package com.audiostreammobile.accessibility

import android.accessibilityservice.AccessibilityService
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import com.audiostreammobile.AudioStreamState
import com.audiostreammobile.overlay.FloatingBubbleService

class FlowAccessibilityService : AccessibilityService() {

    companion object {
        @Volatile
        var instance: FlowAccessibilityService? = null
            private set

        fun isOverlayPermissionGranted(context: Context): Boolean {
            return Settings.canDrawOverlays(context)
        }
    }

    private var focusedInputNode: AccessibilityNodeInfo? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private var pendingHideRunnable: Runnable? = null

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
    }

    override fun onDestroy() {
        super.onDestroy()
        clearFocusedNode()
        instance = null
    }

    override fun onInterrupt() {
        // No-op
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event == null) return
        if (!Settings.canDrawOverlays(this)) return

        when (event.eventType) {
            AccessibilityEvent.TYPE_VIEW_FOCUSED,
            AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED,
            AccessibilityEvent.TYPE_WINDOWS_CHANGED -> evaluateInputFocus(event)
        }
    }

    private fun evaluateInputFocus(event: AccessibilityEvent) {
        val candidate = findEditableNode(event)
        if (candidate != null && candidate.isEditable && !candidate.isPassword) {
            cancelPendingHide()
            replaceFocusedNode(candidate)
            FloatingBubbleService.show(this)
        } else {
            // Keep bubble visible while actively recording so keyboard flickers don't hide it
            if (!AudioStreamState.isRecording) {
                scheduleAutoHide()
            }
        }
    }

    private fun findEditableNode(event: AccessibilityEvent): AccessibilityNodeInfo? {
        val source = event.source
        if (source != null && source.isEditable && source.isFocusable) {
            return source
        }
        source?.recycle()

        val root = rootInActiveWindow ?: return null
        val focused = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
        if (focused != null && focused.isEditable) {
            root.recycle()
            return focused
        }
        focused?.recycle()
        root.recycle()
        return null
    }

    private fun scheduleAutoHide() {
        cancelPendingHide()
        val runnable = Runnable {
            if (!AudioStreamState.isRecording) {
                clearFocusedNode()
                FloatingBubbleService.hide(this)
            }
        }
        pendingHideRunnable = runnable
        // Small debounce avoids flicker when switching between fields
        mainHandler.postDelayed(runnable, 220L)
    }

    private fun cancelPendingHide() {
        pendingHideRunnable?.let { mainHandler.removeCallbacks(it) }
        pendingHideRunnable = null
    }

    private fun replaceFocusedNode(node: AccessibilityNodeInfo) {
        focusedInputNode?.recycle()
        focusedInputNode = node
    }

    private fun clearFocusedNode() {
        focusedInputNode?.recycle()
        focusedInputNode = null
    }

    /**
     * Inject transcribed or translated text into the currently focused input field
     * across any Android app. Uses ACTION_SET_TEXT first, with Clipboard + ACTION_PASTE fallback.
     */
    fun injectText(rawText: String) {
        val text = rawText.trim()
        if (text.isEmpty()) return

        mainHandler.post {
            val target = focusedInputNode ?: rootInActiveWindow?.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
            if (target == null) return@post

            val existing = target.text?.toString() ?: ""
            val separator = if (existing.isNotEmpty() && !existing.endsWith(" ") && !existing.endsWith("\n")) " " else ""
            val combined = "$existing$separator$text"

            val args = Bundle().apply {
                putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, combined)
            }

            val setOk = target.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
            if (!setOk) {
                val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                clipboard.setPrimaryClip(ClipData.newPlainText("AudioStream", "$separator$text"))
                target.performAction(AccessibilityNodeInfo.ACTION_PASTE)
            }
        }
    }
}
