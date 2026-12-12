package com.meltuhamy.londonsalah.widget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The only logic on the native side worth testing: reading the payload, and
 * picking which prayer is next. Everything else about prayer times was decided
 * in TypeScript, where it is covered far more thoroughly.
 */
class WidgetPayloadTest {

    private fun payloadJson(
        version: Int = WidgetPayload.SUPPORTED_VERSION,
        upcoming: String
    ) = """
        {
          "version": $version,
          "generatedAt": 0,
          "locationLabel": "London",
          "days": [
            {
              "dateLabel": "Sun 15 Feb",
              "prayers": [
                { "name": "Fajr", "time": "05:36" },
                { "name": "Shuruq", "time": "07:13" },
                { "name": "Duhr", "time": "12:20" },
                { "name": "Asr", "time": "14:45" },
                { "name": "Maghrib", "time": "17:18" },
                { "name": "Isha", "time": "18:48" }
              ],
              "sky": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
            },
            {
              "dateLabel": "Mon 16 Feb",
              "prayers": [
                { "name": "Fajr", "time": "05:34" },
                { "name": "Shuruq", "time": "07:11" },
                { "name": "Duhr", "time": "12:20" },
                { "name": "Asr", "time": "14:47" },
                { "name": "Maghrib", "time": "17:20" },
                { "name": "Isha", "time": "18:50" }
              ],
              "sky": [11, 12, 13, 14, 15, 16, 17, 18, 19, 20]
            }
          ],
          "upcoming": $upcoming,
          "skyColours": ${PayloadFixture.SKY_COLOURS}
        }
    """.trimIndent()

    @Test
    fun `reads a payload the app wrote`() {
        val payload = WidgetPayload.parse(
            payloadJson(upcoming = """[{ "name": "Duhr", "at": 2000, "time": "12:20", "day": 0 }]""")
        )!!

        assertEquals("London", payload.locationLabel)
        assertEquals(listOf("Sun 15 Feb", "Mon 16 Feb"), payload.days.map { it.dateLabel })
        assertEquals(6, payload.days[0].prayers.size)
        assertEquals("12:20", payload.days[0].prayers[2].time)
        assertEquals("12:20", payload.upcoming[0].time)
    }

    @Test
    fun `shows the day the next prayer is on`() {
        // After Isha the next prayer is tomorrow's Fajr, so the widget shows
        // tomorrow - and a widget left alone keeps moving on, day by day.
        val payload = WidgetPayload.parse(
            payloadJson(
                upcoming = """
                    [{ "name": "Isha", "at": 1000, "time": "18:48", "day": 0 },
                     { "name": "Fajr", "at": 2000, "time": "05:34", "day": 1 }]
                """.trimIndent()
            )
        )!!

        assertEquals("Sun 15 Feb", payload.dayOf(payload.nextAfter(500)!!)!!.dateLabel)
        assertEquals("Mon 16 Feb", payload.dayOf(payload.nextAfter(1500)!!)!!.dateLabel)
    }

    @Test
    fun `picks the first prayer still ahead`() {
        val payload = WidgetPayload.parse(
            payloadJson(
                upcoming = """
                    [{ "name": "Fajr", "at": 1000, "time": "05:36", "day": 0 },
                     { "name": "Duhr", "at": 2000, "time": "12:20", "day": 0 },
                     { "name": "Asr",  "at": 3000, "time": "14:45", "day": 0 }]
                """.trimIndent()
            )
        )!!

        assertEquals("Duhr", payload.nextAfter(1500)!!.name)
        // Exactly on a prayer time counts as passed, so the widget moves on
        // rather than showing a countdown of zero.
        assertEquals("Duhr", payload.nextAfter(1000)!!.name)
        assertEquals("Fajr", payload.nextAfter(999)!!.name)
    }

    @Test
    fun `reports nothing once the written window runs out`() {
        val payload = WidgetPayload.parse(
            payloadJson(upcoming = """[{ "name": "Fajr", "at": 1000, "time": "05:36", "day": 0 }]""")
        )!!
        assertNull(payload.nextAfter(5000))
    }

    @Test
    fun `reports nothing when nothing was written ahead`() {
        val payload = WidgetPayload.parse(payloadJson(upcoming = "[]"))!!
        assertNull(payload.nextAfter(0))
    }

    @Test
    fun `refuses an entry with a field missing`() {
        // No "time": the widget would have nothing to show in the TIME mode,
        // and half a payload is not one to trust.
        assertNull(
            WidgetPayload.parse(payloadJson(upcoming = """[{ "name": "Fajr", "at": 1000, "day": 0 }]"""))
        )
    }

