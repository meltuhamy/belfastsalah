package com.meltuhamy.londonsalah.widget

import org.json.JSONObject

/**
 * How Sea's sun sets and rises (MEL-405), from the payload's `sunSink`: held
 * clear of the sea through the afternoon and sinking over the last `seconds`
 * before Maghrib, and eased up over as long after Shuruq. A port of
 * src/lib/sunSink.ts; RealSky.discElFor places the disc with it. Null in a
 * payload is the timetable's path, as before there was a sink.
 */
data class WidgetSunSink(val seconds: Double, val ease: Ease) {

    enum class Ease { SMOOTH, STEADY, PLUNGE, LINGER }

    /**
     * How much of the lift is left `u` of the way back from Maghrib through
     * the sink: 1 as it starts, 0 at Maghrib (`sinkEase`).
     */
    fun eased(u: Double): Double {
        val x = u.coerceIn(0.0, 1.0)
        return when (ease) {
            Ease.STEADY -> x
            Ease.PLUNGE -> 1 - (1 - x) * (1 - x)
            Ease.LINGER -> x * x
            Ease.SMOOTH -> x * x * (3 - 2 * x)
        }
    }

    /**
     * Whether the disc is moving on its own at this instant - rising after
     * Shuruq or sinking before Maghrib - so a widget showing it wants
     * redrawing more often than the sky alone does.
     */
    fun moving(nowMillis: Long, times: SkyTimes): Boolean {
        val span = (seconds * 1000).toLong()
        return (nowMillis >= times.shuruq && nowMillis < times.shuruq + span) ||
            (nowMillis >= times.maghrib - span && nowMillis < times.maghrib)
    }

    companion object {
        private const val MAX_SECONDS = 600.0

        /** The payload's `sunSink`, or null when it is off or absent. */
        fun parse(json: JSONObject?): WidgetSunSink? {
            if (json == null) return null
            val seconds = json.optDouble("seconds", 0.0)
            if (!seconds.isFinite() || seconds <= 0) return null
            val ease = when (json.optString("ease")) {
                "steady" -> Ease.STEADY
                "plunge" -> Ease.PLUNGE
                "linger" -> Ease.LINGER
                else -> Ease.SMOOTH
            }
            return WidgetSunSink(seconds.coerceAtMost(MAX_SECONDS), ease)
        }
    }
}
