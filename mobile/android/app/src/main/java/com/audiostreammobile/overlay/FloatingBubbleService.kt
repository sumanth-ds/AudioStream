package com.audiostreammobile.overlay

import android.app.Service
import android.content.Context
import android.content.Intent
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.view.animation.OvershootInterpolator
import com.audiostreammobile.AudioStreamState
import com.audiostreammobile.audio.RealtimeAudioService
import kotlin.math.abs
import kotlin.math.sin

class FloatingBubbleService : Service() {

    companion object {
        private const val ACTION_SHOW = "com.audiostreammobile.overlay.SHOW"
        private const val ACTION_HIDE = "com.audiostreammobile.overlay.HIDE"
        private const val ACTION_REFRESH = "com.audiostreammobile.overlay.REFRESH"

        fun show(context: Context) {
            if (!Settings.canDrawOverlays(context)) return
            val intent = Intent(context, FloatingBubbleService::class.java).apply {
                action = ACTION_SHOW
            }
            context.startService(intent)
        }

        fun hide(context: Context) {
            val intent = Intent(context, FloatingBubbleService::class.java).apply {
                action = ACTION_HIDE
            }
            context.startService(intent)
        }

        fun refreshState(context: Context) {
            if (!Settings.canDrawOverlays(context)) return
            val intent = Intent(context, FloatingBubbleService::class.java).apply {
                action = ACTION_REFRESH
            }
            context.startService(intent)
        }
    }

    private lateinit var windowManager: WindowManager
    private var pillView: WisprFlowPillView? = null
    private var layoutParams: WindowManager.LayoutParams? = null
    private var isAdded = false

