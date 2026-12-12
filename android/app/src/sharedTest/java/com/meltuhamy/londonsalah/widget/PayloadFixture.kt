package com.meltuhamy.londonsalah.widget

/**
 * A day of prayer times as the app would hand them to the widgets, for both
 * the JVM tests and the ones on a device.
 *
 * 15 January 2026 in London, read out of src/prayer_data/london-2026.json as
 * it was before the official timetable replaced it - a minute off that file in
 * places now, which nothing here depends on: the tests only compare the
 * widgets against these values. January is on GMT, so the clock strings are
 * the UTC ones.
 *
 * Deliberately not 15 February. The layouts carry that day's times as sample
 * text for the widget picker, with Duhr highlighted, so a test using the same
 * day could pass on the placeholders of a widget the renderer never touched.
 */
object PayloadFixture {

    val NAMES = listOf("Fajr", "Shuruq", "Duhr", "Asr", "Maghrib", "Isha")
    val TIMES = listOf("06:20", "07:57", "12:15", "14:01", "16:23", "18:00")

    /**
     * The same day on a 12-hour clock. The app writes these strings, so this is
     * what the widgets have to draw when the time format setting is 12-hour:
     * no AM or PM, since the prayer's name already says which half of the day.
     */
    val TIMES_12 = listOf("6:20", "7:57", "12:15", "2:01", "4:23", "6:00")

    const val FAJR = 0
    const val DUHR = 2
    const val ASR = 3
    const val MAGHRIB = 4

    const val LOCATION = "London"
    const val DATE = "Thu 15 Jan"

    /** The 16th, which a widget shows once the 15th's Isha has gone. */
    val TOMORROW_TIMES = listOf("06:19", "07:56", "12:15", "14:03", "16:25", "18:02")
    val TOMORROW_TIMES_12 =
        listOf("6:19", "7:56", "12:15", "2:03", "4:25", "6:02")
    const val TOMORROW_DATE = "Fri 16 Jan"

    /** The dates as a widget shows them by default: no weekday, no year. */
    const val PLAIN_DATE = "15 Jan"
    const val TOMORROW_PLAIN_DATE = "16 Jan"

    /**
     * The Hijri dates the app writes for these days (MEL-394), Umm al-Qura's:
     * the 15th is 26 Rajab 1447, and 27 Rajab from its Maghrib. None of them
     * is in any layout's sample text, which says 27 Shaʿban.
     */
    const val HIJRI = "26 Rajab"
    const val HIJRI_AFTER_MAGHRIB = "27 Rajab"
    const val TOMORROW_HIJRI_AFTER_MAGHRIB = "28 Rajab"

    const val YEAR = "2026"
    const val HIJRI_YEAR = "1447"

    /**
     * The widest dates there are, for the fit checks: the longest month
     * names on their 30th, and the widest weekday.
     */
    const val WIDEST_HIJRI = "30 Dhu al-Qaʿdah"
    const val WIDEST_GREGORIAN = "30 Sept"
    const val WIDEST_WEEKDAY = "Wed"

    /**
     * The row the app writes between the 15th's Isha and the 16th's Fajr: the
     * evening's passed prayers, with the Fajr being waited for last. The date
     * stays the evening's; the widget only highlights the last cell.
     */
    val NIGHT_TIMES =
        listOf(TIMES[1], TIMES[2], TIMES[3], TIMES[4], TIMES[5], TOMORROW_TIMES[FAJR])
    val NIGHT_NAMES =
        listOf(NAMES[1], NAMES[2], NAMES[3], NAMES[4], NAMES[5], NAMES[FAJR])

    /** The same row on a 12-hour clock. */
    val NIGHT_TIMES_12 =
        listOf(TIMES_12[1], TIMES_12[2], TIMES_12[3], TIMES_12[4], TIMES_12[5], TOMORROW_TIMES_12[FAJR])

    /**
     * The sky points' colours, as src/lib/sky.ts sends them - copied from
     * fixtures/widget-payload, which TypeScript writes.
     */
    const val SKY_COLOURS =
        """[{"top":"#070b1e","mid":"#0e1534","horizon":"#1a2350"},{"top":"#1b2452","mid":"#4b3f7a","horizon":"#95566e"},{"top":"#7d9bd1","mid":"#e9b8a6","horizon":"#ffd08a"},{"top":"#5aa3e8","mid":"#8cc4f0","horizon":"#cde8fa"},{"top":"#4f9ae4","mid":"#7dbbef","horizon":"#b9def8"},{"top":"#68a2da","mid":"#a9c9de","horizon":"#f2d7a2"},{"top":"#7d97cc","mid":"#e3a27a","horizon":"#f7b866"},{"top":"#2b2f66","mid":"#7e4373","horizon":"#a9492b"},{"top":"#121a3e","mid":"#26285c","horizon":"#4b3a74"},{"top":"#070b1e","mid":"#0e1534","horizon":"#1a2350"}]"""

