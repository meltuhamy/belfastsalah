package com.meltuhamy.londonsalah.widget

import android.view.View
import com.meltuhamy.londonsalah.R
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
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

    private companion object {
        /** About a line of small text in the smallest widgets. */
        const val TOLERANCE = 0.05
    }
}