    override fun onCreate() {
        super.onCreate()
        windowManager = getSystemService(Context.WINDOW_SERVICE) as WindowManager
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_SHOW -> showBubble()
            ACTION_HIDE -> hideBubble()
            ACTION_REFRESH -> refreshBubbleSizeAndState()
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        super.onDestroy()
        removeBubbleImmediate()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun pillDimensions(): Pair<Int, Int> {
        val density = resources.displayMetrics.density
        val recording = AudioStreamState.isRecording
        val w = ((if (recording) 232 else 46) * density).toInt()
        val h = ((if (recording) 48 else 46) * density).toInt()
        return w to h
    }

    private fun refreshBubbleSizeAndState() {
        val view = pillView ?: return
        val params = layoutParams ?: return
        val (newW, newH) = pillDimensions()
        val oldW = params.width
        if (oldW != newW) {
            val screenWidth = resources.displayMetrics.widthPixels
            params.x = (params.x - (newW - oldW) / 2).coerceIn(0, (screenWidth - newW).coerceAtLeast(0))
            params.width = newW
            params.height = newH
            if (isAdded) {
                windowManager.updateViewLayout(view, params)
            }
        }
        view.invalidate()
    }

    private fun showBubble() {
        if (!Settings.canDrawOverlays(this)) return

        if (pillView == null) {
            val density = resources.displayMetrics.density
            val (w, h) = pillDimensions()
            val screenWidth = resources.displayMetrics.widthPixels
            val screenHeight = resources.displayMetrics.heightPixels

            val params = WindowManager.LayoutParams(
                w,
                h,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                // FLAG_NOT_FOCUSABLE ensures tapping the pill does NOT steal focus from the target EditText
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                    WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT
            ).apply {
                gravity = Gravity.TOP or Gravity.START
                x = (screenWidth - w) / 2
                y = (screenHeight * 0.54f).toInt()
            }

            val view = WisprFlowPillView(this)
            attachTouchListener(view, params, screenWidth)
            pillView = view
            layoutParams = params
        }

        if (!isAdded) {
            pillView?.let { view ->
                view.alpha = 0f
                view.scaleX = 0.8f
                view.scaleY = 0.8f
                windowManager.addView(view, layoutParams)
                isAdded = true
                view.animate()
                    .alpha(1f)
                    .scaleX(1f)
                    .scaleY(1f)
                    .setDuration(220)
                    .setInterpolator(OvershootInterpolator(1.15f))
                    .start()
            }
        }
    }

    private fun hideBubble() {
        if (!isAdded || pillView == null) return
        val view = pillView ?: return
        view.animate()
            .alpha(0f)
            .scaleX(0.75f)
            .scaleY(0.75f)
            .setDuration(160)
            .withEndAction { removeBubbleImmediate() }
            .start()
    }

    private fun removeBubbleImmediate() {
        if (isAdded && pillView != null) {
            try {
                windowManager.removeView(pillView)
            } catch (_: Exception) {
            }
            isAdded = false
        }
    }

    private fun attachTouchListener(
        view: View,
        params: WindowManager.LayoutParams,
        screenWidth: Int
    ) {
        var initialX = 0
        var initialY = 0
        var touchX = 0f
        var touchY = 0f
        var moved = false

        view.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    initialX = params.x
                    initialY = params.y
                    touchX = event.rawX
                    touchY = event.rawY
                    moved = false
                    view.animate().scaleX(0.95f).scaleY(0.95f).setDuration(80).start()
                    true
                }

                MotionEvent.ACTION_MOVE -> {
                    val dx = (event.rawX - touchX).toInt()
                    val dy = (event.rawY - touchY).toInt()
                    if (abs(dx) > 10 || abs(dy) > 10) moved = true
                    params.x = initialX + dx
                    params.y = initialY + dy
                    if (isAdded) {
                        windowManager.updateViewLayout(view, params)
                    }
                    true
                }

                MotionEvent.ACTION_UP -> {
                    view.animate().scaleX(1f).scaleY(1f).setDuration(120).start()
                    if (!moved) {
                        val density = resources.displayMetrics.density
                        val hasLangChip = AudioStreamState.isRecording && AudioStreamState.activeLangCode.isNotBlank()
                        val chipLeft = params.width - 96f * density
                        val chipRight = params.width - 42f * density
                        if (hasLangChip && event.x in chipLeft..chipRight) {
                            RealtimeAudioService.cycleLanguage(this)
                        } else {
                            RealtimeAudioService.toggleRecording(this)
                        }
                    } else {
                        val margin = (12 * resources.displayMetrics.density).toInt()
                        params.x = params.x.coerceIn(margin, (screenWidth - params.width - margin).coerceAtLeast(margin))
                        if (isAdded) {
                            windowManager.updateViewLayout(view, params)
                        }
                    }
                    true
                }

                else -> false
            }
        }
    }

    /**
     * Wispr Flow-style floating frosted-glass pill with live animated waveform bars.
     */
    private class WisprFlowPillView(context: Context) : View(context) {
        private val density = context.resources.displayMetrics.density
        private val rect = RectF()
        private var animPhase = 0f

        private val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.argb(232, 18, 21, 28)
            style = Paint.Style.FILL
        }
        private val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = 1.2f * density
        }
        private val orbPaint = Paint(Paint.ANTI_ALIAS_FLAG)
        private val barPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.FILL
        }
        private val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.argb(245, 241, 243, 244)
            textSize = 13f * density
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
        private val langBgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.argb(180, 79, 70, 229)
            style = Paint.Style.FILL
        }
        private val langTextPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            textSize = 11f * density
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.CENTER
        }
        private val stopBgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.argb(46, 248, 113, 113)
            style = Paint.Style.FILL
        }
        private val stopIconPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.rgb(248, 113, 113)
            style = Paint.Style.FILL
        }

        private val pulseHandler = Handler(Looper.getMainLooper())
        private val pulseRunnable = object : Runnable {
            override fun run() {
                if (AudioStreamState.isRecording) {
                    animPhase += 0.35f
                    invalidate()
                    pulseHandler.postDelayed(this, 45L)
                }
            }
        }

        override fun onAttachedToWindow() {
            super.onAttachedToWindow()
            if (AudioStreamState.isRecording) {
                pulseHandler.post(pulseRunnable)
            }
        }

        override fun onDetachedFromWindow() {
            super.onDetachedFromWindow()
            pulseHandler.removeCallbacks(pulseRunnable)
        }

        override fun onDraw(canvas: Canvas) {
            super.onDraw(canvas)
            val w = width.toFloat()
            val h = height.toFloat()
            if (w <= 0f || h <= 0f) return

            val recording = AudioStreamState.isRecording
            val radius = h / 2f
            val inset = 1.5f * density
            rect.set(inset, inset, w - inset, h - inset)

            // Frosted dark glass pill
            canvas.drawRoundRect(rect, radius, radius, bgPaint)

            borderPaint.color = if (recording) {
                Color.argb(175, 52, 211, 153)
            } else {
                Color.argb(85, 255, 255, 255)
            }
            canvas.drawRoundRect(rect, radius, radius, borderPaint)

            // Glowing orb badge (centered in standby, left-aligned when recording)
            val orbR = if (recording) h * 0.28f else h * 0.34f
            val orbCx = if (recording) h * 0.48f else w / 2f
            val orbCy = h / 2f
            orbPaint.shader = LinearGradient(
                orbCx - orbR,
                orbCy - orbR,
                orbCx + orbR,
                orbCy + orbR,
                if (recording) Color.rgb(16, 185, 129) else Color.rgb(79, 70, 229),
                Color.rgb(34, 211, 238),
                Shader.TileMode.CLAMP
            )
            canvas.drawCircle(orbCx, orbCy, orbR, orbPaint)

            if (recording) {
                // Animated live waveform bars
                val rms = AudioStreamState.currentRms
                val barCount = 5
                val barW = 2.6f * density
                val barGap = 2.6f * density
                val startX = orbCx + orbR + 10f * density
                barPaint.color = Color.rgb(52, 211, 153)
                for (i in 0 until barCount) {
                    val wave = (sin(animPhase + i * 0.9f) + 1f) * 0.5f
                    val barH = (5f + wave * (5f + rms * 14f)) * density
                    val bx = startX + i * (barW + barGap)
                    val top = orbCy - barH / 2f
                    canvas.drawRoundRect(bx, top, bx + barW, top + barH, barW / 2f, barW / 2f, barPaint)
                }

                // "Listening" label
                val labelX = startX + barCount * (barW + barGap) + 8f * density
                val fm = textPaint.fontMetrics
                val textY = orbCy - (fm.ascent + fm.descent) / 2f
                textPaint.color = Color.argb(245, 241, 243, 244)
                canvas.drawText("Listening", labelX, textY, textPaint)

                // 1-Tap Language chip (cycles downloaded offline languages, e.g. EN <-> TE)
                val langCode = AudioStreamState.activeLangCode
                if (langCode.isNotBlank()) {
                    val chipW = 38f * density
                    val chipH = 26f * density
                    val chipRight = w - h * 0.88f
                    val chipLeft = chipRight - chipW
                    val chipTop = orbCy - chipH / 2f
                    val chipBottom = orbCy + chipH / 2f
                    rect.set(chipLeft, chipTop, chipRight, chipBottom)
                    canvas.drawRoundRect(rect, chipH / 2f, chipH / 2f, langBgPaint)
                    val lfm = langTextPaint.fontMetrics
                    val langY = orbCy - (lfm.ascent + lfm.descent) / 2f
                    canvas.drawText(langCode.take(2).uppercase(), (chipLeft + chipRight) / 2f, langY, langTextPaint)
                }

                // Right Stop button pill
                val stopR = h * 0.28f
                val stopCx = w - h * 0.48f
                canvas.drawCircle(stopCx, orbCy, stopR, stopBgPaint)
                val sq = stopR * 0.42f
                canvas.drawRoundRect(
                    stopCx - sq,
                    orbCy - sq,
                    stopCx + sq,
                    orbCy + sq,
                    2.5f * density,
                    2.5f * density,
                    stopIconPaint
                )

                pulseHandler.removeCallbacks(pulseRunnable)
                pulseHandler.postDelayed(pulseRunnable, 45L)
            } else {
                // Compact standby waveform centered inside orb (no mic icon)
                val barCount = 3
                val barW = 2.2f * density
                val barGap = 1.8f * density
                val heights = floatArrayOf(0.38f, 0.72f, 0.38f)
                val totalBarsW = barCount * barW + (barCount - 1) * barGap
                val barsStartX = orbCx - totalBarsW / 2f
                barPaint.color = Color.WHITE
                for (i in 0 until barCount) {
                    val bh = orbR * 1.1f * heights[i]
                    val bx = barsStartX + i * (barW + barGap)
                    canvas.drawRoundRect(
                        bx,
                        orbCy - bh / 2f,
                        bx + barW,
                        orbCy + bh / 2f,
                        barW / 2f,
                        barW / 2f,
                        barPaint
                    )
                }
            }
        }
    }
}
