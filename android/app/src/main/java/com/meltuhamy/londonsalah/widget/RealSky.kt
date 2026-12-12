package com.meltuhamy.londonsalah.widget

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.asin
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin

/** Where a timetable's sky is seen from: realSky.ts's SKY_PLACES. */
data class Place(val lat: Double, val lon: Double)

/**
 * The times around a day the sky is fitted to: the day's own, and the night
 * either side of it. Matches SkyTimes in src/lib/realSky.ts.
 */
data class SkyTimes(
    val prevIsha: Long,
    val fajr: Long,
    val shuruq: Long,
    val duhr: Long,
    val asr: Long,
    val maghrib: Long,
    val isha: Long,
    val nextFajr: Long
) {
    val anchors: LongArray
        get() = longArrayOf(prevIsha, fajr, shuruq, maghrib, isha, nextFajr)
}

/** The sun as drawn: realSky.ts's ShownSun. Angles in degrees. */
data class ShownSun(val el: Double, val discEl: Double, val az: Double, val trueEl: Double)

/** A direction in the sky. */
data class SkyPosition(val el: Double, val az: Double)

/** Everything the atmosphere is told about the moment. */
data class SkyMoment(
    val sun: ShownSun,
    val bearing: Double,
    val exposure: Double,
    val fajrAge: Double,
    val dusk: Double,
    val stars: Double,
    /**
     * The disc's angular radius: [RealSky.SUN_RADIUS] unless the sun size
     * prototype (MEL-405, WidgetSunSize) says otherwise. Not in realSky.ts's
     * moment: the card works it out each frame.
     */
    val sunRadius: Double = RealSky.SUN_RADIUS,
    /**
     * How far [RealSky.underCeiling] moved the disc for the box it is drawn
     * in (MEL-405): the sky's glow is centred on the disc where it is drawn,
     * `sun.el + squeeze`, as the card's `uGlow`, while its colours keep the
     * real sun. 0 until a box is known.
     */
    val squeeze: Double = 0.0
)

/**
 * The model of Sea's sky (MEL-377): a line-by-line port of src/lib/realSky.ts,
 * so the widgets draw the same sky the day card does. WidgetRealSkyTest holds
 * it to the fixtures under fixtures/real-sky, written by TypeScript from its
 * own answer.
 *
 * Angles are degrees and instants epoch milliseconds; azimuths run clockwise
 * from north, 0 to 360.
 */
object RealSky {

    const val SUN_RADIUS = 1.6
    const val FIELD_OF_VIEW = 130.0
    const val HAZE = 1.1
    const val BLOOM = 0.35
    const val WIND = 2.0
    const val FAJR_ANGLE = -18.0
    const val ISHA_ANGLE = -17.0

    private const val RAD = PI / 180.0
    private const val MINUTE = 60_000.0
    private const val DAY = 86_400_000.0

    /** The real sky's plan, from the payload's ten point times. */
    fun skyTimesFor(days: List<LongArray>, index: Int): SkyTimes? {
        val day = days.getOrNull(index) ?: return null
        val previous = days.getOrNull(index - 1)
        val next = days.getOrNull(index + 1)
        if (day.size < 9) return null
        val fajr = day[1]
        val isha = day[8]
        return SkyTimes(
            prevIsha = previous?.getOrNull(8) ?: (isha - DAY.toLong()),
            fajr = fajr,
            shuruq = day[2],
            duhr = day[4],
            asr = day[5],
            maghrib = day[7],
            isha = isha,
            nextFajr = next?.getOrNull(1) ?: (fajr + DAY.toLong())
        )
    }

    /** The real sun's height and bearing, without refraction. */
    fun sunPosition(at: Double, place: Place): SkyPosition {
        val d = at / DAY + 2440587.5 - 2451545.0
        val g = (357.529 + 0.98560028 * d) * RAD
        val q = 280.459 + 0.98564736 * d
        val l = (q + 1.915 * sin(g) + 0.02 * sin(2 * g)) * RAD
        val e = (23.439 - 0.00000036 * d) * RAD
        val ra = atan2(cos(e) * sin(l), cos(l))
        val dec = asin(sin(e) * sin(l))
        val gmst = ((18.697374558 + 24.06570982441908 * d) % 24 + 24) % 24
        val h = (gmst * 15 + place.lon) * RAD - ra
        val lat = place.lat * RAD
        val el = asin(sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(h))
        val az = atan2(
            -sin(h) * cos(dec),
            sin(dec) * cos(lat) - cos(dec) * sin(lat) * cos(h)
        )
        return SkyPosition(el / RAD, (az / RAD + 360) % 360)
    }

