package com.meltuhamy.londonsalah.widget

import android.graphics.Bitmap
import android.graphics.Color
import com.meltuhamy.londonsalah.R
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
    fun `before Fajr the night's ends come from the calendar days, not the night rows`() {
        // The fixture was written before the 15th's Fajr, so that Fajr points
        // at a night row after the calendar days (MEL-373), which repeats the
        // 15th's sky points. The night before it ends at the 14th's Isha - no
        // later than Fajr - not at the Isha of whichever row came before it.
        val times = scene("2026-01-15T06:00:00Z").times
        assertEquals(payload.days[0].sky[1], times.fajr)
        assertTrue(times.prevIsha < times.fajr)
        assertEquals(payload.days[1].sky[1], times.nextFajr)
        assertEquals(2, WidgetPayload.calendarSky(payload.days.map { it.sky }).size)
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
                    horizonY = WidgetRenderer.seaHorizon(kind, size),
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
    fun `the Sky palette draws Sea, with every word in one colour that reads`() {
        val json = File(fixtures, "london-2026-01-15.json").readText()
        val moments = listOf(
            "2026-01-15T03:00:00Z", "2026-01-15T06:30:00Z", "2026-01-15T08:10:00Z",
            "2026-01-15T12:00:00Z", "2026-01-15T16:20:00Z", "2026-01-15T17:00:00Z",
            "2026-01-15T22:00:00Z"
        )
        for (iso in moments) {
            val drawn = WidgetHarness.draw(
                WidgetKind.WIDE, 390 to 139, WidgetConfig(palette = WidgetPalette.SKY), at(iso), json
            )
            val picture = drawn.skyPicture()
            assertNotNull("Sea is drawn at $iso", picture)
            val names = WidgetHarness.NAME_VIEWS.getValue(WidgetKind.WIDE)
            // The next prayer's cell is on the highlight; the others, the
            // countdown and the heading are all on the sky or the sea.
            // Colour apart from the fade, which is the strip's alone.
            val rgb = { c: Int -> c and 0x00FFFFFF }
            val colours = names.map { rgb(drawn.textColor(it)) }.toSet() - rgb(Color.WHITE)
            val countdown = rgb(drawn.textColor(R.id.widget_countdown))
            assertTrue(
                "one colour at $iso: $colours and ${Integer.toHexString(countdown)}",
                colours.isEmpty() || colours == setOf(countdown)
            )
            // The cells that are not next fade as the card's do on Sea: only
            // as far as the words can spare (dimFor), never the plain 0.6.
            val alphas = names.map { Color.alpha(drawn.textColor(it)) }.toSet()
            assertTrue("fades at $iso: $alphas", (alphas - setOf(255, 217, 184)).isEmpty())
        }
    }

    @Test
    fun `the sky gives way until each group of words reads, or as far as it may`() {
        for (iso in listOf(
            "2026-01-15T03:00:00Z", "2026-01-15T07:30:00Z", "2026-01-15T12:00:00Z",
            "2026-01-15T16:24:00Z", "2026-01-15T22:00:00Z"
        )) {
            for ((kind, size) in WidgetHarness.SIZES.mapValues { it.value.first() }) {
                val horizon = WidgetRenderer.seaHorizon(kind, size)
                val bitmap = SeaPainter.paint(
                    scene(iso), size.first, size.second, 2f, horizon, 30f
                ).bitmap
                val (settled, judgement) = SeaText.settle(bitmap, horizon)
                val pixels = IntArray(settled.width * settled.height)
                settled.getPixels(pixels, 0, settled.width, 0, 0, settled.width, settled.height)
                val line = ((1 - horizon) * settled.height).toInt()
                // The give-way fades across the line, so judge each side
                // clear of it.
                val margin = (0.04 * settled.height).toInt()
                for ((group, rows, give) in listOf(
                    Triple("sky", 0 until line - margin, judgement.skyGive),
                    Triple("sea", line + margin until settled.height, judgement.seaGive)
                )) {
                    if (rows.isEmpty()) continue
                    val got = SeaText.contrastOn(
                        SeaText.luminancesIn(pixels, settled.width, rows.first, rows.last + 1)
                    ).getValue(judgement.tone)
                    assertTrue(
                        "$kind $iso $group: Lc %.1f with give %.2f".format(got, give),
                        got >= SeaText.TARGET_CONTRAST - 2 || give >= SeaText.GIVE_CAP
                    )
                }
            }
        }
    }

    @Test
    fun `a widget no one has chosen colours for follows the app`() {
        val context = androidx.test.core.app.ApplicationProvider.getApplicationContext<android.content.Context>()
        val unsaved = 4242
        WidgetStore.write(context, PayloadFixture.forJan15Sea())
        assertEquals(WidgetPalette.SKY, WidgetConfig.load(context, unsaved).palette)
        WidgetStore.write(context, PayloadFixture.forJan15())
        assertEquals(WidgetPalette.SYSTEM, WidgetConfig.load(context, unsaved).palette)
        // A choice that was saved is kept, whatever the app's theme.
        WidgetConfig.save(context, unsaved, WidgetConfig(palette = WidgetPalette.DARK))
        WidgetStore.write(context, PayloadFixture.forJan15Sea())
        assertEquals(WidgetPalette.DARK, WidgetConfig.load(context, unsaved).palette)
    }

    @Test
    fun `reads light text at night`() {
        val night = SeaPainter.paint(
            scene("2026-01-15T22:00:00Z"), 320, 150, 2f, 0.42, 40f
        )
        val (_, judgement) = SeaText.settle(night.bitmap, 0.42)
        assertEquals(SeaText.Tone.WHITE, judgement.tone)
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
