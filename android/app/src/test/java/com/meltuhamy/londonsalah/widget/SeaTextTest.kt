package com.meltuhamy.londonsalah.widget

import android.graphics.Color
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

/**
 * SeaText repeats the text rule in src/lib/realSky.ts. fixtures/real-sky/
 * text.json is that file's own answer (realSky.fixture.test.ts): a change to
 * the rule there fails here until it is made here too.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
class SeaTextTest {

    private val json: JSONObject = generateSequence(File("").absoluteFile) { it.parentFile }
        .map { File(it, "fixtures/real-sky/text.json") }
        .first { it.exists() }
        .let { JSONObject(it.readText()) }

    private fun tone(name: String) =
        if (name == "white") SeaText.Tone.WHITE else SeaText.Tone.BLACK

    private fun doubles(array: JSONArray) = DoubleArray(array.length()) { array.getDouble(it) }

    @Test
    fun `the constants match`() {
        assertEquals(json.getDouble("giveCap"), SeaText.GIVE_CAP, 0.0)
        assertEquals(json.getDouble("choose"), SeaText.CHOOSE_GIVE, 1e-9)
    }

    @Test
    fun `apca matches`() {
        val samples = json.getJSONArray("apca")
        for (i in 0 until samples.length()) {
            val s = samples.getJSONObject(i)
            val bg = SeaText.apcaLuminance(Color.parseColor(s.getString("bg")))
            assertEquals(
                s.toString(), s.getDouble("lc"), SeaText.apca(s.getDouble("text"), bg), 1e-4
            )
        }
    }

    @Test
    fun `the give-way matches`() {
        val samples = json.getJSONArray("givenWay")
        for (i in 0 until samples.length()) {
            val s = samples.getJSONObject(i)
            val got = SeaText.givenWay(tone(s.getString("tone")), s.getDouble("bg"), s.getDouble("give"))
            assertEquals(s.toString(), s.getDouble("got"), got, 1e-6)
        }
    }

    @Test
    fun `each group's contrast and the give it needs match`() {
        val groups = json.getJSONArray("groups")
        for (i in 0 until groups.length()) {
            val g = groups.getJSONObject(i)
            val lums = doubles(g.getJSONArray("lums"))
            for ((key, give) in listOf("contrast" to 0.0, "chosenOn" to SeaText.CHOOSE_GIVE)) {
                val want = g.getJSONObject(key)
                val got = SeaText.contrastOn(lums, give)
                assertEquals("$i $key black", want.getDouble("black"), got.getValue(SeaText.Tone.BLACK), 1e-4)
                assertEquals("$i $key white", want.getDouble("white"), got.getValue(SeaText.Tone.WHITE), 1e-4)
            }
            val needs = g.getJSONObject("give")
            for (name in listOf("black", "white")) {
                val got = SeaText.giveNeeded { SeaText.contrastOn(lums, it).getValue(tone(name)) }
                assertEquals("$i give $name", needs.getDouble(name), got, 1e-6)
            }
        }
    }

    @Test
    fun `the colour chosen for two groups matches`() {
        val groups = json.getJSONArray("groups")
        val pairs = json.getJSONArray("pairs")
        for (i in 0 until pairs.length()) {
            val p = pairs.getJSONObject(i)
            val which = p.getJSONArray("groups")
            val words = (0 until which.length()).map { k ->
                val lums = doubles(groups.getJSONObject(which.getInt(k)).getJSONArray("lums"))
                SeaText.JudgedWord(SeaText.contrastOn(lums, SeaText.CHOOSE_GIVE), (k + 1).toDouble())
            }
            assertEquals(p.toString(), tone(p.getString("tone")), SeaText.chooseTone(words, null))
        }
    }

    @Test
    fun `the strip's fade matches`() {
        val samples = json.getJSONArray("dim")
        for (i in 0 until samples.length()) {
            val s = samples.getJSONObject(i)
            assertEquals(s.toString(), s.getDouble("dim"), SeaText.dimFor(s.getDouble("lowest")), 0.0)
        }
    }
}
