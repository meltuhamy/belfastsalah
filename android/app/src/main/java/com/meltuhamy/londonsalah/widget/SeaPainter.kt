package com.meltuhamy.londonsalah.widget

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RadialGradient
import android.graphics.Rect
import android.graphics.Shader
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.asin
import kotlin.math.atan
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.math.tan

/**
 * The Sea palette's picture (MEL-377): the real atmosphere and its sea, the
 * way the day card draws them, into a bitmap for the widget's ImageView.
 *
 * The web card draws this with three.js (src/lib/realSkyShader.ts). A widget
 * cannot run WebGL, so the same single-scattering atmosphere, the dawn and the
 * red twilight, the sun's bloom and the sea's glint are worked out here on the
 * CPU - at a small resolution, since the sky has no detail finer than that,
 * and scaled up. Everything it is told comes from [RealSky], the port of
 * src/lib/realSky.ts that the payload fixtures hold in step with the app.
 *
 * The picture is not animated: a widget is redrawn about every quarter hour,
 * so the sea is still and the sun is where the clock has it.
 */
object SeaPainter {

    /** Shared with the Sky palette: one binder transaction holds them all. */
    internal const val MAX_PIXELS = SkyPainter.MAX_PIXELS

    /** The atmosphere is worked out at most this wide, then scaled up. */
    private const val LOW_WIDTH = 96

    /** The stars, as SkyPainter draws them. */
    private val STARS = listOf(
        floatArrayOf(0.06f, 0.14f, 1.0f, 0.9f), floatArrayOf(0.14f, 0.38f, 0.75f, 0.6f),
        floatArrayOf(0.22f, 0.09f, 0.75f, 0.7f), floatArrayOf(0.31f, 0.26f, 1.0f, 0.8f),
        floatArrayOf(0.40f, 0.12f, 0.75f, 0.5f), floatArrayOf(0.48f, 0.34f, 0.75f, 0.6f),
        floatArrayOf(0.57f, 0.08f, 1.0f, 0.9f), floatArrayOf(0.64f, 0.22f, 0.75f, 0.6f),
        floatArrayOf(0.72f, 0.40f, 0.75f, 0.5f), floatArrayOf(0.79f, 0.13f, 1.0f, 0.8f),
        floatArrayOf(0.87f, 0.30f, 0.75f, 0.6f), floatArrayOf(0.94f, 0.10f, 0.75f, 0.7f)
    )

    /** The drawn picture, and the colours the widget's text is judged against. */
    data class Picture(val bitmap: Bitmap, val tone: SkyState)

    /**
     * The sky at `widthDp` x `heightDp`, drawn at up to `density` pixels a dp.
     * `horizonY` is the sea line, as a fraction of the height; `sunDp` is the
     * sun's diameter; `maxPixels` is less than [MAX_PIXELS] when the picture
     * shares a transaction with others (WidgetBoxes).
     */
    fun paint(
        scene: SeaScene,
        widthDp: Int,
        heightDp: Int,
        density: Float,
        horizonY: Double,
        sunDp: Float,
        maxPixels: Int = MAX_PIXELS
    ): Picture {
        val w = max(widthDp, 1)
        val h = max(heightDp, 1)
        val scale = min(density, sqrt(maxPixels.toFloat() / (w * h)))
        val width = max((w * scale).roundToInt(), 1)
        val height = max((h * scale).roundToInt(), 1)

        val lowW = max(2, min(width, LOW_WIDTH))
        val lowH = max(2, (height.toDouble() * lowW / width).roundToInt())
        val low = Bitmap.createBitmap(lowW, lowH, Bitmap.Config.ARGB_8888)
        val pixels = IntArray(lowW * lowH)
        // The sea line, in low-res pixels from the top. `horizonY` is a share
        // of the height from the bottom, as onCard takes it.
        val horizonPx = (1 - horizonY) * lowH

        renderAtmosphere(scene, pixels, lowW, lowH, horizonPx)

        // The picture as a whole, scaled to the widget. A smooth sky loses
        // nothing by being drawn small; the sun is drawn over it at full size.
        val base = Bitmap.createBitmap(lowW, lowH, Bitmap.Config.ARGB_8888)
        base.setPixels(pixels, 0, lowW, 0, 0, lowW, lowH)

        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val paint = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)
        canvas.drawBitmap(base, null, Rect(0, 0, width, height), paint)
        paint.isFilterBitmap = true

        val moment = scene.moment

        drawStars(canvas, width, height, height * horizonPx / lowH, moment.stars, scale)

