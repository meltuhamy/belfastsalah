package com.meltuhamy.londonsalah.widget

import kotlin.math.max
import kotlin.math.min
import org.json.JSONException
import org.json.JSONObject

/**
 * The payload the app writes, as the widgets see it.
 *
 * Deliberately dumb. Everything that could be got wrong about prayer times -
 * which day's row, which asr column, which timezone - was decided in
 * TypeScript, where it is tested. `time` values are display strings that go
 * straight into a TextView; `at` values are UTC instants used only as the
 * countdown's base. Nothing here does date arithmetic.
 */
data class WidgetPrayer(val name: String, val time: String)

/** `day` indexes [WidgetPayload.days]: the day this prayer belongs to. */
data class WidgetUpcoming(val name: String, val at: Long, val time: String, val day: Int)

/** Which sky the Sky palette draws, following the app's theme. */
enum class WidgetSkyStyle {
    /** Sky's painted gradient and its sun. */
    SKY,

    /** Sea: the real atmosphere and the sea (SeaPainter). */
    SEA
}

/**
 * The moment Sea draws: the model from [RealSky], and where it is seen from.
 * Worked out by the widget when it redraws, since the sky moves all day and
 * the payload is only written when the app runs.
 */
data class SeaScene(val at: Long, val moment: SkyMoment, val times: SkyTimes, val place: Place)

/**
 * `sky` is the day's ten sky points as UTC instants, in the order
 * [WidgetPayload.skyColours] lists their colours - what WidgetSky works from.
 */
data class WidgetDay(
    val dateLabel: String,
    val prayers: List<WidgetPrayer>,
    val sky: LongArray,
    /**
     * A night row's date from the reader's midnight on: the day card's date
     * overnight turns over then, so the row says [dateLabel] until `at` and
     * this after. Null on calendar days.
     */
    val dateAfter: DateAfter? = null,
    /**
     * The row's dates in both calendars, as finished text in parts
     * (MEL-394): the first from the row's start, each after it from its
     * [WidgetDates.from]. Empty in a payload written before them, which
     * shows [dateLabel] as it is; without Hijri parts, from an engine that
     * cannot count one, the widget shows the Gregorian date alone.
     */
    val dates: List<WidgetDates> = emptyList()
) {
    /** The date to show at this instant. */
    fun dateLabelAt(nowMillis: Long): String =
        if (dateAfter != null && nowMillis >= dateAfter.at) dateAfter.label else dateLabel

    /** The row's dates at this instant, or null with none in the payload. */
    fun datesAt(nowMillis: Long): WidgetDates? =
        dates.lastOrNull { it.from == null || it.from <= nowMillis } ?: dates.firstOrNull()

    /**
     * The date lines to show at this instant in `order`, with the weekday
     * and years if asked for. With no Hijri date, the Gregorian date alone,
     * whatever was chosen.
     */
    fun dateLinesAt(
        nowMillis: Long,
        order: DateOrder,
        showDay: Boolean = false,
        showYear: Boolean = false
    ): DateLines = datesAt(nowMillis)?.lines(order, showDay, showYear)
        ?: DateLines(DateOrder.GREGORIAN, dateLabelAt(nowMillis), null)

    /** Every instant on this row at which its date changes. */
    fun dateTurns(): List<Long> = listOfNotNull(dateAfter?.at) + dates.mapNotNull { it.from }
}

/** See [WidgetDay.dateAfter]. */
data class DateAfter(val at: Long, val label: String)

/**
 * One stretch of a row's dates, from `from` (null for the row's first):
 * WidgetDates in src/lib/widgetPayload.ts.
 */
