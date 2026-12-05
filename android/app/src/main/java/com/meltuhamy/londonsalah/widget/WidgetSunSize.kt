package com.meltuhamy.londonsalah.widget

import org.json.JSONObject

/**
 * The sun size prototype (MEL-405), from the payload's `sunSize`: the sun's
 * scale at Shuruq, Duhr, Asr and Maghrib, 1 being its usual size. A port of
 * `sunScaleAt` in src/lib/sunSize.ts: each prayer's own at its time, eased
 * (smoothstep) between neighbours, and held before Shuruq and after Maghrib.
 *
 * Sky widgets scale their bloom by it (WidgetRenderer.paintSky); Sea scales
 * the disc's angular radius, and so its glare and its glint
 * (WidgetPayload.seaAt, SkyMoment.sunRadius).
 */
data class WidgetSunSize(
    val shuruq: Double,
    val duhr: Double,
    val asr: Double,
    val maghrib: Double
) {
    fun scaleAt(nowMillis: Double, times: SkyTimes): Double {
        val at = doubleArrayOf(
            times.shuruq.toDouble(), times.duhr.toDouble(),
            times.asr.toDouble(), times.maghrib.toDouble()
        )
        val scale = doubleArrayOf(shuruq, duhr, asr, maghrib)
        if (!(nowMillis > at[0])) return scale[0]
        for (i in 0 until 3) {
            if (nowMillis <= at[i + 1]) {
                val span = at[i + 1] - at[i]
                val u = if (span > 0) (nowMillis - at[i]) / span else 1.0
                val s = u * u * (3 - 2 * u)
                return scale[i] + (scale[i + 1] - scale[i]) * s
            }
        }
        return scale[3]
    }

    companion object {
        private const val MIN = 0.5
        private const val MAX = 4.0

        /** The payload's `sunSize`, or null for none - the usual size. */
        fun parse(json: JSONObject?): WidgetSunSize? {
            if (json == null) return null
            fun one(key: String): Double {
                val v = json.optDouble(key, 1.0)
                return if (v.isFinite()) v.coerceIn(MIN, MAX) else 1.0
            }
            return WidgetSunSize(one("shuruq"), one("duhr"), one("asr"), one("maghrib"))
        }
    }
}