    private const val MINUTE = 60_000L
    private const val HOUR = 60 * MINUTE

    /** Midnight at the start of 15 January 2026, UTC. */
    private const val JAN_15 = 1_768_435_200_000L

    /** Fajr on the 16th, 06:19 - the prayer after the last one on the 15th. */
    private const val JAN_16_FAJR = 1_768_544_340_000L

    /** Midnight at the start of 16 January 2026, UTC. */
    private const val JAN_16 = JAN_15 + 24 * HOUR

    /** The reader's midnight before the 16th's Fajr: London is on GMT in January. */
    val MIDNIGHT_16TH = JAN_16

    /**
     * A day's ten sky points from its six prayer instants, as skyPoints in
     * src/lib/sky.ts places them: an hour before Fajr, the prayers, ninety
     * minutes after Shuruq, 25 minutes before Maghrib, ninety after Isha.
     */
    fun skyTimes(prayers: List<Long>): List<Long> {
        val (fajr, shuruq, duhr, asr, maghrib) = prayers
        val isha = prayers[5]
        return listOf(
            fajr - 60 * MINUTE, fajr, shuruq, shuruq + 90 * MINUTE, duhr, asr,
            maghrib - 25 * MINUTE, maghrib, isha, isha + 90 * MINUTE
        )
    }

    private fun instants(midnight: Long, clocks: List<String>): List<Long> =
        clocks.map { clock ->
            val (h, m) = clock.split(":").map { it.toInt() }
            midnight + h * HOUR + m * MINUTE
        }

    private val SKY_15TH = skyTimes(instants(JAN_15, TIMES))
    private val SKY_16TH = skyTimes(instants(JAN_16, TOMORROW_TIMES))

    /** The instant a "HH:mm" clock string names on the 15th. */
    fun on15th(clock: String): Long = instant(JAN_15, clock)

    /** The instant a "HH:mm" clock string names on the 16th. */
    fun on16th(clock: String): Long = instant(JAN_16, clock)

    private fun instant(midnight: Long, clock: String): Long {
        val (h, m) = clock.split(":").map { it.toInt() }
        return midnight + h * HOUR + m * MINUTE
    }

    /**
     * Half a second before each moment below, so a countdown to a whole
     * minute has half a second to spare.
     *
     * Chronometer truncates: it shows 1:00:59 the instant a hair less than
     * 1:01:00 remains. Its reading is taken when the view is drawn, a moment
     * after the renderer worked out the time left, so aiming exactly at the
     * second made the text - and every screenshot with a countdown in it -
     * depend on how long that moment happened to be.
     */
    private const val SPARE = 500L

    /** 06:05 - Fajr is next at 06:20: the Sky widget's haze, with the thread in it. */
    val BEFORE_FAJR = on15th("06:05") - SPARE

    /** 07:35 - Shuruq is next at 07:57: no sun yet, only the dawn glow. */
    val BEFORE_SUNRISE = on15th("07:35") - SPARE

    /** 11:00 - Duhr is next at 12:15: its highlight beside the plain columns. */
    val ELEVEN_AM = on15th("11:00") - SPARE

    /** 13:00 - Duhr has gone, Asr is next at 14:01, "1:01:00" away. */
    val ONE_PM = on15th("13:00") - SPARE

    /** 15:00 - Maghrib is next: the longest name, in "Maghrib in". */
    val THREE_PM = on15th("15:00") - SPARE

    /** 16:30 - just after Maghrib at 16:23, under the sunset sky. */
    val SUNSET = on15th("16:30") - SPARE

    /** 08:10 - Shuruq was 07:57: the sun just clear of the horizon. */
    val AFTER_SHURUQ = on15th("08:10") - SPARE

    /** 16:50 - between Maghrib and Isha: the red twilight. */
    val TWILIGHT = on15th("16:50") - SPARE

    /** 18:01 - after Isha, so the next prayer is tomorrow's Fajr, "12:18:00" away. */
    val AFTER_ISHA = on15th("18:01") - SPARE

    /** 21:00 - full night, with the stars out: the Sky highlight's lighter block. */
    val LATE_NIGHT = on15th("21:00") - SPARE

    /**
     * The payload for the 15th, with tomorrow's Fajr as the last upcoming
     * prayer. As the app writes it, that Fajr points at a display row: the
     * evening's five passed times with the Fajr last, dated the 15th.
     */
    fun forJan15(): String = jan15(sea = false)