    /** The sun as drawn, kept to the timetable's anchors. */
    fun shownSun(
        now: Double,
        times: SkyTimes,
        place: Place,
        radius: Double = SUN_RADIUS
    ): ShownSun {
        val real = sunPosition(now, place)
        val trueAt = { t: Long -> sunPosition(t.toDouble(), place).el }
        val anchors = times.anchors
        val targets = doubleArrayOf(
            ISHA_ANGLE, FAJR_ANGLE, -radius, -radius, ISHA_ANGLE, FAJR_ANGLE
        )
        val offsets = DoubleArray(anchors.size) { i -> targets[i] - trueAt(anchors[i]) }
        val el = real.el + between(now, anchors, offsets)
        return ShownSun(
            el = el,
            discEl = el + shuruqLift((now - times.shuruq) / MINUTE, radius),
            az = real.az,
            trueEl = real.el
        )
    }

    /**
     * Where a disc of `radius` is drawn (MEL-405, realSky.ts `discElFor`):
     * its upper edge breaks the horizon at Shuruq and has gone under it at
     * Maghrib whatever its size. The sky stays lit from `el`, the usual sun's.
     * With a sink (WidgetSunSink) it rises slowly after Shuruq and is held
     * clear of the sea until it sinks before Maghrib, as on the card.
     */
    fun discElFor(
        now: Double,
        times: SkyTimes,
        el: Double,
        radius: Double,
        sink: WidgetSunSink? = null
    ): Double =
        el + SUN_RADIUS - radius +
            (if (sink != null) shuruqRise(now, times, radius, sink)
            else shuruqLift((now - times.shuruq) / MINUTE, radius)) +
            (if (sink != null) maghribLift(now, times, radius, sink) else 0.0)

    /**
     * How far the disc is lifted after Shuruq when the sun sets slowly too
     * (realSky.ts `shuruqRise`): Shuruq's lift eased in over as long as the
     * sink takes, held until Duhr and given back over the hour after it.
     */
    fun shuruqRise(now: Double, times: SkyTimes, radius: Double, sink: WidgetSunSink): Double {
        val minutes = (now - times.shuruq) / MINUTE
        if (!(minutes > 0)) return 0.0
        val lift = 2 * radius + 1
        val rise = sink.seconds / 60
        if (minutes < rise) {
            val x = minutes / rise
            return lift * (x * x * (3 - 2 * x) + x * (2 - x)) / 2
        }
        val afterDuhr = (now - times.duhr) / MINUTE
        return lift * min(1.0, max(0.0, 1 - afterDuhr / 60))
    }

    /**
     * How far the disc is lifted before Maghrib (realSky.ts `maghribLift`):
     * growing as the square of the time from Duhr to keep it wholly above
     * the sea, then eased away over the sink to nothing at Maghrib.
     */
    fun maghribLift(now: Double, times: SkyTimes, radius: Double, sink: WidgetSunSink): Double {
        if (!(sink.seconds > 0) || now >= times.maghrib || now <= times.duhr) return 0.0
        val lift = 2 * radius + 1
        val start = times.maghrib - sink.seconds * 1000
        if (now >= start) return lift * sink.eased((times.maghrib - now) / (sink.seconds * 1000))
        val u = max(0.0, (now - times.duhr) / max(1.0, start - times.duhr))
        return lift * u * u
    }

    /**
     * The share of the sky, from the horizon to the top, that the disc may
     * reach (MEL-405, realSky.ts `SUN_CEILING`): a ceiling in degrees.
     */
    const val SUN_CEILING = 0.75

    fun ceilingFor(skyHeight: Double, share: Double = SUN_CEILING): Double = skyHeight * share

