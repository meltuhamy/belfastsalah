package com.meltuhamy.londonsalah.widget

import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.time.Instant
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

/**
 * How Sea's sun sets and rises (MEL-405): the payload's `sunSink`, the disc
 * placed as src/lib/realSky.ts places it on the card - held to
 * fixtures/real-sky/sink.json - and the widget redrawn a minute at a time
 * while the disc moves.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
class WidgetSunSinkTest {

    private val fixtures: File = generateSequence(File("").absoluteFile) { it.parentFile }
        .map { File(it, "fixtures/real-sky") }
        .first { it.isDirectory }

    @Test
    fun `places the disc as the app does, every way of sinking`() {
        val json = JSONObject(File(fixtures, "sink.json").readText())
        val t = json.getJSONObject("times")
        val times = SkyTimes(
            prevIsha = t.getLong("prevIsha"), fajr = t.getLong("fajr"),
            shuruq = t.getLong("shuruq"), duhr = t.getLong("duhr"), asr = t.getLong("asr"),
            maghrib = t.getLong("maghrib"), isha = t.getLong("isha"), nextFajr = t.getLong("nextFajr")
        )
        val samples = json.getJSONArray("samples")
        assertTrue(samples.length() > 0)
        for (i in 0 until samples.length()) {
            val s = samples.getJSONObject(i)
            val sink = WidgetSunSink.parse(
                JSONObject().put("seconds", s.getDouble("seconds")).put("ease", s.getString("ease"))
            )
            val label = "${s.getString("ease")} over ${s.getDouble("seconds")}s, " +
                "radius ${s.getDouble("radius")}, at ${s.getLong("t")}"
            assertEquals(
                label, s.getDouble("discEl"),
                RealSky.discElFor(s.getDouble("t"), times, 0.0, s.getDouble("radius"), sink),
                1e-5
            )
        }
    }

    @Test
    fun `reads the payload's sink, and none when it is off`() {
        assertNull(WidgetSunSink.parse(null))
        assertNull(WidgetSunSink.parse(JSONObject("""{"seconds":0,"ease":"plunge"}""")))
        assertEquals(
            WidgetSunSink(300.0, WidgetSunSink.Ease.PLUNGE),
            WidgetSunSink.parse(JSONObject(PayloadFixture.SEA_SUN_SINK))
        )
        assertEquals(
            WidgetSunSink(600.0, WidgetSunSink.Ease.SMOOTH),
            WidgetSunSink.parse(JSONObject("""{"seconds":9000,"ease":"wobble"}"""))
        )
    }

    @Test
    fun `holds the disc clear of the sea until it sinks, gone at Maghrib`() {
        val payload = WidgetPayload.parse(PayloadFixture.forJan15Sea())!!
        val maghrib = payload.upcoming.first { it.name == "Maghrib" }.at
        val radius = { at: Long -> payload.seaAt(at)!!.moment.sunRadius }
        val lowerEdge = { at: Long -> payload.seaAt(at)!!.moment.sun.discEl - radius(at) }
        // Wholly above the sea the minute before the sink starts...
        assertTrue(lowerEdge(maghrib - 6 * 60_000) > 0.5)
        // ...under way through it...
        assertTrue(lowerEdge(maghrib - 60_000) < lowerEdge(maghrib - 4 * 60_000))
        // ...and its upper edge on the horizon as Maghrib comes in.
        val atMaghrib = payload.seaAt(maghrib)!!.moment
        assertEquals(0.0, atMaghrib.sun.discEl + atMaghrib.sunRadius, 0.05)
    }

    @Test
    fun `redraws a minute at a time while the disc rises or sinks`() {
        val payload = WidgetPayload.parse(PayloadFixture.forJan15Sea())!!
        val shuruq = payload.upcoming.first { it.name == "Shuruq" }.at
        val maghrib = payload.upcoming.first { it.name == "Maghrib" }.at
        val minute = 60_000L
        // Before Shuruq the next step is Shuruq itself; then each minute.
        assertEquals(shuruq, payload.sunStepAfter(shuruq - 30 * minute))
        assertEquals(shuruq + minute, payload.sunStepAfter(shuruq))
        assertEquals(shuruq + 3 * minute, payload.sunStepAfter(shuruq + 2 * minute + 10_000))
        // After the rise, the sink's start; through it, each minute to Maghrib.
        assertEquals(maghrib - 5 * minute, payload.sunStepAfter(shuruq + 5 * minute))
        assertEquals(maghrib - minute, payload.sunStepAfter(maghrib - 2 * minute))
        assertNull(payload.sunStepAfter(maghrib))
        // None without a sink, or off Sea.
        val noSink = WidgetPayload.parse(
            JSONObject(PayloadFixture.forJan15Sea()).apply { remove("sunSink") }.toString()
        )!!
        assertNull(noSink.sunStepAfter(shuruq))
        assertNull(WidgetPayload.parse(PayloadFixture.forJan15())!!.sunStepAfter(shuruq))
    }
}
