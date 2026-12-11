package com.meltuhamy.londonsalah.widget

import android.graphics.Bitmap
import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RadialGradient
import android.graphics.Shader
import kotlin.math.max
import kotlin.math.min

/**
 * Sea's lens flare and the sun's glowing core, drawn over the picture once
 * the words have been judged and the sky has given way behind them: the
 * give-way darkens the whole sky, and left under it the disc came out a flat
 * grey (MEL-405). iOS's `SeaLensFlare` (PrayerWidgetView.swift), which this
 * ports. Sky's flare, SkyPainter's, is unchanged.
 *
 * Fewer ghosts than Sky's row of discs, of different kinds and blurred,
 * sized from the widget: specks, rings whose rim runs blue to rose, a faint
 * green haze and a soft iris. The core is white-hot, its edge warming a
 * little as the sun gets low, and drawn above the horizon only.
 */
internal object SeaFlare {

    private enum class Kind { SPECK, RING, HAZE, IRIS }

    /** `at` along the line from the sun through the middle; `size` a share of the shorter side. */
    private data class Ghost(val at: Float, val size: Float, val strength: Double, val kind: Kind)

    private val GHOSTS = listOf(
        Ghost(0.38f, 0.035f, 0.30, Kind.SPECK),
        Ghost(0.72f, 0.16f, 0.10, Kind.RING),
        Ghost(1.12f, 0.07f, 0.10, Kind.IRIS),
        Ghost(1.38f, 0.30f, 0.05, Kind.HAZE),
        Ghost(1.75f, 0.045f, 0.18, Kind.SPECK),
        Ghost(2.1f, 0.34f, 0.05, Kind.RING)
    )

    /**
     * The core's strength and reach (of the disc's radius): part see-through
     * and fading softly past the disc's edge, so the shader's sun shows
     * through it. Opaque with a crisp edge it looked pasted on.
     */
    private const val CORE = 0.7
    private const val CORE_REACH = 1.2f

    private val WARM = doubleArrayOf(1.0, 0.93, 0.82)
    private val BLUE = doubleArrayOf(0.62, 0.82, 1.0)
    private val ROSE = doubleArrayOf(1.0, 0.74, 0.62)
    private val GREEN = doubleArrayOf(0.72, 1.0, 0.84)
    private val WHITE = doubleArrayOf(1.0, 1.0, 1.0)

