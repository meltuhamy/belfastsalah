package com.meltuhamy.londonsalah.widget

import android.graphics.Bitmap
import android.graphics.Color
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sqrt

/**
 * The Sea sky's text rule, ported from the "Text" part of src/lib/realSky.ts
 * line for line (apca, apcaLuminance, contrastOn, givenWay, chooseTone,
 * giveNeeded), and the card's give-way applied to a widget's picture.
 *
 * A widget cannot measure its words, so it judges them as two groups: the
 * words on the sky, above the horizon, and the prayers' row on the sea below
 * it ([settle]). One colour serves both, as on the card, and the sky gives
 * way behind each group only as much as that group needs.
 *
 * `WidgetRealSkyTest` holds this to fixtures/real-sky/text.json.
 */
object SeaText {
    enum class Tone { BLACK, WHITE }

    /** APCA's Lc for text this size. realSky.ts's TARGET_CONTRAST. */
    const val TARGET_CONTRAST = 60.0

    /** The most of the give-way any group takes. realSky.ts's GIVE_CAP. */
    const val GIVE_CAP = 0.55

    /**
     * How far the sky is taken to have given way when the colour is chosen:
     * half of what a group may take, so a colour is not chosen on the
     * strength of a give-way that would leave a smudge behind it.
     */
    const val CHOOSE_GIVE = GIVE_CAP / 2

    /** How far the give-way fades across the horizon, as a share of the height. */
    private const val FEATHER = 0.06

    private val APCA_LINEAR = DoubleArray(256) { (it / 255.0).pow(2.4) }

    /** realSky.ts's apca: lightness contrast, 0 to about 106, either way round. */
    fun apca(text: Double, bg: Double): Double {
        fun soft(y: Double) = if (y < 0.022) y + (0.022 - y).pow(1.414) else y
        val t = soft(max(0.0, text))
        val b = soft(max(0.0, bg))
        if (b > t) {
            val s = (b.pow(0.56) - t.pow(0.57)) * 1.14
            return if (s < 0.1) 0.0 else (s - 0.027) * 100
        }
        val s = (b.pow(0.65) - t.pow(0.62)) * 1.14
        return if (s > -0.1) 0.0 else -(s + 0.027) * 100
    }

    /** realSky.ts's apcaLuminance, of an ARGB colour. */
    fun apcaLuminance(colour: Int): Double =
        0.2126729 * APCA_LINEAR[Color.red(colour)] +
            0.7151522 * APCA_LINEAR[Color.green(colour)] +
            0.072175 * APCA_LINEAR[Color.blue(colour)]

    /** realSky.ts's givenWay. */
    fun givenWay(tone: Tone, bg: Double, give: Double): Double {
        if (give <= 0) return bg
        return if (tone == Tone.WHITE) {
            if (bg > 0.15) bg - give * (bg - 0.15) else bg
        } else {
            if (bg < 0.24) bg + give * (0.24 - bg) else bg
        }
    }

    private fun percentile(sorted: DoubleArray, q: Double): Double =
        if (sorted.isEmpty()) 0.0
        else sorted[min(sorted.size - 1, floor(sorted.size * q).toInt())]

    /** realSky.ts's contrastOn, with one set of luminances for both colours. */
    fun contrastOn(sorted: DoubleArray, give: Double = 0.0): Map<Tone, Double> = mapOf(
        Tone.BLACK to apca(0.0, givenWay(Tone.BLACK, percentile(sorted, 0.05), give)),
        Tone.WHITE to apca(1.0, givenWay(Tone.WHITE, percentile(sorted, 0.95), give))
    )

    class JudgedWord(val contrast: Map<Tone, Double>, val weight: Double)

    /** realSky.ts's chooseTone. */
    fun chooseTone(words: List<JudgedWord>, current: Tone?): Tone {
        var black = 0.0
        var white = 0.0
        for (word in words) {
            black += word.weight * max(0.0, TARGET_CONTRAST - word.contrast.getValue(Tone.BLACK))
            white += word.weight * max(0.0, TARGET_CONTRAST - word.contrast.getValue(Tone.WHITE))
        }
        val best = if (black <= white) Tone.BLACK else Tone.WHITE
        if (current == null) return best
        val other = if (current == Tone.BLACK) Tone.WHITE else Tone.BLACK
        val short = mapOf(Tone.BLACK to black, Tone.WHITE to white)
        return if (short.getValue(other) < short.getValue(current) * 0.7 - 8) other else current
    }

    /** realSky.ts's giveNeeded. */
    fun giveNeeded(target: Double = TARGET_CONTRAST, got: (Double) -> Double): Double {
        if (got(0.0) >= target) return 0.0
        if (got(GIVE_CAP) < target) return GIVE_CAP
        var lo = 0.0
        var hi = GIVE_CAP
        repeat(8) {
            val mid = (lo + hi) / 2
            if (got(mid) >= target) hi = mid else lo = mid
        }
        return hi
    }

