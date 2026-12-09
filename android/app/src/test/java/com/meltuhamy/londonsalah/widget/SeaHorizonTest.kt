package com.meltuhamy.londonsalah.widget

import android.view.View
import com.meltuhamy.londonsalah.R
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import kotlin.math.abs

/**
 * The Sea's horizon is a fixed share of each widget's height
 * ([WidgetRenderer.seaHorizon]), since a RemoteViews cannot be measured
 * when it is drawn. This holds each share to the edge it stands for, measured
 * from the laid-out widget at every size in [WidgetHarness.SIZES], so a
 * layout change that moves the row moves the horizon with it.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = WidgetHarness.PHONE)
class SeaHorizonTest {

    /** The view whose top edge the horizon is, for each kind. */
    private val edge = mapOf(
        // The top of the prayers' row, under the heading.
        WidgetKind.WIDE to R.id.prayer_col_0,
        // The top of the list of times, under the heading.
        WidgetKind.TALL to R.id.prayer_col_0,
        // One row is the whole widget: between the names and the times, as
        // the card's horizon runs through the middle of its row.
        WidgetKind.COMPACT to R.id.compact_time_0,
        // Six rows and no heading: the sea is a band behind the last row.
        WidgetKind.COLUMN to R.id.column_row_5,
        // Under the countdown: the place under it is not always shown.
        WidgetKind.TILE to R.id.tile_countdown
    )

    /** The kinds whose edge is the bottom of their view, not the top. */
    private val byBottom = setOf(WidgetKind.TILE)

    @Test
    fun `the horizon is where each layout's row begins, at every size`() {
        val off = mutableListOf<String>()
        for ((kind, sizes) in WidgetHarness.SIZES) {
            for (size in sizes) {
                val drawn = WidgetHarness.draw(kind, size)
                val view = drawn.root.findViewById<View>(edge.getValue(kind))
                val top = IntArray(2).also { view.getLocationInWindow(it) }[1] -
                    IntArray(2).also { drawn.root.getLocationInWindow(it) }[1]
                val y = if (kind in byBottom) top + view.height else top
                val measured = 1 - y.toDouble() / drawn.root.height
                // The fixture shows the Hijri date under the Gregorian one,
                // which the tall widget gives a line of its own (MEL-394).
                val extraLine = listOf(R.id.widget_date_above, R.id.widget_date_other).any {
                    drawn.root.findViewById<View>(it)?.visibility == View.VISIBLE
                }
                val set = WidgetRenderer.seaHorizon(kind, size, kind == WidgetKind.TALL && extraLine)
                println("Sea horizon $kind $size: measured %.3f, set %.3f".format(measured, set))
                if (abs(measured - set) > TOLERANCE) {
                    off += "$kind at $size: the edge is at %.2f, the horizon at %.2f"
                        .format(measured, set)
                }
            }
        }
        assertTrue(off.joinToString("\n"), off.isEmpty())
    }

    /**
     * On Sea a tall box keeps the six rows together at its foot and opens the
     * rest up (WidgetRenderer.tallPackDp): two thirds sky, a third sea, so
     * the horizon is a third of the way up from the rows to the heading.
     */
    @Test
    fun `on Sea a tall box packs its rows at the foot, under sky and sea`() {
        val json = File(fixtures, "london-2026-01-15.json").readText()
        val off = mutableListOf<String>()
        for (size in WidgetHarness.SIZES.getValue(WidgetKind.TALL)) {
            val drawn = WidgetHarness.draw(
                WidgetKind.TALL, size, WidgetConfig(palette = WidgetPalette.SKY),
                payload = json
            )
            val root = drawn.root
            val density = root.resources.displayMetrics.density
            fun topOf(id: Int) = IntArray(2).also { root.findViewById<View>(id).getLocationInWindow(it) }[1] -
                IntArray(2).also { root.getLocationInWindow(it) }[1]
            val first = topOf(R.id.prayer_col_0)
            val last = root.findViewById<View>(R.id.prayer_col_5)
            val rowsDp = (topOf(R.id.prayer_col_5) + last.height - first) / density
            val footDp = (root.height - topOf(R.id.prayer_col_5) - last.height) / density
            val extraLine = listOf(R.id.widget_date_above, R.id.widget_date_other).any {
                root.findViewById<View>(it)?.visibility == View.VISIBLE
            }
            val pad = WidgetRenderer.tallPackDp(size, extraLine, 1f)
            val horizon = WidgetRenderer.seaHorizon(WidgetKind.TALL, size, extraLine, 1f)
            val rowsTop = 1 - first.toDouble() / root.height
            val openTop = rowsTop + pad / size.second
            println("Sea tall $size: rows %.0fdp, foot %.0fdp, open %.0fdp, horizon %.3f"
                .format(rowsDp, footDp, pad, horizon))
            if (abs(footDp - 12) > 2) off += "$size: the rows end ${footDp}dp from the foot"
            if (pad > 0 && abs(rowsDp - 240) > 3) off += "$size: the rows are ${rowsDp}dp, not 240"
            val wanted = rowsTop + (openTop - rowsTop) / 3
            if (abs(horizon - wanted) > TOLERANCE) {
                off += "$size: the horizon is at %.2f, a third of the way up is %.2f"
                    .format(horizon, wanted)
            }
        }
        assertTrue(off.joinToString("\n"), off.isEmpty())
        // The Samsung 2 x 4 has room to spare: it is packed.
        assertTrue(WidgetRenderer.tallPackDp(WidgetHarness.SAMSUNG_TALL, false, 1f) > 100)
    }

    private val fixtures: File = generateSequence(File("").absoluteFile) { it.parentFile }
        .map { File(it, "fixtures/widget-payload") }
        .first { it.isDirectory }

    private companion object {
        /** About a line of small text in the smallest widgets. */
        const val TOLERANCE = 0.05
    }
}