    /**
     * On `bitmap`, about a sun at (`sunX`, `sunY`) in its pixels. `radius`
     * is the disc's in pixels, 0 for no core (the CPU painter draws its own
     * bloom); `horizon` the sea line's distance from the top, in pixels;
     * `elevation` the sun's height in degrees.
     */
    fun draw(
        bitmap: Bitmap,
        sunX: Float,
        sunY: Float,
        widthDp: Int,
        on: Double,
        radius: Float,
        horizon: Float,
        elevation: Double
    ) {
        if (on <= 0 || !bitmap.isMutable) return
        val canvas = Canvas(bitmap)
        val scale = bitmap.width.toFloat() / max(widthDp, 1)
        val short = min(bitmap.width, bitmap.height).toFloat()
        val middleX = bitmap.width / 2f
        val middleY = bitmap.height / 2f
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        paint.xfermode = PorterDuffXfermode(PorterDuff.Mode.SCREEN)

        // The glow the disc sits in, so it reads as light.
        radial(
            canvas, paint, sunX, sunY, short * 0.28f,
            intArrayOf(
                colour(WARM, 0.22 * on), colour(WARM, 0.07 * on),
                colour(WARM, 0.015 * on), colour(WARM, 0.0)
            ),
            floatArrayOf(0f, 0.25f, 0.6f, 1f)
        )

        // The disc's core, above the horizon only.
        if (radius > 0 && horizon > 0) {
            val high = (elevation / 8).coerceIn(0.0, 1.0)
            val centre = mix(doubleArrayOf(1.0, 0.97, 0.88), WHITE, high)
            val rim = mix(doubleArrayOf(1.0, 0.8, 0.6), WARM, high)
            val core = Paint(Paint.ANTI_ALIAS_FLAG)
            core.alpha = 255
            canvas.save()
            canvas.clipRect(0f, 0f, bitmap.width.toFloat(), horizon)
            core.shader = RadialGradient(
                sunX, sunY, radius * CORE_REACH,
                intArrayOf(
                    colour(centre, CORE * on), colour(centre, CORE * 0.85 * on),
                    colour(rim, CORE * 0.35 * on), colour(rim, 0.0)
                ),
                floatArrayOf(0f, 0.45f, 0.78f, 1f),
                Shader.TileMode.CLAMP
            )
            canvas.drawCircle(sunX, sunY, radius * CORE_REACH, core)
            canvas.restore()
        }

        for (ghost in GHOSTS) {
            val d = max(4f * scale, ghost.size * short)
            val r = d / 2
            val x = sunX + (middleX - sunX) * ghost.at
            val y = sunY + (middleY - sunY) * ghost.at
            val s = ghost.strength * on
            val blur = if (ghost.kind == Kind.SPECK) d * 0.15f else d * 0.06f
            paint.maskFilter = if (blur >= 0.5f) BlurMaskFilter(blur, BlurMaskFilter.Blur.NORMAL) else null
            when (ghost.kind) {
                Kind.SPECK -> radial(
                    canvas, paint, x, y, r,
                    intArrayOf(colour(WHITE, s), colour(ROSE, s * 0.4), colour(ROSE, 0.0)),
                    floatArrayOf(0f, 0.5f, 1f)
                )
                // A faint inside and a rim that runs blue to rose, as glass splits it.
                Kind.RING -> radial(
                    canvas, paint, x, y, r,
                    intArrayOf(
                        colour(BLUE, s * 0.15), colour(BLUE, s * 0.25), colour(BLUE, s),
                        colour(ROSE, s), colour(ROSE, 0.0)
                    ),
                    floatArrayOf(0f, 0.7f, 0.84f, 0.92f, 1f)
                )
                Kind.HAZE -> radial(
                    canvas, paint, x, y, r,
                    intArrayOf(colour(GREEN, s), colour(GREEN, s * 0.6), colour(GREEN, 0.0)),
                    floatArrayOf(0f, 0.6f, 1f)
                )
                Kind.IRIS -> {
                    paint.shader = RadialGradient(
                        x, y, r,
                        intArrayOf(colour(ROSE, s * 0.35), colour(ROSE, s * 0.7)),
                        floatArrayOf(0f, 1f),
                        Shader.TileMode.CLAMP
                    )
                    canvas.drawPath(iris(x, y, r), paint)
                }
            }
        }
    }

    /** The camera's iris, as the card clips it: a hexagon `r` either side of (cx, cy). */
    private fun iris(cx: Float, cy: Float, r: Float): Path {
        val d = r * 2
        val left = cx - r
        val top = cy - r
        return Path().apply {
            moveTo(left + 0.25f * d, top + 0.03f * d)
            lineTo(left + 0.75f * d, top + 0.03f * d)
            lineTo(left + d, top + 0.5f * d)
            lineTo(left + 0.75f * d, top + 0.97f * d)
            lineTo(left + 0.25f * d, top + 0.97f * d)
            lineTo(left, top + 0.5f * d)
            close()
        }
    }

    private fun radial(
        canvas: Canvas,
        paint: Paint,
        cx: Float,
        cy: Float,
        radius: Float,
        colours: IntArray,
        stops: FloatArray
    ) {
        if (radius <= 0f) return
        paint.shader = RadialGradient(cx, cy, radius, colours, stops, Shader.TileMode.CLAMP)
        canvas.drawCircle(cx, cy, radius, paint)
    }

    private fun mix(a: DoubleArray, b: DoubleArray, t: Double) =
        DoubleArray(3) { a[it] + (b[it] - a[it]) * t }

    private fun colour(rgb: DoubleArray, alpha: Double): Int = Color.argb(
        (alpha.coerceIn(0.0, 1.0) * 255).toInt(),
        (rgb[0] * 255).toInt(), (rgb[1] * 255).toInt(), (rgb[2] * 255).toInt()
    )
}