    /**
     * `base` with one notice covering `[from, to)`. The default covers the
     * whole fixture, so a test at any of its moments sees the line.
     */
    fun withNotice(
        base: String = forJan15(),
        text: String = "Dhul Hijjah tomorrow? ›",
        kind: String = "ask",
        from: Long = 0L,
        to: Long = 9_000_000_000_000L
    ): String {
        val quoted = org.json.JSONObject.quote(text)
        val notice =
            """"notices":[{"from":$from,"to":$to,"text":$quoted,"kind":"$kind","link":"/"}],"""
        return base.replace("\"days\":", "$notice\"days\":")
    }

    /**
     * The 15th with the app's Show dates set to `appDates` - "gregorian",
     * "gregorian-first" or "hijri-first" - and, with `widest`, every Hijri
     * date the widest there is.
     */
    fun forJan15Dates(appDates: String, widest: Boolean = false): String =
        jan15(sea = false, appDates = appDates, widest = widest)

    /** The 15th as an engine without Umm al-Qura writes it: dates with no Hijri parts. */
    fun forJan15WithoutHijri(): String = jan15(sea = false, hijri = false)

    /**
     * The 15th as the app writes it on Sea: the real sky, seen from London's
     * reference point (src/lib/realSky.ts's SKY_PLACES), with the sun at
     * its default size, Huge at the horizon, setting and rising slowly
     * (sunSize.ts, sunSink.ts, MEL-405).
     */
    fun forJan15Sea(): String = jan15(sea = true)

    /** Sea's default sun size, as the app writes it: DEFAULT_SUN_SIZE in sunSize.ts. */
    const val SEA_SUN_SIZE = """{"shuruq":3,"duhr":2,"asr":2,"maghrib":3}"""

    /** Sea's default sink, as the app writes it: DEFAULT_SUN_SINK in sunSink.ts. */
    const val SEA_SUN_SINK = """{"seconds":300,"ease":"plunge"}"""

    /**
     * A stretch of a row's dates, as the app writes it, from its date label
     * - "Thu 15 Jan" - and its Hijri date, which `hijri` false leaves out.
     */
    private fun dates(label: String, hijri: String, from: Long? = null, widest: Boolean, withHijri: Boolean) =
        Dates(
            from,
            if (widest) WIDEST_WEEKDAY else label.substringBefore(" "),
            if (widest) WIDEST_GREGORIAN else label.substringAfter(" "),
            YEAR,
            if (!withHijri) null else if (widest) WIDEST_HIJRI else hijri,
            if (withHijri) HIJRI_YEAR else null
        )

    private fun jan15(
        sea: Boolean,
        appDates: String = "gregorian-first",
        widest: Boolean = false,
        hijri: Boolean = true
    ): String {
        val upcoming = NAMES.indices.map { i ->
            Upcoming(NAMES[i], on15th(TIMES[i]), TIMES[i], day = 0)
        } + listOf(
            Upcoming("Fajr", JAN_16_FAJR, TOMORROW_TIMES[FAJR], day = 2),
            // The 16th's ordinary row, which takes over once its Fajr comes in.
            *(1 until NAMES.size).map { i ->
                Upcoming(NAMES[i], on16th(TOMORROW_TIMES[i]), TOMORROW_TIMES[i], day = 1)
            }.toTypedArray()
        )
        fun d(vararg dates: Dates) = dates.toList()
        fun dates(label: String, hijriDate: String, from: Long? = null, widest: Boolean) =
            dates(label, hijriDate, from, widest, hijri)
        return json(
            listOf(
                Day(
                    DATE, NAMES, TIMES, SKY_15TH,
                    dates = d(
                        dates(DATE, HIJRI, widest = widest),
                        dates(DATE, HIJRI_AFTER_MAGHRIB, on15th(TIMES[MAGHRIB]), widest)
                    )
                ),
                Day(
                    TOMORROW_DATE, NAMES, TOMORROW_TIMES, SKY_16TH,
                    dates = d(
                        dates(TOMORROW_DATE, HIJRI_AFTER_MAGHRIB, widest = widest),
                        dates(
                            TOMORROW_DATE, TOMORROW_HIJRI_AFTER_MAGHRIB,
                            on16th(TOMORROW_TIMES[MAGHRIB]), widest
                        )
                    )
                ),
                // The night keeps the date that turned at Maghrib; its
                // Gregorian date turns at the reader's midnight.
                Day(
                    DATE, NIGHT_NAMES, NIGHT_TIMES, SKY_16TH, MIDNIGHT_16TH to TOMORROW_DATE,
                    dates = d(
                        dates(DATE, HIJRI_AFTER_MAGHRIB, widest = widest),
                        dates(TOMORROW_DATE, HIJRI_AFTER_MAGHRIB, MIDNIGHT_16TH, widest)
                    )
                )
            ),
            upcoming,
            sea,
            appDates
        )
    }