    @Test
    fun `reads each day's sky and the colours to paint it`() {
        val payload = WidgetPayload.parse(payloadJson(upcoming = "[]"))!!
        assertEquals((11L..20L).toList(), payload.days[1].sky.toList())
        assertEquals(10, payload.skyColours.size)
        assertEquals(SkyColours("#4f9ae4", "#7dbbef", "#b9def8"), payload.skyColours[4])
    }

    @Test
    fun `refuses a day without its sky`() {
        // A Sky widget would have nothing to draw, and version 4 always has it.
        val noSky = payloadJson(upcoming = "[]")
            .replace(""""sky": [11, 12, 13, 14, 15, 16, 17, 18, 19, 20]""", """"sky": [11, 12]""")
        assertNull(WidgetPayload.parse(noSky))
    }

    @Test
    fun `still reads the payload the version before the sky wrote`() {
        // After an upgrade, until the app is opened, this is what every
        // placed widget holds. Its times still show; there is just no sky.
        val before = payloadJson(
            version = WidgetPayload.SKYLESS_VERSION,
            upcoming = """[{ "name": "Duhr", "at": 2000, "time": "12:20", "day": 0 }]"""
        )
            .replace(Regex(""",\s*"sky": \[[^\]]*\]"""), "")
            .replace(Regex(""",\s*"skyColours": \[.*\]\s*}\s*$""", RegexOption.DOT_MATCHES_ALL), "\n}")
        val payload = WidgetPayload.parse(before)!!

        assertEquals("Duhr", payload.nextAfter(1000)!!.name)
        assertEquals("05:36", payload.days[0].prayers[0].time)
        assertNull(payload.skyAt(1000))
        // Only a payload that has a sky must have the whole of it.
        assertNull(WidgetPayload.parse(before.replace(
            "\"version\": ${WidgetPayload.SKYLESS_VERSION}",
            "\"version\": ${WidgetPayload.SUPPORTED_VERSION}"
        )))
    }

    @Test
    fun `still reads a version 6 payload, with no notices`() {
        val json = PayloadFixture.forJan15().replace(
            "\"version\": ${WidgetPayload.SUPPORTED_VERSION}",
            "\"version\": ${WidgetPayload.HIJRI_VERSION}"
        )
        val payload = WidgetPayload.parse(json)!!
        assertTrue(payload.hasHijri)
        assertTrue(payload.notices.isEmpty())
        assertNull(payload.noticeAt(PayloadFixture.ONE_PM))
    }

    @Test
    fun `redraws at a notice's start and end, and shows it only between them`() {
        // Both ends sit between Asr (14:01) and Maghrib (16:23), so each is
        // the next redraw rather than a prayer that falls first.
        val asr = PayloadFixture.on15th("14:01")
        val from = PayloadFixture.on15th("15:00")
        val to = PayloadFixture.on15th("15:30")
        val payload = WidgetPayload.parse(PayloadFixture.withNotice(from = from, to = to))!!
        assertEquals(asr, payload.nextRedrawAfter(PayloadFixture.ONE_PM))
        assertEquals(from, payload.nextRedrawAfter(asr))
        assertEquals(to, payload.nextRedrawAfter(from))
        assertNull(payload.noticeAt(from - 1))
        assertEquals("Dhul Hijjah tomorrow? ›", payload.noticeAt(from)?.text)
        assertEquals("Dhul Hijjah tomorrow? ›", payload.noticeAt(to - 1)?.text)
        assertNull(payload.noticeAt(to))
    }

    @Test
    fun `reads the fixture the render tests draw from`() {
        // If this fails, every render test fails with it for a reason that
        // has nothing to do with drawing - so it is worth saying so here.
        val payload = WidgetPayload.parse(PayloadFixture.forJan15())!!

        assertEquals(PayloadFixture.NAMES, payload.days[0].prayers.map { it.name })
        assertEquals("Asr", payload.nextAfter(PayloadFixture.ONE_PM)!!.name)
        assertEquals("Maghrib", payload.nextAfter(PayloadFixture.THREE_PM)!!.name)

        val tomorrow = payload.nextAfter(PayloadFixture.AFTER_ISHA)!!
        assertEquals("Fajr", tomorrow.name)
        assertEquals("06:19", tomorrow.time)
    }