    /**
     * The disc's arc squeezed under its ceiling (realSky.ts `underCeiling`):
     * where it always was up to a couple of degrees over its radius, so
     * Shuruq and Maghrib do not move, and above that compressed towards a
     * degree under the ceiling, never reaching it. A widget's sky is
     * shallower than the card's, so without it the midday sun left the
     * widget altogether.
     */
    fun underCeiling(discEl: Double, radius: Double, ceiling: Double?): Double {
        if (ceiling == null || !ceiling.isFinite()) return discEl
        val limit = max(ceiling - 1 - radius, radius + 1.5)
        val knee = min(radius + 2, limit - 0.5)
        if (discEl <= knee) return discEl
        val room = limit - knee
        return knee + room * (1 - exp(-(discEl - knee) / room))
    }

    /**
     * The moment as drawn in a box whose sky, horizon to top, is `width` x
     * `skyHeight` (any unit, the same both ways): the disc under that sky's
     * ceiling, and the glow following it.
     */
    fun inBox(moment: SkyMoment, width: Double, skyHeight: Double): SkyMoment {
        val degrees = skyHeight * degreesPerPixel(width, skyHeight)
        val shown = underCeiling(moment.sun.discEl, moment.sunRadius, ceilingFor(degrees))
        return moment.copy(
            sun = moment.sun.copy(discEl = shown),
            squeeze = moment.squeeze + shown - moment.sun.discEl
        )
    }

    /**
     * How far the disc is lifted in the hour after Shuruq, so it clears the
     * horizon line rather than sitting in it.
     */
    fun shuruqLift(minutes: Double, radius: Double = SUN_RADIUS): Double {
        val lift = 2 * radius + 1
        if (!(minutes > 0)) return 0.0
        if (minutes < 1) return lift * minutes * minutes * (3 - 2 * minutes)
        return lift * max(0.0, 1 - (minutes - 1) / 60)
    }

    /** The six prayers' instants, in the strip's order. */
    fun prayerInstants(times: SkyTimes): DoubleArray = doubleArrayOf(
        times.fajr.toDouble(), times.shuruq.toDouble(), times.duhr.toDouble(),
        times.asr.toDouble(), times.maghrib.toDouble(), times.isha.toDouble()
    )

    /**
     * The bearing at the middle of the widget. It turns with the sun so each
     * prayer's sun stands over that prayer's dot, and swings back overnight.
     */
    fun viewBearing(
        now: Double,
        times: SkyTimes,
        place: Place,
        columns: DoubleArray,
        span: Double = FIELD_OF_VIEW
    ): Double {
        val prayers = prayerInstants(times)
        fun az(t: Double) = sunPosition(t, place).az
        fun facing(t: Double, column: Double) = az(t) - (column - 0.5) * span
        if (now >= times.fajr && now <= times.isha) {
            for (i in 0 until 5) {
                if (now <= prayers[i + 1]) {
                    val f = (now - prayers[i]) / (prayers[i + 1] - prayers[i])
                    val x = lerp(columns[i], columns[i + 1], f)
                    return az(now) - (x - 0.5) * span
                }
            }
        }
        val isha: Double
        val fajr: Double
        if (now < times.fajr) {
            isha = times.prevIsha.toDouble()
            fajr = times.fajr.toDouble()
        } else {
            isha = times.isha.toDouble()
            fajr = times.nextFajr.toDouble()
        }
        return lerp(
            facing(isha, columns[5]),
            facing(fajr, columns[0]),
            clamp((now - isha) / (fajr - isha), 0.0, 1.0)
        )
    }

    /**
     * The six dots' places across the widget, as shares of its width. The
     * card uses its strip's own grid; a widget's six cells are equal, inset a
     * little from the edges.
     */
    fun layoutColumns(inset: Double = 0.04): DoubleArray =
        DoubleArray(6) { i -> inset + (i + 0.5) / 6 * (1 - 2 * inset) }

    /** Where a direction in the sky is in the widget, in px from its top left. */
    fun onCard(
        el: Double,
        az: Double,
        bearing: Double,
        width: Double,
        height: Double,
        horizon: Double,
        span: Double = FIELD_OF_VIEW
    ): Pair<Double, Double> {
        val perPx = span / width
        val da = ((((az - bearing + 540) % 360) + 360) % 360) - 180
        return Pair(width / 2 + da / perPx, height - horizon - el / perPx)
    }