    /** The 15th's payload on a 12-hour clock. */
    fun forJan15TwelveHour(): String {
        val upcoming = NAMES.indices.map { i ->
            Upcoming(NAMES[i], on15th(TIMES[i]), TIMES_12[i], day = 0)
        } + listOf(
            Upcoming("Fajr", JAN_16_FAJR, TOMORROW_TIMES_12[FAJR], day = 2),
            *(1 until NAMES.size).map { i ->
                Upcoming(NAMES[i], on16th(TOMORROW_TIMES[i]), TOMORROW_TIMES_12[i], day = 1)
            }.toTypedArray()
        )
        return json(
            listOf(
                Day(DATE, NAMES, TIMES_12, SKY_15TH),
                Day(TOMORROW_DATE, NAMES, TOMORROW_TIMES_12, SKY_16TH),
                Day(DATE, NIGHT_NAMES, NIGHT_TIMES_12, SKY_16TH, MIDNIGHT_16TH to TOMORROW_DATE)
            ),
            upcoming
        )
    }

    /**
     * The same day's names and clock strings, with the instants moved so that
     * `next` is due `inMillis` after `now` and the rest follow it.
     *
     * For tests on a device, where the widgets read the real clock and a fixed
     * date would already be in the past.
     */
    fun relativeTo(now: Long, next: Int, inMillis: Long = 2 * HOUR): String {
        val instants = NAMES.indices.map { i -> now + inMillis + (i - next) * HOUR }
        val upcoming = (next until NAMES.size).map { i ->
            Upcoming(NAMES[i], instants[i], TIMES[i], day = 0)
        }
        return json(listOf(Day(DATE, NAMES, TIMES, skyTimes(instants))), upcoming)
    }

    private data class Upcoming(val name: String, val at: Long, val time: String, val day: Int)

    private data class Day(
        val date: String,
        val names: List<String>,
        val times: List<String>,
        val sky: List<Long>,
        /** A night row's date from the reader's midnight on, as the payload writes it. */
        val after: Pair<Long, String>? = null,
        /** The row's dates in both calendars (MEL-394). */
        val dates: List<Dates> = emptyList()
    )

    private data class Dates(
        val from: Long?,
        val weekday: String,
        val gregorian: String,
        val gregorianYear: String,
        val hijri: String?,
        val hijriYear: String?
    )

    private fun json(
        days: List<Day>,
        upcoming: List<Upcoming>,
        sea: Boolean = false,
        appDates: String = "gregorian-first"
    ): String {
        val dayJson = days.joinToString(",") { (date, names, times, sky, after, dates) ->
            val prayers = names.indices.joinToString(",") { i ->
                """{"name":"${names[i]}","time":"${times[i]}"}"""
            }
            val dateAfter =
                after?.let { (at, label) -> ""","dateAfter":{"at":$at,"label":"$label"}""" } ?: ""
            val datesJson = if (dates.isEmpty()) "" else ""","dates":[""" +
                dates.joinToString(",") { d ->
                    val from = d.from?.let { """"from":$it,""" } ?: ""
                    val hijri = d.hijri?.let { ""","hijri":"$it","hijriYear":"${d.hijriYear}"""" } ?: ""
                    """{$from"weekday":"${d.weekday}","gregorian":"${d.gregorian}",""" +
                        """"gregorianYear":"${d.gregorianYear}"$hijri}"""
                } + "]"
            """{"dateLabel":"$date"$dateAfter,"prayers":[$prayers]$datesJson,"sky":[${sky.joinToString(",")}]}"""
        }
        val next = upcoming.joinToString(",") { (name, at, time, day) ->
            """{"name":"$name","at":$at,"time":"$time","day":$day}"""
        }
        return """
            {
              "version": ${WidgetPayload.SUPPORTED_VERSION},
              "generatedAt": 0,
              "locationLabel": "$LOCATION",
              "skyStyle": "${if (sea) "sea" else "sky"}",
              "place": ${if (sea) """{"lat":51.5073,"lon":-0.12755}""" else "null"},
              "hijriDates": "$appDates",${if (sea) "\n              \"sunSize\": $SEA_SUN_SIZE,\n              \"sunSink\": $SEA_SUN_SINK," else ""}
              "days": [$dayJson],
              "upcoming": [$next],
              "skyColours": $SKY_COLOURS
            }
        """.trimIndent()
    }
}