        val sun = moment.sun
        val showing = RealSky.discShowing(sun.discEl, moment.sunRadius)
        if (showing > 0) {
            // On the full-size picture, where the horizon is further down in
            // pixels than on the small one the atmosphere was drawn on.
            val horizon = horizonPx * height / lowH
            val (x, y) = screenPoint(
                sun.discEl, sun.az, moment.bearing,
                width.toDouble(), RealSky.degreesPerPixel(width.toDouble(), horizon), horizon
            )
            bloom(canvas, paint, x.toFloat(), y.toFloat(),
                sunDp / 40f * scale * (moment.sunRadius / RealSky.SUN_RADIUS).toFloat(),
                sun.el, showing)
        }

        val tone = toneOf(pixels, lowW, lowH, horizonPx, moment.stars)
        return Picture(bitmap, tone)
    }

    /**
     * The stars, still, above the horizon (`horizonPx` from the top), at
     * `strength` (SkyMoment.stars). The shader has none: on the card they
     * are a layer of their own, so the GL picture gets these too.
     */
    internal fun drawStars(
        canvas: Canvas,
        width: Int,
        height: Int,
        horizonPx: Double,
        strength: Double,
        pxPerDp: Float
    ) {
        if (strength <= 0) return
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        for ((x, y, r, o) in STARS) {
            val py = y * height
            if (py >= horizonPx) continue
            paint.color = Color.WHITE
            paint.alpha = (255 * o * strength).roundToInt().coerceIn(0, 255)
            canvas.drawCircle(x * width, py, max(r * pxPerDp, 0.75f), paint)
        }
    }

    /**
     * Where the sun's disc is on a picture `width` x `height` pixels with the
     * sea line at `horizonY` (a share of the height from the bottom), for
     * the lens flare drawn over either painter's picture.
     */
    internal fun sunOnPicture(
        scene: SeaScene,
        width: Int,
        height: Int,
        horizonY: Double
    ): Pair<Float, Float> {
        val horizon = (1 - horizonY) * height
        val sun = scene.moment.sun
        val (x, y) = screenPoint(
            sun.discEl, sun.az, scene.moment.bearing, width.toDouble(),
            RealSky.degreesPerPixel(width.toDouble(), horizon), horizon
        )
        return x.toFloat() to y.toFloat()
    }

    /** Where a direction in the sky is on the picture, as the shader maps it. */
    private fun screenPoint(
        el: Double,
        az: Double,
        bearing: Double,
        width: Double,
        degPx: Double,
        horizonPx: Double
    ): Pair<Double, Double> {
        val da = ((az - bearing + 540) % 360 + 360) % 360 - 180
        return Pair(width * 0.5 + da / degPx, horizonPx - el / degPx)
    }

    // -----------------------------------------------------------------------
    // The atmosphere.

    private const val RG = 6360.0
    private const val RT = 6460.0
    private const val SAMPLES = 16
    private const val SUN_SAMPLES = 4
    private val RA = doubleArrayOf(5.802e-3, 13.558e-3, 33.1e-3)
    private const val MIE = 3.996e-3
    private const val MIE_EXT = 4.40e-3
    private val OZONE = doubleArrayOf(0.650e-3, 1.881e-3, 0.085e-3)
    private const val SUN_I = 22.0

    /** One unit vector from the eye, since the atmosphere's radius is in km. */
    private val EYE = doubleArrayOf(0.0, RG + 0.03, 0.0)

    private fun renderAtmosphere(
        scene: SeaScene,
        out: IntArray,
        width: Int,
        height: Int,
        horizonPx: Double
    ) {
        val m = scene.moment
        val sun = m.sun
        val sunDir = dirOf(sun.el, sun.az)
        // Where the glow is centred: on the disc as drawn (SkyMoment.squeeze).
        val glowDir = dirOf(sun.el + m.squeeze, sun.az)
        val discDir = dirOf(sun.discEl, sun.az)
        val sunTrans = sunTransmission(discDir)
        // Degrees straight by pixels, as the shader draws the card
        // (realSkyShader.ts), so this and SeaGl draw the same sky.
        val degPerPx = RealSky.degreesPerPixel(width.toDouble(), horizonPx)
        // Down the sea, its own scale (RealSky.seaDegreesPerPixel).
        val seaDegPerPx = RealSky.seaDegreesPerPixel(width.toDouble(), horizonPx, height - horizonPx)

        for (y in 0 until height) {
            val below = y + 0.5 > horizonPx
            val el = (horizonPx - (y + 0.5)) * (if (below) seaDegPerPx else degPerPx)
            val rayEl = min(el, 89.5)
            val sinEl = sin(rayEl * PI / 180)
            val cosEl = cos(rayEl * PI / 180)
            for (x in 0 until width) {
                val az = m.bearing + (x + 0.5 - width * 0.5) * degPerPx
                val azRad = az * PI / 180
                val rd = doubleArrayOf(
                    cosEl * sin(azRad), sinEl, -cosEl * cos(azRad)
                )
                val colour: DoubleArray
                if (el >= 0) {
                    colour = atmosphere(rd, sunDir, glowDir, m.exposure)
                    addInPlace(colour, dawn(rayEl * PI / 180, azRad, sunDir, m.fajrAge))
                    addInPlace(colour, shafaq(rayEl * PI / 180, azRad, sunDir, m.dusk))
                } else {
                    colour = sea(rd, el, degPerPx, seaDegPerPx, m, sunDir, glowDir, discDir, sunTrans)
                }

                val lit = tonemap(colour)
                val floor = nightFloor(1.0 - (y + 0.5) / height, el < 0)
                out[y * width + x] = Color.rgb(
                    (max(lit[0], floor[0]) * 255).roundToInt().coerceIn(0, 255),
                    (max(lit[1], floor[1]) * 255).roundToInt().coerceIn(0, 255),
                    (max(lit[2], floor[2]) * 255).roundToInt().coerceIn(0, 255)
                )
            }
        }
    }

    /**
     * The sky along `rd`, lit by the sun at `sun`, its glow - the scattering's
     * phase - centred on `glow` (realSkyShader.ts's `uGlow`).
     */
    private fun atmosphere(
        rd: DoubleArray,
        sun: DoubleArray,
        glow: DoubleArray,
        exposure: Double
    ): DoubleArray {
        val tMax = hit(EYE, rd, RT)[1]
        var odR = 0.0
        var odG = 0.0
        var odB = 0.0
        var sRr = 0.0
        var sRg = 0.0
        var sRb = 0.0
        var sMr = 0.0
        var sMg = 0.0
        var sMb = 0.0

        for (i in 0 until SAMPLES) {
            val a = i.toDouble() / SAMPLES
            val b = (i + 1).toDouble() / SAMPLES
            val t0 = tMax * a * a
            val t1 = tMax * b * b
            val dt = t1 - t0
            val p = doubleArrayOf(
                EYE[0] + rd[0] * (t0 + dt * 0.5),
                EYE[1] + rd[1] * (t0 + dt * 0.5),
                EYE[2] + rd[2] * (t0 + dt * 0.5)
            )
            val density = densityOf(length(p) - RG)
            odR += density[0] * dt
            odG += density[1] * dt
            odB += density[2] * dt
            if (hit(p, sun, RG)[0] > 0) continue

            val lt = hit(p, sun, RT)[1]
            val ls = lt / SUN_SAMPLES
            var lodR = 0.0
            var lodG = 0.0
            var lodB = 0.0
            for (j in 0 until SUN_SAMPLES) {
                val q = doubleArrayOf(
                    p[0] + sun[0] * ls * (j + 0.5),
                    p[1] + sun[1] * ls * (j + 0.5),
                    p[2] + sun[2] * ls * (j + 0.5)
                )
                val d = densityOf(length(q) - RG)
                lodR += d[0] * ls
                lodG += d[1] * ls
                lodB += d[2] * ls
            }
            val at = expTau(odR + lodR, odG + lodG, odB + lodB)
            sRr += density[0] * dt * at[0]
            sRg += density[0] * dt * at[1]
            sRb += density[0] * dt * at[2]
            sMr += density[1] * dt * at[0]
            sMg += density[1] * dt * at[1]
            sMb += density[1] * dt * at[2]
        }

        val mu = dot(rd, glow)
        val pR = 3.0 / (16 * PI) * (1 + mu * mu)
        val g = 0.8
        val pM = 3.0 / (8 * PI) * ((1 - g * g) * (1 + mu * mu)) /
            ((2 + g * g) * (1 + g * g - 2 * g * mu).pow(1.5))

        return doubleArrayOf(
            SUN_I * (sRr * RA[0] * pR + sMr * MIE * RealSky.HAZE * pM) * exposure,
            SUN_I * (sRg * RA[1] * pR + sMg * MIE * RealSky.HAZE * pM) * exposure,
            SUN_I * (sRb * RA[2] * pR + sMb * MIE * RealSky.HAZE * pM) * exposure
        )
    }

    private fun sunTransmission(disc: DoubleArray): DoubleArray {
        var d = disc
        if (d[1] < 0.002) {
            val horizontal = hypot(d[0], d[2])
            d = normalize(doubleArrayOf(d[0], 0.002 * horizontal, d[2]))
        }
        val lt = hit(EYE, d, RT)[1]
        val ls = lt / SUN_SAMPLES
        var odR = 0.0
        var odG = 0.0
        var odB = 0.0
        for (j in 0 until SUN_SAMPLES) {
            val q = doubleArrayOf(
                EYE[0] + d[0] * ls * (j + 0.5),
                EYE[1] + d[1] * ls * (j + 0.5),
                EYE[2] + d[2] * ls * (j + 0.5)
            )
            val density = densityOf(length(q) - RG)
            odR += density[0] * ls
            odG += density[1] * ls
            odB += density[2] * ls
        }
        return expTau(odR, odG, odB)
    }

    /** Fajr's false dawn and its white thread, as realSkyShader.ts's dawn(). */
    private fun dawn(el: Double, az: Double, sun: DoubleArray, age: Double): DoubleArray {
        val se = asin(sun[1].coerceIn(-1.0, 1.0)) * 180 / PI
        val saz = atan2(sun[0], -sun[2])
        val a = (mod(az - saz + PI, 2 * PI) - PI) * 180 / PI
        val e = el * 180 / PI
        val morning = RealSky.smoothstep(-0.05, 0.05, sun[0])
        val td = morning * RealSky.smoothstep(-19.6, -17.7, se) *
            (1 - RealSky.smoothstep(-12.5, -9.0, se))
        val pulse = exp(-((age - 1.2) / 1.8).pow(2))
        val reach = 40.0 + 40.0 * RealSky.smoothstep(-18.5, -13.0, se)
        val spread = exp(-(a / reach).pow(2))
        val band = 0.22 * exp(-e / (1.6 + 2.5 * RealSky.smoothstep(-18.0, -12.0, se)))
        val line = 0.5 * exp(-((e - 0.3) / 0.4).pow(2)) * (1 + 0.9 * pulse)
        val warm = RealSky.smoothstep(-16.0, -11.0, se)
        val tint = doubleArrayOf(
            lerp(0.80, 1.00, warm), lerp(0.87, 0.84, warm), lerp(1.00, 0.70, warm)
        )
        val scale = spread * td * (band + line)
        val out = doubleArrayOf(tint[0] * scale, tint[1] * scale, tint[2] * scale)

        // The zodiacal light: a pillar up from the sun's place before Fajr.
        val zd = morning * RealSky.smoothstep(-32.0, -26.0, se) *
            (1 - RealSky.smoothstep(-20.5, -18.3, se))
        val ax = 1.12
        val vx = a
        val vy = e - se
        val sAx = vx * cos(ax) + vy * sin(ax)
        val pp = -vx * sin(ax) + vy * cos(ax)
        val w = 4.0 + 0.32 * max(sAx, 0.0)
        val zl = (if (sAx > 0) exp(-sAx / 34.0) else 0.0) *
            exp(-pp * pp / (w * w)) * 0.16 * zd *
            RealSky.smoothstep(-0.5, 4.0, e)
        addInPlace(out, doubleArrayOf(0.86 * zl, 0.87 * zl, 0.92 * zl))
        return out
    }

    /** Maghrib to Isha: the red twilight narrows, sinks and deepens. */
    private fun shafaq(el: Double, az: Double, sun: DoubleArray, dusk: Double): DoubleArray {
        if (dusk <= 0 || dusk >= 1) return doubleArrayOf(0.0, 0.0, 0.0)
        val f = dusk
        val saz = atan2(sun[0], -sun[2])
        val a = (mod(az - saz + PI, 2 * PI) - PI) * 180 / PI
        val e = el * 180 / PI
        val width = lerp(55.0, 9.0, f)
        val height = lerp(5.5, 0.9, f)
        val glow = exp(-(a / width).pow(2)) * exp(-e / height)
        val warm = RealSky.smoothstep(0.0, 0.5, f)
        val deep = RealSky.smoothstep(0.5, 1.0, f)
        val tint = doubleArrayOf(
            lerp(lerp(1.0, 0.95, warm), 0.75, deep),
            lerp(lerp(0.62, 0.30, warm), 0.10, deep),
            lerp(lerp(0.28, 0.14, warm), 0.07, deep)
        )
        val strength = 0.55 * RealSky.smoothstep(0.0, 0.3, f) * (1 - f).pow(0.45)
        val scale = glow * strength
        return doubleArrayOf(tint[0] * scale, tint[1] * scale, tint[2] * scale)
    }

    /** The sea below the horizon: the sky reflected, and the sun's glint. */
    private fun sea(
        rd: DoubleArray,
        el: Double,
        degPerPx: Double,
        seaDegPerPx: Double,
        moment: SkyMoment,
        sunDir: DoubleArray,
        glowDir: DoubleArray,
        discDir: DoubleArray,
        transIn: DoubleArray
    ): DoubleArray {
        val sun = moment.sun
        val dist = 30.0 / max(-rd[1], 1e-4)
        val px = rd[0] * dist
        val pz = rd[2] * dist
        val forward = normalize2(rd[0], rd[2])
        val rightX = -forward[1]
        val rightZ = forward[0]
        val across = dist * degPerPx * PI / 180
        val along = dist * seaDegPerPx * PI / 180 / max(-rd[1], 1e-3)
        val sig2 = (0.003 + 0.00512 * RealSky.WIND) * 0.5
        val amp = sqrt(2 * sig2 / 5)
        var slopeX = 0.0
        var slopeZ = 0.0
        var cxx = 1e-6
        var czz = 1e-6
        var cxz = 0.0
        val time = moment.sun.el * 0.0 // still: the sea is not animated on a widget

        // Five trains of wind waves, 20 m down to about 1 m.
        for (i in 0 until 5) {
            val k = 0.31 * 2.13.pow(i)
            val th = 0.35 + 0.6 * sin(i * 2.39996)
            val dx = cos(th)
            val dz = sin(th)
            val pdx = -dz
            val pdz = dx
            val fp = hypot(
                across * (dx * rightX + dz * rightZ),
                along * (dx * forward[0] + dz * forward[1])
            )
            val g = 1 - RealSky.smoothstep(0.04, 0.16, fp * k / (2 * PI))
            if (g > 0.001) {
                val qx = ((px * dx + pz * dz) - sqrt(9.8 / k) * time) * (k / (2 * PI)) + i * 17.3
                val qz = ((px * pdx + pz * pdz) * 0.6) * (k / (2 * PI)) + i * 5.1
                val gr = noiseGrad(qx, qz)
                slopeX += g * amp * 0.5 * (gr[0] * dx + 0.6 * gr[1] * pdx)
                slopeZ += g * amp * 0.5 * (gr[0] * dz + 0.6 * gr[1] * pdz)
            }
            val v = (1 - g * 0.25) * amp * amp * 0.5
            cxx += v * dx * dx
            czz += v * dz * dz
            cxz += v * dx * dz
        }

        // Under them a slow swell, 18 to 50 m, so the light drifts.
        for (i in 0 until 3) {
            val k = 2 * PI / (50.0 / 1.65.pow(i))
            val th = -1.25 + 0.55 * i
            val dx = sin(th)
            val dz = -cos(th)
            val fp = hypot(
                across * (dx * rightX + dz * rightZ),
                along * (dx * forward[0] + dz * forward[1])
            )
            val g = 1 - RealSky.smoothstep(0.2, 0.45, fp * k / (2 * PI))
            val wander = noiseGrad(
                px * (0.012 / (1.0 + i)) + i * 7.1,
                pz * (0.012 / (1.0 + i)) + i * 3.7
            )[0] * 1.4
            val phase = (px * dx + pz * dz) * k - sqrt(9.8 * k) * time + i * 2.1 + wander
            slopeX += g * 0.02 * dx * cos(phase)
            slopeZ += g * 0.02 * dz * cos(phase)
        }

        val n = normalize(doubleArrayOf(-slopeX, 1.0, -slopeZ))

        // The sky it reflects, a little above the mirror point, never flat night.
        var rx = rd[0] - 2 * dot(rd, n) * n[0]
        var ry = rd[1] - 2 * dot(rd, n) * n[1]
        var rz = rd[2] - 2 * dot(rd, n) * n[2]
        ry = max(ry, 0.0) + 0.04
        val r = normalize(doubleArrayOf(rx, ry, rz))
        val reflected = atmosphere(r, sunDir, glowDir, moment.exposure)
        val floor = doubleArrayOf(0.014, 0.018, 0.07)
        val refl = doubleArrayOf(
            max(reflected[0], floor[0]),
            max(reflected[1], floor[1]),
            max(reflected[2], floor[2])
        )
        val f = 0.02 + 0.56 * (1 - RealSky.clamp(dot(doubleArrayOf(-rd[0], -rd[1], -rd[2]), n), 0.0, 1.0)).pow(5)
        val col = doubleArrayOf(
            lerp(refl[0] * 0.03, refl[0], f),
            lerp(refl[1] * 0.075, refl[1], f),
            lerp(refl[2] * 0.095, refl[2], f)
        )

        // The sun in the water: the share of facets tilted to send the disc
        // to the eye. Only while some of the disc is above the horizon.
        // The shader's asin(uDisc.y) is the disc's height itself.
        val seed = sun.discEl.coerceIn(-90.0, 90.0)
        val covering = RealSky.clamp(
            (seed + moment.sunRadius) / (2 * moment.sunRadius), 0.0, 1.0
        )
        val trans = doubleArrayOf(
            transIn[0] * covering, transIn[1] * covering, transIn[2] * covering
        )
        if (trans[0] + trans[1] + trans[2] > 0) {
            val sr = moment.sunRadius * PI / 180
            val h = normalize(doubleArrayOf(
                discDir[0] - rd[0], discDir[1] - rd[1], discDir[2] - rd[2]
            ))
            val dvx = -h[0] / h[1] - slopeX
            val dvz = -h[2] / h[1] - slopeZ
            val sd = sr * 0.5
            val a = cxx + sd * sd
            val c = czz + sd * sd
            val b = cxz
            val det = max(a * c - b * b, 1e-12)
            val q = (c * dvx * dvx - 2 * b * dvx * dvz + a * dvz * dvz) / det
            val pr = exp(-0.5 * q) / (2 * PI * sqrt(det))
            val fs = 0.02 + 0.98 * (1 - RealSky.clamp(dot(h, discDir), 0.0, 1.0)).pow(5)
            val energy = SUN_I * 2 * PI * sr * sr
            val glint = moment.exposure * energy * fs * pr /
                (4 * max(-rd[1], 0.01) * h[1].pow(4))
            col[0] += trans[0] * glint
            col[1] += trans[1] * glint
            col[2] += trans[2] * glint
        }
        return col
    }

    // -----------------------------------------------------------------------
    // The picture's finishing.

    /** ACES, then the sRGB curve, as realSkyShader.ts does it. */
    private fun tonemap(colour: DoubleArray): DoubleArray = DoubleArray(3) { i ->
        val x = colour[i]
        if (!x.isFinite()) return@DoubleArray 0.0
        val aces = RealSky.clamp(
            (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0
        )
        aces.pow(1 / 2.2)
    }

    /**
     * The card's night floor: a dim blue that no exposure can go under, from
     * the top of the sky to the horizon, darker on the sea.
     */
    private fun nightFloor(v: Double, belowHorizon: Boolean): DoubleArray {
        val t = RealSky.clamp(v, 0.0, 1.0)
        val out = doubleArrayOf(
            lerp(0.075, 0.022, t), lerp(0.085, 0.030, t), lerp(0.160, 0.075, t)
        )
        if (belowHorizon) for (i in 0..2) out[i] *= 0.6
        return out
    }

    /** The sun's bloom: a wide wash and a white-hot core, screen-blended. */
    private fun bloom(
        canvas: Canvas,
        paint: Paint,
        cx: Float,
        cy: Float,
        k: Float,
        el: Double,
        strength: Double
    ) {
        val warm = (el / 20.0).coerceIn(0.0, 1.0)
        val r = (255 * (0.65 + 0.35 * warm)).roundToInt().coerceIn(0, 255)
        val g = (158 + 89 * warm + 8).roundToInt().coerceIn(0, 255)
        val b = (74 + 146 * warm).roundToInt().coerceIn(0, 255)
        paint.xfermode = PorterDuffXfermode(PorterDuff.Mode.SCREEN)
        // A wide, faint wash, and the bloom itself: a white-hot core fading
        // through the sun's colour. Smaller than the card's, which is 40dp on
        // 380: a widget's sun is sized to its own shorter side. No ghosts:
        // held still at this size they read as circles, not as a lens.
        radial(
            canvas, paint, cx, cy, 60f * k,
            intArrayOf(argb(0.16 * strength, 255, 250, 232), argb(0.0, 255, 250, 232)),
            floatArrayOf(0f, 1f)
        )
        radial(
            canvas, paint, cx, cy, 30f * k,
            intArrayOf(
                argb(strength, 255, 255, 255),
                argb(0.94 * strength, 255, 255, 255),
                argb(0.86 * strength, r, g, b),
                argb(0.45 * strength, r, g, b),
                argb(0.18 * strength, r, g, b),
                argb(0.06 * strength, r, g, b),
                argb(0.0, r, g, b)
            ),
            floatArrayOf(0f, 0.1f, 0.2f, 0.35f, 0.55f, 0.78f, 1f)
        )
        paint.xfermode = null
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
        paint.alpha = 255
        paint.shader = RadialGradient(cx, cy, radius, colours, stops, Shader.TileMode.CLAMP)
        canvas.drawCircle(cx, cy, radius, paint)
        paint.shader = null
    }

    private fun argb(alpha: Double, r: Int, g: Int, b: Int): Int =
        Color.argb((alpha.coerceIn(0.0, 1.0) * 255).roundToInt(), r, g, b)

    // -----------------------------------------------------------------------
    // The tone the widget's text is read against.

    /**
     * The painted sky's worst contrast for black and for white, from a
     * handful of rows above the horizon, as sky.ts judges the painted
     * gradient: a point between colours can be darker than either. Also the
     * three colours SkyPainter would have put in SkyState, for the highlight's
     * own test.
     */
    private fun toneOf(
        pixels: IntArray,
        width: Int,
        height: Int,
        horizonPx: Double,
        stars: Double
    ): SkyState {
        var blackWorst = Double.MAX_VALUE
        var whiteWorst = Double.MAX_VALUE
        val last = min(height - 1, max(0, floor(horizonPx).toInt()))
        var row = 0
        while (row <= last) {
            var r = 0.0
            var g = 0.0
            var b = 0.0
            var n = 0
            for (x in 0 until width step 2) {
                val c = pixels[row * width + x]
                r += Color.red(c)
                g += Color.green(c)
                b += Color.blue(c)
                n++
            }
            val colour = Color.rgb(
                (r / n).roundToInt().coerceIn(0, 255),
                (g / n).roundToInt().coerceIn(0, 255),
                (b / n).roundToInt().coerceIn(0, 255)
            )
            blackWorst = min(blackWorst, contrastRatio(Color.BLACK, colour))
            whiteWorst = min(whiteWorst, contrastRatio(Color.WHITE, colour))
            row += 3
        }
        fun band(from: Double, to: Double): String {
            var r = 0.0
            var g = 0.0
            var b = 0.0
            var n = 0
            for (y in (from * height).toInt() until (to * height).toInt().coerceAtLeast(1)) {
                if (y > last) break
                for (x in 0 until width step 3) {
                    val c = pixels[y * width + x]
                    r += Color.red(c)
                    g += Color.green(c)
                    b += Color.blue(c)
                    n++
                }
            }
            if (n == 0) return "#000000"
            fun hex(v: Double) = (v / n).roundToInt().coerceIn(0, 255)
                .toString(16).padStart(2, '0')
            return "#${hex(r)}${hex(g)}${hex(b)}"
        }
        return SkyState(
            top = band(0.0, 0.12),
            mid = band(0.35, 0.55),
            horizon = band(0.8, 1.0),
            lightText = whiteWorst >= blackWorst,
            sun = null,
            night = stars,
            light = SkyLight(0.0, 0.0, FajrThread(0.5, 0.0, 0.0, 0.0, 0.0, 0.0, "228, 220, 255"))
        )
    }

    /**
     * The colours the highlight is judged against, for a picture already
     * drawn and settled: the whole picture, sea included, since the times
     * sit on the sea. The words' colour is SeaText's; this one's is replaced.
     */
    fun toneOfBitmap(bitmap: Bitmap): SkyState {
        val pixels = IntArray(bitmap.width * bitmap.height)
        bitmap.getPixels(pixels, 0, bitmap.width, 0, 0, bitmap.width, bitmap.height)
        return toneOf(pixels, bitmap.width, bitmap.height, bitmap.height.toDouble(), 0.0)
    }

    private fun contrastRatio(a: Int, b: Int): Double {
        val x = luminance(a)
        val y = luminance(b)
        return (max(x, y) + 0.05) / (min(x, y) + 0.05)
    }

    private fun luminance(colour: Int): Double {
        fun channel(c: Int): Double {
            val v = c / 255.0
            return if (v <= 0.04045) v / 12.92 else ((v + 0.055) / 1.055).pow(2.4)
        }
        return 0.2126 * channel(Color.red(colour)) +
            0.7152 * channel(Color.green(colour)) +
            0.0722 * channel(Color.blue(colour))
    }

    // -----------------------------------------------------------------------
    // Small maths, as realSkyShader.ts has it.

    private fun dirOf(el: Double, az: Double): DoubleArray {
        val e = el * PI / 180
        val a = az * PI / 180
        return doubleArrayOf(cos(e) * sin(a), sin(e), -cos(e) * cos(a))
    }

    private fun densityOf(height: Double): DoubleArray = doubleArrayOf(
        exp(-height / 8.0), exp(-height / 1.2),
        max(0.0, 1.0 - abs(height - 25.0) / 15.0)
    )

    /** Rayleigh, Mie and ozone extinction of an optical depth. */
    private fun expTau(odR: Double, odG: Double, odB: Double): DoubleArray = doubleArrayOf(
        exp(-(RA[0] * odR + MIE_EXT * RealSky.HAZE * odG + OZONE[0] * odB)),
        exp(-(RA[1] * odR + MIE_EXT * RealSky.HAZE * odG + OZONE[1] * odB)),
        exp(-(RA[2] * odR + MIE_EXT * RealSky.HAZE * odG + OZONE[2] * odB))
    )

    private fun hit(o: DoubleArray, d: DoubleArray, r: Double): DoubleArray {
        val b = o[0] * d[0] + o[1] * d[1] + o[2] * d[2]
        val lo = length(o)
        val c = (lo - r) * (lo + r)
        val h2 = b * b - c
        if (h2 < 0) return doubleArrayOf(-1.0, -1.0)
        val h = sqrt(h2)
        return doubleArrayOf(-b - h, -b + h)
    }

    private fun length(v: DoubleArray) = sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])

    private fun dot(a: DoubleArray, b: DoubleArray) = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

    private fun normalize(v: DoubleArray): DoubleArray {
        val l = length(v)
        return if (l == 0.0) v else doubleArrayOf(v[0] / l, v[1] / l, v[2] / l)
    }

    private fun normalize2(x: Double, y: Double): DoubleArray {
        val l = hypot(x, y)
        return if (l == 0.0) doubleArrayOf(1.0, 0.0) else doubleArrayOf(x / l, y / l)
    }

    private fun addInPlace(into: DoubleArray, add: DoubleArray) {
        into[0] += add[0]
        into[1] += add[1]
        into[2] += add[2]
    }

    private fun lerp(a: Double, b: Double, f: Double) = a + (b - a) * f

    private fun mod(x: Double, y: Double) = x - y * floor(x / y)

    private fun fract(x: Double) = x - floor(x)

    /** A random gradient per lattice point, without sin(), as the shader has it. */
    private fun hash2(x0: Double, y0: Double): DoubleArray {
        val ax = mod(x0, 289.0)
        val ay = mod(y0, 289.0)
        val p0 = fract(ax * 0.1031)
        val p1 = fract(ay * 0.1030)
        val p2 = fract(ax * 0.0973)
        val d = p0 * (p1 + 33.33) + p1 * (p2 + 33.33) + p2 * (p0 + 33.33)
        val x = p0 + d
        val y = p1 + d
        val z = p2 + d
        return doubleArrayOf(
            -1.0 + 2.0 * fract((x + y) * z),
            -1.0 + 2.0 * fract((x + z) * y)
        )
    }

    /** Gradient noise and its derivative, after Inigo Quilez. */
    private fun noiseGrad(x: Double, y: Double): DoubleArray {
        val ix = floor(x)
        val iy = floor(y)
        val fx = x - ix
        val fy = y - iy
        val ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
        val uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
        val dux = 30 * fx * fx * (fx * (fx - 2) + 1)
        val duy = 30 * fy * fy * (fy * (fy - 2) + 1)
        val ga = hash2(ix, iy)
        val gb = hash2(ix + 1, iy)
        val gc = hash2(ix, iy + 1)
        val gd = hash2(ix + 1, iy + 1)
        val va = ga[0] * fx + ga[1] * fy
        val vb = gb[0] * (fx - 1) + gb[1] * fy
        val vc = gc[0] * fx + gc[1] * (fy - 1)
        val vd = gd[0] * (fx - 1) + gd[1] * (fy - 1)
        val sum = va - vb - vc + vd
        return doubleArrayOf(
            ga[0] + ux * (gb[0] - ga[0]) + uy * (gc[0] - ga[0]) +
                ux * uy * (ga[0] - gb[0] - gc[0] + gd[0]) +
                dux * (uy * sum + vb - va),
            ga[1] + ux * (gb[1] - ga[1]) + uy * (gc[1] - ga[1]) +
                ux * uy * (ga[1] - gb[1] - gc[1] + gd[1]) +
                duy * (ux * sum + vc - va)
        )
    }
}
