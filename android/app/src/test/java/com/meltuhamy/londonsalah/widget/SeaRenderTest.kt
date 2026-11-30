package com.meltuhamy.londonsalah.widget

import android.graphics.Bitmap
import android.graphics.Color
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.io.FileOutputStream
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Sea's picture, drawn from the real payload fixture.
 *
 * The day card's sky is drawn with WebGL; this is the widgets' CPU port of it
 * (SeaPainter). The test checks that it draws, that it is not one flat colour,
 * and that its text tone follows the light - and writes each picture to
 * build/sea-preview so a change can be looked at. The model itself is held to
 * TypeScript by WidgetRealSkyTest.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = WidgetHarness.PHONE)
class SeaRenderTest {

    private val fixtures: File = generateSequence(File("").absoluteFile) { it.parentFile }
        .map { File(it, "fixtures/widget-payload") }
        .first { it.isDirectory }

    private val payload =
        WidgetPayload.parse(File(fixtures, "london-2026-01-15.json").readText())!!

    private val previews = File(System.getProperty("user.dir"), "build/sea-preview")

    private fun at(iso: String) = java.time.Instant.parse(iso).toEpochMilli()

    private fun scene(iso: String): SeaScene = payload.seaAt(at(iso))!!

    @Test
    fun `the payload follows the theme, and carries where it is seen from`() {
        assertEquals(WidgetSkyStyle.SEA, payload.skyStyle)
        assertEquals(Place(51.5073, -0.12755), payload.place)
        assertTrue(payload.seaAt(at("2026-01-15T12:00:00Z")) != null)
    }

    @Test
    fun `paints every shape at every part of the day`() {
        previews.mkdirs()
        val moments = listOf(
            "2026-01-15T03:00:00Z", // night
            "2026-01-15T06:00:00Z", // dawn
            "2026-01-15T07:30:00Z", // before sunrise
            "2026-01-15T12:00:00Z", // midday
            "2026-01-15T16:24:00Z", // Maghrib
            "2026-01-15T18:30:00Z", // dusk
            "2026-01-15T22:00:00Z" // night
        )
        for ((kind, size) in WidgetHarness.SIZES.mapValues { it.value.first() }) {
            for (iso in moments) {
                val picture = SeaPainter.paint(
                    scene(iso),
                    size.first,
                    size.second,
                    density = 2f,
                    horizonY = WidgetRenderer.seaHorizon(kind),
                    sunDp = WidgetRenderer.sunDiameterDp(
                        size.first, size.second,
                        kind == WidgetKind.COMPACT || kind == WidgetKind.COLUMN
                    )
                )
                val name = "${kind.name.lowercase()}-${iso.substring(11, 16).replace(":", "")}.png"
                FileOutputStream(File(previews, name)).use {
                    picture.bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)
                }
                assertTrue("$name is not flat", distinctColours(picture.bitmap) > 2)
            }
        }
        println("Sea previews: $previews")
    }

    @Test
    fun `the Sky palette draws Sea, with text that can read on it`() {
        val json = File(fixtures, "london-2026-01-15.json").readText()
        val noon = WidgetHarness.draw(
            WidgetKind.WIDE,
            390 to 139,
            WidgetConfig(palette = WidgetPalette.SKY),
            at("2026-01-15T12:00:00Z"),
            json
        )
        assertNotNull("Sea is drawn", noon.skyPicture())
        val name = WidgetHarness.NAME_VIEWS.getValue(WidgetKind.WIDE)[0]
        // Midday is bright: the widget's words are dark.
        assertTrue("noon text is dark", Color.green(noon.textColor(name)) < 80)

        val night = WidgetHarness.draw(
            WidgetKind.WIDE,
            390 to 139,
            WidgetConfig(palette = WidgetPalette.SKY),
            at("2026-01-15T22:00:00Z"),
            json
        )
        assertTrue("night text is pale", Color.green(night.textColor(name)) > 180)
    }

    @Test
    fun `reads light text at night and dark text at noon`() {
        val night = SeaPainter.paint(
            scene("2026-01-15T22:00:00Z"), 320, 150, 2f, 0.70, 40f
        )
        val noon = SeaPainter.paint(
            scene("2026-01-15T12:00:00Z"), 320, 150, 2f, 0.70, 40f
        )
        assertTrue("night is pale", night.tone.lightText)
        assertTrue("noon is dark", !noon.tone.lightText)
    }

    private fun distinctColours(bitmap: Bitmap): Int {
        val seen = HashSet<Int>()
        for (y in 0 until bitmap.height step 3) {
            for (x in 0 until bitmap.width step 3) {
                seen.add(bitmap.getPixel(x, y))
                if (seen.size > 8) return seen.size
            }
        }
        return seen.size
    }
}