data class WidgetDates(
    val from: Long?,
    /** "Tue" */
    val weekday: String,
    /** "1 Dec" */
    val gregorian: String,
    /** "2026" */
    val gregorianYear: String,
    /** "22 Jumada II", or null from an engine without Umm al-Qura. */
    val hijri: String? = null,
    /** "1448" */
    val hijriYear: String? = null
) {
    /**
     * These dates as lines in `order`: the weekday, if shown, before the
     * first line, whichever calendar it is in, and each calendar's year
     * after its own date.
     */
    fun lines(order: DateOrder, showDay: Boolean, showYear: Boolean): DateLines {
        val gregorian = if (showYear) "$gregorian $gregorianYear" else gregorian
        val hijri = hijri ?: return DateLines(
            DateOrder.GREGORIAN, if (showDay) "$weekday $gregorian" else gregorian, null
        )
        val hijriLine = if (showYear && hijriYear != null) "$hijri $hijriYear" else hijri
        fun first(line: String) = if (showDay) "$weekday $line" else line
        return when (order) {
            DateOrder.GREGORIAN -> DateLines(order, first(gregorian), null)
            DateOrder.GREGORIAN_FIRST -> DateLines(order, first(gregorian), hijriLine)
            DateOrder.HIJRI_FIRST -> DateLines(order, first(hijriLine), gregorian)
            DateOrder.HIJRI -> DateLines(order, first(hijriLine), null)
        }
    }
}

/**
 * A date as a widget shows it: `main`, and the other calendar's date under
 * it or null, in `order` - the one asked for, or Gregorian alone when there
 * was no Hijri date to show.
 */
data class DateLines(val order: DateOrder, val main: String, val other: String?) {
    /**
     * The notice in place of the Hijri date, whichever line that is. Gregorian
     * alone still shows it: the line is the only date there is.
     */
    fun withNotice(text: String): Pair<DateLines, NoticeSlot> = when (order) {
        DateOrder.GREGORIAN -> DateLines(order, text, null) to NoticeSlot.MAIN
        DateOrder.GREGORIAN_FIRST -> DateLines(order, main, text) to NoticeSlot.BELOW
        DateOrder.HIJRI_FIRST -> DateLines(order, text, other) to NoticeSlot.MAIN
        DateOrder.HIJRI -> DateLines(order, text, null) to NoticeSlot.MAIN
    }
}

/** Which of a timetable's date lines is carrying a notice. */
enum class NoticeSlot { ABOVE, MAIN, BELOW }

/**
 * A stretch of the Hijri date's line replaced by an announcement (MEL-393).
 * `text` is what to read; a greeting is drawn with a crescent in front.
 */
data class WidgetNotice(
    val from: Long,
    val to: Long,
    val text: String,
    val kind: String,
    val link: String?
) {
    fun shown(): String = if (kind == "greeting") "☾ $text" else text

    val opensHome: Boolean get() = link != null
}

/**
 * Which dates a widget shows, and in which order: the app's Show dates, and
 * the Hijri date alone, which the app has no setting for.
 */
enum class DateOrder {
    GREGORIAN, GREGORIAN_FIRST, HIJRI_FIRST, HIJRI;

    companion object {
        /** Settings' Show dates as the payload writes it; Gregorian first if unknown. */
        fun fromApp(value: String?): DateOrder = when (value) {
            "gregorian" -> GREGORIAN
            "hijri-first" -> HIJRI_FIRST
            else -> GREGORIAN_FIRST
        }
    }
}

