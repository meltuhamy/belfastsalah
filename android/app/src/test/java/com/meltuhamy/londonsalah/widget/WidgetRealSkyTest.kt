package com.meltuhamy.londonsalah.widget

import java.io.File
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The Sea widgets' model, held to TypeScript's.
 *
 * RealSky repeats src/lib/realSky.ts. The fixtures in fixtures/real-sky are
 * written by the real model (realSky.fixture.test.ts) with every ten minutes
 * of a day, and every minute through dawn and the hour after Shuruq. If the
 * two drift apart - a change to realSky.ts not made here, or the other way
 * round - this fails.
 */
class WidgetRealSkyTest {

    /** The repository's fixtures, found from wherever Gradle runs the tests. */
    private val fixtures: File = generateSequence(File("").absoluteFile) { it.parentFile }
        .map { File(it, "fixtures/real-sky") }
        .first { it.isDirectory }

    private fun timesOf(json: JSONObject): SkyTimes {
        val times = json.getJSONObject("times")
        return SkyTimes(
            prevIsha = times.getLong("prevIsha"),
            fajr = times.getLong("fajr"),
            shuruq = times.getLong("shuruq"),
            duhr = times.getLong("duhr"),
            asr = times.getLong("asr"),
            maghrib = times.getLong("maghrib"),
            isha = times.getLong("isha"),
            nextFajr = times.getLong("nextFajr")
        )
    }

    private fun placeOf(json: JSONObject): Place {
        val place = json.getJSONObject("place")
        return Place(place.getDouble("lat"), place.getDouble("lon"))
    }

    private fun columnsOf(json: JSONObject): DoubleArray {
        val columns = json.getJSONArray("columns")
        return DoubleArray(columns.length()) { columns.getDouble(it) }
    }

    private val files = listOf(
        "istanbul-2026-11-27.json",
        "london-2026-01-15.json",
        "london-2026-06-21.json"
    )

    @Test
    fun `draws the same sky as the app at every sample`() {
        for (file in files) {
            val json = JSONObject(File(fixtures, file).readText())
            val times = timesOf(json)
            val place = placeOf(json)
            val columns = columnsOf(json)
            val samples = json.getJSONArray("samples")
            assertTrue("$file has samples", samples.length() > 200)

            for (i in 0 until samples.length()) {
                val expected = samples.getJSONObject(i)
                val at = expected.getLong("t")
                val moment = RealSky.skyMoment(at.toDouble(), times, place, columns)
                val label = "$file sample at $at"

                assertEquals(label + " el", expected.getDouble("el"), moment.sun.el, 1e-4)
                assertEquals(label + " discEl", expected.getDouble("discEl"), moment.sun.discEl, 1e-4)
                assertEquals(label + " az", expected.getDouble("az"), moment.sun.az, 1e-4)
                assertEquals(label + " trueEl", expected.getDouble("trueEl"), moment.sun.trueEl, 1e-4)
                assertEquals(label + " bearing", expected.getDouble("bearing"), moment.bearing, 1e-4)
                assertEquals(label + " exposure", expected.getDouble("exposure"), moment.exposure, 1e-6)
                assertEquals(label + " fajrAge", expected.getDouble("fajrAge"), moment.fajrAge, 1e-6)
                assertEquals(label + " dusk", expected.getDouble("dusk"), moment.dusk, 1e-6)
                assertEquals(label + " stars", expected.getDouble("stars"), moment.stars, 1e-6)
            }
        }
    }

    @Test
    fun `meets the timetable's anchors, and lifts the disc after Shuruq`() {
        val json = JSONObject(File(fixtures, "london-2026-01-15.json").readText())
        val times = timesOf(json)
        val place = placeOf(json)
        val r = RealSky.SUN_RADIUS

        assertEquals(RealSky.FAJR_ANGLE, RealSky.shownSun(times.fajr.toDouble(), times, place).el, 1e-6)
        assertEquals(-r, RealSky.shownSun(times.shuruq.toDouble(), times, place).el, 1e-6)
        assertEquals(-r, RealSky.shownSun(times.maghrib.toDouble(), times, place).el, 1e-6)
        assertEquals(RealSky.ISHA_ANGLE, RealSky.shownSun(times.isha.toDouble(), times, place).el, 1e-6)

        val lifted = RealSky.shownSun(times.shuruq + 60_000.0, times, place)
        assertEquals(2 * r + 1, lifted.discEl - lifted.el, 1e-6)
        // The disc is lifted, the light is not: the sky is lit from the
        // unlifted sun.
        val above = RealSky.shownSun(times.shuruq + 60_001.0, times, place)
        assertTrue(above.discEl > above.el)
    }

    @Test
    fun `reads the night's ends from the neighbouring days`() {
        val days = listOf(
            longArrayOf(0, 0, 0, 0, 0, 0, 0, 0, 111),
            longArrayOf(0, 222, 0, 0, 0, 0, 0, 0, 333),
            longArrayOf(0, 444, 0, 0, 0, 0, 0, 0, 0)
        )
        val times = RealSky.skyTimesFor(days, 1)!!
        assertEquals(111L, times.prevIsha)
        assertEquals(222L, times.fajr)
        assertEquals(333L, times.isha)
        assertEquals(444L, times.nextFajr)
    }

    @Test
    fun `puts the sun over each prayer's dot at its time`() {
        val json = JSONObject(File(fixtures, "london-2026-01-15.json").readText())
        val times = timesOf(json)
        val place = placeOf(json)
        val columns = columnsOf(json)
        val prayers = RealSky.prayerInstants(times)

        prayers.forEachIndexed { i, at ->
            val bearing = RealSky.viewBearing(at, times, place, columns)
            val sun = RealSky.sunPosition(at, place)
            val (x, _) = RealSky.onCard(sun.el, sun.az, bearing, 380.0, 252.0, 90.0)
            assertEquals("prayer $i", columns[i], x / 380.0, 1e-4)
        }
    }
}