    /** How much of the disc shows above the horizon, 0 to 1. */
    fun discShowing(discEl: Double, radius: Double = SUN_RADIUS): Double =
        clamp((discEl + radius) / (2 * radius), 0.0, 1.0)

    /** An eye's adaptation, one stop per 2.6 degrees the sun drops below 4. */
    fun exposure(el: Double): Double {
        val stops = min(5.2, max(0.0, (4 - el) / 2.6))
        return 0.55 * 2.0.pow(stops)
    }

    /** The stars: out once the sun is past civil twilight, full by -13. */
    fun starsShowing(el: Double): Double = smoothstep(-5.0, -13.0, el)

    /** Minutes since the Fajr the sky is waiting for or has just had. */
    fun fajrAge(now: Double, times: SkyTimes): Double {
        val fajr = if (now > times.isha) times.nextFajr else times.fajr
        return (now - fajr) / MINUTE
    }

    /** How far from Maghrib to Isha now is; outside that, below 0 or past 1. */
    fun duskProgress(now: Double, times: SkyTimes): Double =
        (now - times.maghrib) / (times.isha - times.maghrib).toDouble()

    /**
     * The instant the atmosphere is drawn for: the minute, except around Fajr
     * where the white thread brightens and it is drawn every five seconds.
     */
    fun skyClock(now: Double, times: SkyTimes): Long {
        val age = fajrAge(now, times)
        val step = if (age > -1 && age < 6) 5_000L else 60_000L
        return (floor(now / step) * step).toLong()
    }

    /** Everything the atmosphere is told about the moment. */
    fun skyMoment(
        now: Double,
        times: SkyTimes,
        place: Place,
        columns: DoubleArray
    ): SkyMoment {
        val sun = shownSun(now, times, place)
        return SkyMoment(
            sun = sun,
            bearing = viewBearing(now, times, place, columns),
            exposure = exposure(sun.el),
            fajrAge = fajrAge(now, times),
            dusk = duskProgress(now, times),
            stars = starsShowing(sun.el)
        )
    }

    // -----------------------------------------------------------------------

    /**
     * The sky's scale on a widget, in degrees a pixel, the same both ways as
     * the shader has it: the card's field of view across, unless that would
     * look past [MAX_LOOK_UP] above the horizon, as a one-column widget's tall
     * sky would - over the zenith and down the other side, the sky drawn
     * twice. Not in realSky.ts: the card is always wide.
     */
    fun degreesPerPixel(width: Double, skyHeight: Double): Double =
        min(FIELD_OF_VIEW / width, MAX_LOOK_UP / max(skyHeight, 1.0))

    const val MAX_LOOK_UP = 55.0

    /**
     * The sea's own scale, down the picture: the sky's, unless that would
     * look past [MAX_LOOK_DOWN] below the horizon, as a tall widget's sea
     * did - almost straight down, to near-black water by day and a seam
     * where the view crossed the nadir. The card's sea goes about 22 degrees
     * down. Across, the sea keeps the sky's scale (the shader's uSeaDegPx).
     */
    fun seaDegreesPerPixel(width: Double, skyHeight: Double, seaHeight: Double): Double =
        min(degreesPerPixel(width, skyHeight), MAX_LOOK_DOWN / max(seaHeight, 1.0))

    const val MAX_LOOK_DOWN = 25.0

    fun clamp(x: Double, lo: Double, hi: Double): Double = min(hi, max(lo, x))

    fun smoothstep(a: Double, b: Double, x: Double): Double {
        val t = clamp((x - a) / (b - a), 0.0, 1.0)
        return t * t * (3 - 2 * t)
    }

    private fun lerp(a: Double, b: Double, f: Double): Double = a + (b - a) * f

    /** Piecewise-straight between anchors, held at the ends outside them. */
    private fun between(t: Double, at: LongArray, values: DoubleArray): Double {
        if (t <= at[0]) return values[0]
        for (i in 0 until at.size - 1) {
            if (t <= at[i + 1]) {
                return lerp(
                    values[i], values[i + 1],
                    (t - at[i]) / (at[i + 1] - at[i]).toDouble()
                )
            }
        }
        return values[values.size - 1]
    }

    /** Exposed for tests: the angular distance between two bearings. */
    internal fun bearingGap(a: Double, b: Double): Double = abs(a - b)
}
