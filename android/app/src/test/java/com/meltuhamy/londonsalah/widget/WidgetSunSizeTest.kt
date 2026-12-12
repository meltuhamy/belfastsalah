package com.meltuhamy.londonsalah.widget

import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.Instant
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

/**
 * The sun size prototype (MEL-405): the payload's `sunSize`, eased between
 * the day's prayers as src/lib/sunSize.ts eases it, and Sea's disc drawn at
 * that size, breaking the horizon at Shuruq and gone at Maghrib.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
class WidgetSunSizeTest {

    private val hour = 3_600_000L
    private val times = SkyTimes(
        prevIsha = 0, fajr = 5 * hour, shuruq = 7 * hour, duhr = 12 * hour,
        asr = 14 * hour, maghrib = 16 * hour, isha = 18 * hour, nextFajr = 29 * hour
    )
    private val size = WidgetSunSize(shuruq = 3.0, duhr = 1.0, asr = 2.0, maghrib = 4.0)

    @Test
    fun `is each prayer's own size at its time, eased between, held either side`() {
        assertEquals(3.0, size.scaleAt(times.shuruq.toDouble(), times), 1e-9)
        assertEquals(1.0, size.scaleAt(times.duhr.toDouble(), times), 1e-9)
        assertEquals(2.0, size.scaleAt(times.asr.toDouble(), times), 1e-9)
        assertEquals(4.0, size.scaleAt(times.maghrib.toDouble(), times), 1e-9)
        assertEquals(2.0, size.scaleAt(9.5 * hour, times), 1e-9)
        assertEquals(3.0, size.scaleAt(0.0, times), 1e-9)
        assertEquals(4.0, size.scaleAt(23.0 * hour, times), 1e-9)
    }

    @Test
    fun `reads the payload's size, kept to the app's range`() {
        assertNull(WidgetSunSize.parse(null))
        assertEquals(
            WidgetSunSize(1.0, 4.0, 0.5, 2.5),
            WidgetSunSize.parse(JSONObject("""{"shuruq":"big","duhr":9,"asr":0.1,"maghrib":2.5}"""))
        )
    }

    @Test
    fun `draws Sea's disc at the payload's size`() {
        val usual = WidgetPayload.parse(
            JSONObject(PayloadFixture.forJan15Sea()).apply { remove("sunSize"); remove("sunSink") }
                .toString()
        )!!
        assertNull(usual.sunSize)
        val json = JSONObject(PayloadFixture.forJan15Sea()).apply { remove("sunSink") }
            .put("sunSize", JSONObject("""{"shuruq":2.5,"duhr":2.5,"asr":2.5,"maghrib":2.5}"""))
            .toString()
        val larger = WidgetPayload.parse(json)!!

        val noon = Instant.parse("2026-01-15T12:00:00Z").toEpochMilli()
        val plain = usual.seaAt(noon)!!.moment
        val big = larger.seaAt(noon)!!.moment
        assertEquals(RealSky.SUN_RADIUS, plain.sunRadius, 1e-9)
        assertEquals(RealSky.SUN_RADIUS * 2.5, big.sunRadius, 1e-9)
        // The sky is lit from the same sun; the disc sits lower by the
        // difference in radius, so its upper edge still meets the horizon
        // at Shuruq and Maghrib.
        assertEquals(plain.sun.el, big.sun.el, 1e-9)
        assertEquals(plain.sun.discEl - 1.5 * RealSky.SUN_RADIUS, big.sun.discEl, 1e-9)
    }
}