    @Test
    fun `reads the night's display row the app writes for Fajr`() {
        val payload = WidgetPayload.parse(PayloadFixture.forJan15())!!

        // Between the 15th's Isha and the 16th's Fajr, and after midnight too,
        // the row keeps the evening's times with Fajr last. The date is the
        // reader's own, as on the day card: the evening's until midnight, the
        // 16th's after. This is what the app writes for the widget to bind;
        // no native arithmetic.
        for ((now, date) in listOf(
            PayloadFixture.AFTER_ISHA to PayloadFixture.DATE,
            PayloadFixture.MIDNIGHT_16TH - 1 to PayloadFixture.DATE,
            PayloadFixture.MIDNIGHT_16TH to PayloadFixture.TOMORROW_DATE,
            PayloadFixture.on15th("02:00") + 24 * 60 * 60 * 1000 to PayloadFixture.TOMORROW_DATE
        )) {
            val next = payload.nextAfter(now)!!
            val row = payload.dayOf(next)!!
            assertEquals("Fajr", next.name)
            assertEquals(date, row.dateLabelAt(now))
            assertEquals(PayloadFixture.NIGHT_TIMES, row.prayers.map { it.time })
        }

        // So the widgets are redrawn at midnight, not only at Fajr.
        assertEquals(PayloadFixture.MIDNIGHT_16TH, payload.nextRedrawAfter(PayloadFixture.AFTER_ISHA))
        assertEquals(
            payload.nextAfter(PayloadFixture.MIDNIGHT_16TH)!!.at,
            payload.nextRedrawAfter(PayloadFixture.MIDNIGHT_16TH)
        )
        assertEquals(
            payload.nextAfter(PayloadFixture.ONE_PM)!!.at,
            payload.nextRedrawAfter(PayloadFixture.ONE_PM)
        )

        // At Fajr the row is the new day's ordinary one again, with no stale
        // state from the night.
        val atFajr = payload.nextAfter(PayloadFixture.on15th("06:19") + 24 * 60 * 60 * 1000)!!
        assertEquals("Shuruq", atFajr.name)
        assertEquals(PayloadFixture.TOMORROW_TIMES, payload.dayOf(atFajr)!!.prayers.map { it.time })
    }

    private fun WidgetDay.lines(
        at: Long,
        order: DateOrder,
        showDay: Boolean = false,
        showYear: Boolean = false
    ) = dateLinesAt(at, order, showDay, showYear).let { it.main to it.other }

    @Test
    fun `reads the dates in both calendars, turning at Maghrib (MEL-394)`() {
        val payload = WidgetPayload.parse(PayloadFixture.forJan15Dates("hijri-first"))!!
        assertEquals(DateOrder.HIJRI_FIRST, payload.appDates)
        assertTrue(payload.hasHijri)

        val day = payload.days[0]
        val maghrib = PayloadFixture.on15th(PayloadFixture.TIMES[PayloadFixture.MAGHRIB])
        val date = PayloadFixture.PLAIN_DATE
        val hijri = PayloadFixture.HIJRI
        assertEquals(date to hijri, day.lines(PayloadFixture.ONE_PM, DateOrder.GREGORIAN_FIRST))
        assertEquals(
            date to PayloadFixture.HIJRI_AFTER_MAGHRIB,
            day.lines(maghrib, DateOrder.GREGORIAN_FIRST)
        )
        assertEquals(hijri to date, day.lines(PayloadFixture.ONE_PM, DateOrder.HIJRI_FIRST))
        assertEquals(hijri to null, day.lines(PayloadFixture.ONE_PM, DateOrder.HIJRI))
        assertEquals(date to null, day.lines(PayloadFixture.ONE_PM, DateOrder.GREGORIAN))
        // Maghrib is a prayer, so a redraw is due then already.
        assertEquals(maghrib, payload.nextRedrawAfter(PayloadFixture.THREE_PM))
    }

    @Test
    fun `the weekday leads the first line, and each calendar has its own year`() {
        val day = WidgetPayload.parse(PayloadFixture.forJan15())!!.days[0]
        val at = PayloadFixture.ONE_PM
        assertEquals(
            "Thu 15 Jan" to "26 Rajab",
            day.lines(at, DateOrder.GREGORIAN_FIRST, showDay = true)
        )
        assertEquals(
            "Thu 26 Rajab" to "15 Jan",
            day.lines(at, DateOrder.HIJRI_FIRST, showDay = true)
        )
        assertEquals(
            "15 Jan 2026" to "26 Rajab 1447",
            day.lines(at, DateOrder.GREGORIAN_FIRST, showYear = true)
        )
        assertEquals(
            "Thu 26 Rajab 1447" to null,
            day.lines(at, DateOrder.HIJRI, showDay = true, showYear = true)
        )
        assertEquals(
            "Thu 15 Jan 2026" to null,
            day.lines(at, DateOrder.GREGORIAN, showDay = true, showYear = true)
        )
    }