    /** The sorted luminances of every second pixel each way in rows [top, bottom). */
    internal fun luminancesIn(pixels: IntArray, width: Int, top: Int, bottom: Int): DoubleArray {
        val out = ArrayList<Double>()
        var y = max(0, top)
        while (y < min(bottom, pixels.size / width)) {
            var x = 0
            while (x < width) {
                out.add(apcaLuminance(pixels[y * width + x]))
                x += 2
            }
            y += 2
        }
        return out.toDoubleArray().also { it.sort() }
    }

    /**
     * realSky.ts's dimFor: how far the prayers that are not next are faded,
     * only as far as the weakest word can spare.
     */
    fun dimFor(lowest: Double): Double = when {
        lowest >= 90 -> 0.72
        lowest >= 75 -> 0.85
        else -> 1.0
    }

    /**
     * What [settle] decided: the colour, how far each group's sky gave way,
     * and the weaker group's contrast once it had.
     */
    data class Judgement(val tone: Tone, val skyGive: Double, val seaGive: Double, val lowest: Double) {
        /** The strip's fade, as the card's --real-sky-dim. */
        val dim: Double get() = dimFor(lowest)
    }

    /**
     * Judges the words on `pixels` and gives way behind them, in place.
     * `horizonY` is the sea line as a share of the height from the bottom:
     * the words above it are read on the sky, the row below it on the sea.
     */
    fun settle(pixels: IntArray, width: Int, height: Int, horizonY: Double): Judgement {
        val line = ((1 - horizonY) * height).toInt().coerceIn(1, height - 1)
        val sky = luminancesIn(pixels, width, 0, line)
        val sea = luminancesIn(pixels, width, line, height)
        val words = listOf(
            JudgedWord(contrastOn(sky, CHOOSE_GIVE), sqrt(line.toDouble())),
            JudgedWord(contrastOn(sea, CHOOSE_GIVE), sqrt((height - line).toDouble()))
        )
        val tone = chooseTone(words, null)
        val skyGive = giveNeeded { contrastOn(sky, it).getValue(tone) }
        val seaGive = giveNeeded { contrastOn(sea, it).getValue(tone) }
        giveWay(pixels, width, height, line, tone, skyGive, seaGive)
        val lowest = min(
            contrastOn(sky, skyGive).getValue(tone),
            contrastOn(sea, seaGive).getValue(tone)
        )
        return Judgement(tone, skyGive, seaGive, lowest)
    }

    /** [settle] on a bitmap, which is changed in place when it can be. */
    fun settle(bitmap: Bitmap, horizonY: Double): Pair<Bitmap, Judgement> {
        val out = if (bitmap.isMutable) bitmap else bitmap.copy(Bitmap.Config.ARGB_8888, true)
        val pixels = IntArray(out.width * out.height)
        out.getPixels(pixels, 0, out.width, 0, 0, out.width, out.height)
        val judgement = settle(pixels, out.width, out.height, horizonY)
        out.setPixels(pixels, 0, out.width, 0, 0, out.width, out.height)
        return out to judgement
    }

    /**
     * The shader's give-way (realSkyShader.ts, "Give way to the text"):
     * behind white words the sky is pulled down toward 0.15 luminance,
     * behind black words lifted toward 0.24, only where it is past that. The
     * strength runs from the sky's to the sea's across the horizon.
     */
    private fun giveWay(
        pixels: IntArray,
        width: Int,
        height: Int,
        line: Int,
        tone: Tone,
        skyGive: Double,
        seaGive: Double
    ) {
        if (skyGive <= 0 && seaGive <= 0) return
        val feather = max(1.0, FEATHER * height)
        for (y in 0 until height) {
            val f = RealSky.smoothstep(line - feather / 2, line + feather / 2, y + 0.5)
            val give = skyGive + (seaGive - skyGive) * f
            if (give <= 0.001) continue
            for (x in 0 until width) {
                val i = y * width + x
                pixels[i] = givenWayPixel(pixels[i], tone, give)
            }
        }
    }

    private fun givenWayPixel(colour: Int, tone: Tone, give: Double): Int {
        var r = (Color.red(colour) / 255.0).pow(2.2)
        var g = (Color.green(colour) / 255.0).pow(2.2)
        var b = (Color.blue(colour) / 255.0).pow(2.2)
        val l = 0.2126 * r + 0.7152 * g + 0.0722 * b
        if (tone == Tone.WHITE) {
            if (l <= 0.15) return colour
            val k = 1 + give * (0.15 / l - 1)
            r *= k; g *= k; b *= k
        } else {
            if (l >= 0.24) return colour
            val a = give * (0.24 - l) / (1 - l)
            r += (1 - r) * a; g += (1 - g) * a; b += (1 - b) * a
        }
        fun back(c: Double) = (c.coerceIn(0.0, 1.0).pow(1 / 2.2) * 255).toInt().coerceIn(0, 255)
        return Color.argb(Color.alpha(colour), back(r), back(g), back(b))
    }
}