data class WidgetPayload(
    val locationLabel: String,
    val days: List<WidgetDay>,
    val upcoming: List<WidgetUpcoming>,
    val skyColours: List<SkyColours>,
    /** The app's theme's sky; Sky for a payload written before Sea. */
    val skyStyle: WidgetSkyStyle = WidgetSkyStyle.SKY,
    /** The timetable's reference point, where Sea's sky is seen from. */
    val place: Place? = null,
    /** Settings' Show dates, which "Match the app" follows (MEL-394). */
    val appDates: DateOrder = DateOrder.GREGORIAN_FIRST,
    /** The sun size prototype (MEL-405); null for the usual size. */
    val sunSize: WidgetSunSize? = null,
    /** How Sea's sun sets and rises (MEL-405); null for the timetable's path. */
    val sunSink: WidgetSunSink? = null,
    /**
     * The moment to treat as now, epoch milliseconds, while the debug day
     * preview is on. Absent when the clock is real.
     */
    val previewAt: Long? = null,
    /**
     * Ask and greeting lines for the Hijri date (MEL-393). Empty in a
     * payload written before them, which shows the date as it always did.
     */
    val notices: List<WidgetNotice> = emptyList()
) {
    /** Whether the payload has any Hijri date to show. */
    val hasHijri: Boolean get() = days.any { day -> day.dates.any { it.hijri != null } }

    /**
     * The sky a Sky widget draws at this instant, or null with no days to
     * draw it from - or none to draw at all, in a payload written before
     * there was a sky.
     */
    fun skyAt(nowMillis: Long): SkyState? =
        if (days.isEmpty() || skyColours.isEmpty()) null
        else WidgetSky.at(nowMillis, days.map { it.sky }, skyColours)

    /**
     * The real sky Sea draws at this instant, or null when the app is not on
     * Sea, the payload is too old to say where it is seen from, or there are
     * no days to work it out from.
     */
    fun seaAt(nowMillis: Long): SeaScene? {
        if (skyStyle != WidgetSkyStyle.SEA || place == null || days.isEmpty()) return null
        val sky = skyTimesAt(nowMillis) ?: return null
        val columns = RealSky.layoutColumns()
        val now = nowMillis.toDouble()
        val usual = RealSky.skyMoment(now, sky, place, columns)
        // The sun size prototype (MEL-405): a bigger or smaller disc, placed
        // so it breaks the horizon at Shuruq and has set at Maghrib; the
        // sky's light is the usual sun's.
        // With a sink it is held clear of the sea and sinks before Maghrib,
        // rising slowly after Shuruq, as the card's does.
        val moment = if (sunSize == null && sunSink == null) usual else {
            val radius = RealSky.SUN_RADIUS * (sunSize?.scaleAt(now, sky) ?: 1.0)
            usual.copy(
                sun = usual.sun.copy(
                    discEl = RealSky.discElFor(now, sky, usual.sun.el, radius, sunSink)
                ),
                sunRadius = radius
            )
        }
        return SeaScene(
            at = nowMillis,
            moment = moment,
            times = sky,
            place = place
        )
    }

    /** The real sky's plan for the calendar day this instant is in. */
    private fun skyTimesAt(nowMillis: Long): SkyTimes? {
        val times = calendarSky(days.map { it.sky })
        var index = 0
        for (i in times.indices) {
            if (times[i].isNotEmpty() && times[i][0] <= nowMillis) index = i
        }
        return RealSky.skyTimesFor(times, index)
    }

    /**
     * When the widgets next have to be redrawn: the next prayer, or before it
     * an instant its row's date turns at - the midnight a night row's date
     * turns over at, or the Hijri date's midnight. (Its Maghrib is a prayer
     * already.) Null once the written window runs out.
     */
    /**
     * The notice to draw at this instant. An ask hides a greeting it overlaps.
     * Null outside every window, and in a payload that has none.
     */
    fun noticeAt(nowMillis: Long): WidgetNotice? {
        var greeting: WidgetNotice? = null
        for (notice in notices) {
            if (nowMillis < notice.from || nowMillis >= notice.to) continue
            if (notice.kind == "ask") return notice
            greeting = notice
        }
        return greeting
    }

    fun nextRedrawAfter(nowMillis: Long): Long? {
        val next = nextAfter(nowMillis) ?: return null
        val turn = dayOf(next)?.dateTurns()?.filter { it > nowMillis && it < next.at }?.minOrNull()
        val notice = notices.flatMap { listOf(it.from, it.to) }
            .filter { it > nowMillis && it < next.at }
            .minOrNull()
        return listOfNotNull(turn, notice).minOrNull() ?: next.at
    }

    /**
     * The next instant Sea's disc wants redrawing for its own sake (MEL-405):
     * a step at a time through the rise after Shuruq and the sink before
     * Maghrib, which the sky's quarter-hour redraws would otherwise miss.
     * Null when the disc is not about to move on its own: not Sea, no sink,
     * or past the day's last window.
     */
    fun sunStepAfter(nowMillis: Long): Long? {
        if (skyStyle != WidgetSkyStyle.SEA || place == null) return null
        val sink = sunSink ?: return null
        val times = skyTimesAt(nowMillis) ?: return null
        val span = (sink.seconds * 1000).toLong()
        val step = min(SUN_STEP_MILLIS, max(SUN_STEP_MIN_MILLIS, span / 5))
        return listOf(times.shuruq to times.shuruq + span, times.maghrib - span to times.maghrib)
            .mapNotNull { (from, to) ->
                when {
                    nowMillis < from -> from
                    nowMillis < to -> min(to, from + ((nowMillis - from) / step + 1) * step)
                    else -> null
                }
            }
            .minOrNull()
    }

    /** The first prayer still ahead, or null once the written window runs out. */
    fun nextAfter(nowMillis: Long): WidgetUpcoming? =
        upcoming.firstOrNull { it.at > nowMillis }

    /**
     * The day a widget shows: the one the next prayer is on. So after Isha
     * it is already tomorrow, as in the app - and a widget left alone for a
     * week moves on by itself rather than keeping the day the app was last
     * opened on.
     */
    fun dayOf(next: WidgetUpcoming): WidgetDay? = days.getOrNull(next.day)

    companion object {
        /** How often Sea's disc is redrawn while it rises or sinks. */
        const val SUN_STEP_MILLIS = 60_000L

        /**
         * The shortest step: a short sink is stepped no finer than this, since
         * every Sea redraw costs a shader pass per box.
         */
        const val SUN_STEP_MIN_MILLIS = 15_000L

        /** A day's sky points: SKY_PHASES in src/lib/sky.ts. */
        const val SKY_POINTS = 10

        /**
         * The calendar days' sky points, without the night rows written after
         * them (MEL-373). A night row repeats its coming day's points, so the
         * calendar ends where a row's sky stops moving on from the one before.
         * Sea reads the previous Isha and next Fajr off the neighbouring rows,
         * and a night row's neighbours are not its days: the first one's
         * "previous" is the last calendar day, months ahead.
         */
        internal fun calendarSky(days: List<LongArray>): List<LongArray> {
            var end = 1
            while (end < days.size && days[end].isNotEmpty() && days[end - 1].isNotEmpty() &&
                days[end][0] > days[end - 1][0]
            ) end++
            return days.take(end)
        }

        /** Must match WIDGET_PAYLOAD_VERSION in src/lib/widgetPayload.ts. */
        const val SUPPORTED_VERSION = 7

        /**
         * The version that added the Hijri date and not yet the notices.
         * Still read: a placed widget holds it until the app is opened, and
         * it simply has no notices.
         */
        const val HIJRI_VERSION = 6

        /**
         * The version before the Hijri date: the same shape without `dates`
         * and `hijriDates`. Still read, as the Gregorian date alone, until
         * the app is next opened.
         */
        const val SEA_VERSION = 5

        /** The version before Sea: the painted sky, with no theme or place. */
        const val PRECEDING_VERSION = 4

        /**
         * The version before the sky, which is the same shape without `sky`
         * and `skyColours`. Still read, because only the app writes a payload:
         * after an upgrade every placed widget holds this one until the app
         * is opened, and refusing it left them all saying "No times". A Sky
         * widget draws the plain dark background from it, as with no times.
         */
        const val SKYLESS_VERSION = 3

        /**
         * Returns null for anything unusable - absent, malformed, or written
         * by a version that does not match. Showing nothing is right here:
         * a wrong prayer time is worse than a widget asking to be opened.
         */
        fun parse(json: String?): WidgetPayload? {
            if (json.isNullOrBlank()) return null
            return try {
                val root = JSONObject(json)
                val version = root.optInt("version", -1)
                if (version != SUPPORTED_VERSION && version != HIJRI_VERSION &&
                    version != SEA_VERSION && version != PRECEDING_VERSION &&
                    version != SKYLESS_VERSION
                ) return null
                val hasSky = version >= PRECEDING_VERSION
                val hasSea = version >= SEA_VERSION
                val hasHijri = version >= HIJRI_VERSION
                val hasNotices = version >= SUPPORTED_VERSION

                val daysJson = root.getJSONArray("days")
                val days = (0 until daysJson.length()).map { d ->
                    val day = daysJson.getJSONObject(d)
                    val prayersJson = day.getJSONArray("prayers")
                    val skyJson = if (hasSky) day.getJSONArray("sky") else null
                    WidgetDay(
                        day.getString("dateLabel"),
                        (0 until prayersJson.length()).map { i ->
                            val p = prayersJson.getJSONObject(i)
                            WidgetPrayer(p.getString("name"), p.getString("time"))
                        },
                        if (skyJson == null) LongArray(0)
                        else LongArray(skyJson.length()) { skyJson.getLong(it) },
                        day.optJSONObject("dateAfter")?.let {
                            DateAfter(it.getLong("at"), it.getString("label"))
                        },
                        if (!hasHijri) emptyList() else day.optJSONArray("dates")?.let { json ->
                            (0 until json.length()).map { i ->
                                val d = json.getJSONObject(i)
                                WidgetDates(
                                    if (d.has("from")) d.getLong("from") else null,
                                    d.getString("weekday"),
                                    d.getString("gregorian"),
                                    d.getString("gregorianYear"),
                                    if (d.has("hijri")) d.getString("hijri") else null,
                                    if (d.has("hijriYear")) d.getString("hijriYear") else null
                                )
                            }
                        } ?: emptyList()
                    )
                }

                val upcomingJson = root.getJSONArray("upcoming")
                val upcoming = (0 until upcomingJson.length()).map { i ->
                    val u = upcomingJson.getJSONObject(i)
                    WidgetUpcoming(
                        u.getString("name"),
                        u.getLong("at"),
                        u.getString("time"),
                        u.getInt("day")
                    )
                }

                val skyStyle = if (hasSea && root.optString("skyStyle") == "sea")
                    WidgetSkyStyle.SEA else WidgetSkyStyle.SKY
                val place = if (hasSea) root.optJSONObject("place")?.let {
                    Place(it.getDouble("lat"), it.getDouble("lon"))
                } else null

                val coloursJson = if (hasSky) root.getJSONArray("skyColours") else null
                val skyColours = (0 until (coloursJson?.length() ?: 0)).map { i ->
                    val c = coloursJson!!.getJSONObject(i)
                    SkyColours(c.getString("top"), c.getString("mid"), c.getString("horizon"))
                }
                // The sky needs a whole day of points and a colour for each;
                // a payload that has a sky and less than that cannot be drawn.
                if (hasSky && (skyColours.size != SKY_POINTS ||
                        days.any { it.sky.size != SKY_POINTS })
                ) return null

                WidgetPayload(
                    locationLabel = root.getString("locationLabel"),
                    days = days,
                    upcoming = upcoming,
                    skyColours = skyColours,
                    skyStyle = skyStyle,
                    place = place,
                    appDates = DateOrder.fromApp(
                        if (hasHijri) root.optString("hijriDates") else null
                    ),
                    sunSize = WidgetSunSize.parse(root.optJSONObject("sunSize")),
                    sunSink = WidgetSunSink.parse(root.optJSONObject("sunSink")),
                    previewAt = if (root.has("previewAt") && !root.isNull("previewAt"))
                        root.getLong("previewAt") else null,
                    notices = if (!hasNotices) emptyList() else {
                        val json = root.optJSONArray("notices")
                        if (json == null) emptyList() else (0 until json.length()).map { i ->
                            val n = json.getJSONObject(i)
                            WidgetNotice(
                                n.getLong("from"),
                                n.getLong("to"),
                                n.getString("text"),
                                n.getString("kind"),
                                if (n.has("link") && !n.isNull("link")) n.getString("link") else null
                            )
                        }
                    }
                )
            } catch (e: JSONException) {
                null
            }
        }
    }
}