    @Test
    fun `turns the night's dates at midnight, and redraws then`() {
        val payload = WidgetPayload.parse(PayloadFixture.forJan15())!!
        val row = payload.dayOf(payload.nextAfter(PayloadFixture.AFTER_ISHA)!!)!!
        assertEquals(
            PayloadFixture.PLAIN_DATE to PayloadFixture.HIJRI_AFTER_MAGHRIB,
            row.lines(PayloadFixture.AFTER_ISHA, DateOrder.GREGORIAN_FIRST)
        )
        assertEquals(
            PayloadFixture.TOMORROW_PLAIN_DATE to PayloadFixture.HIJRI_AFTER_MAGHRIB,
            row.lines(PayloadFixture.MIDNIGHT_16TH, DateOrder.GREGORIAN_FIRST)
        )
        assertEquals(PayloadFixture.MIDNIGHT_16TH, payload.nextRedrawAfter(PayloadFixture.AFTER_ISHA))
    }

    @Test
    fun `shows the Gregorian date alone with no Hijri dates, whatever was chosen`() {
        val payload = WidgetPayload.parse(PayloadFixture.forJan15WithoutHijri())!!
        assertFalse(payload.hasHijri)
        for (order in DateOrder.values()) {
            assertEquals(
                PayloadFixture.PLAIN_DATE to null,
                payload.days[0].lines(PayloadFixture.ONE_PM, order)
            )
            assertEquals(
                "Thu 15 Jan 2026" to null,
                payload.days[0].lines(PayloadFixture.ONE_PM, order, showDay = true, showYear = true)
            )
        }
    }

    @Test
    fun `still reads the payload the version before the Hijri date wrote, as Gregorian`() {
        val before = PayloadFixture.forJan15().replace(
            "\"version\": ${WidgetPayload.SUPPORTED_VERSION}",
            "\"version\": ${WidgetPayload.SEA_VERSION}"
        )
        val payload = WidgetPayload.parse(before)!!
        assertFalse(payload.hasHijri)
        assertEquals(DateOrder.GREGORIAN_FIRST, payload.appDates)
        // Its date label as it is, until the app is next opened.
        assertEquals(
            PayloadFixture.DATE to null,
            payload.days[0].lines(PayloadFixture.ONE_PM, DateOrder.GREGORIAN_FIRST)
        )
    }

    @Test
    fun `the Calendar choice follows the app, and Both takes its order`() {
        for (app in DateOrder.values()) {
            assertEquals(app, WidgetCalendar.APP.order(app))
            assertEquals(DateOrder.GREGORIAN, WidgetCalendar.GREGORIAN.order(app))
            assertEquals(DateOrder.HIJRI, WidgetCalendar.HIJRI.order(app))
        }
        assertEquals(DateOrder.HIJRI_FIRST, WidgetCalendar.BOTH.order(DateOrder.HIJRI_FIRST))
        assertEquals(DateOrder.GREGORIAN_FIRST, WidgetCalendar.BOTH.order(DateOrder.GREGORIAN))
        assertEquals(DateOrder.GREGORIAN_FIRST, WidgetCalendar.BOTH.order(DateOrder.GREGORIAN_FIRST))
    }

    @Test
    fun `refuses anything it cannot trust`() {
        assertNull(WidgetPayload.parse(null))
        assertNull(WidgetPayload.parse(""))
        assertNull(WidgetPayload.parse("not json"))
        assertNull(WidgetPayload.parse("""{"version":1}"""))
        // The previous version's shape, with one "today" and no "days".
        assertNull(WidgetPayload.parse(payloadJson(upcoming = "[]").replace("\"days\"", "\"today\"")))
        // A payload from a future version: better to show nothing than to
        // guess at a shape that has changed.
        assertNull(WidgetPayload.parse(payloadJson(version = 99, upcoming = "[]")))
    }

    @Test
    fun `reads a debug preview instant and ignores its absence`() {
        val upcoming = """[{ "name": "Duhr", "at": 2000, "time": "12:20", "day": 0 }]"""
        assertNull(WidgetPayload.parse(payloadJson(upcoming = upcoming))!!.previewAt)
        val withPin = payloadJson(upcoming = upcoming).replace(
            "\"generatedAt\": 0",
            "\"generatedAt\": 0, \"previewAt\": 1809900000000"
        )
        assertEquals(1809900000000L, WidgetPayload.parse(withPin)!!.previewAt)
    }
}
