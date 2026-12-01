package com.meltuhamy.londonsalah.widget

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import android.widget.FrameLayout
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.MediumTest
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

/**
 * Sea as the widget draws it: no picture made by the app beforehand, the
 * shader compiled and run in the widget's own render path, on this device.
 *
 * Writes what it drew to the app's external files, so the sky can be looked
 * at as well as asserted on.
 */
@RunWith(AndroidJUnit4::class)
@MediumTest
class SeaGlWidgetTest {

    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context: Context = instrumentation.targetContext

    /** The moments drawn, at fixed instants on the fixture's 15 January. */
    private val moments = mapOf(
        "before-fajr" to PayloadFixture.BEFORE_FAJR,
        "after-shuruq" to PayloadFixture.AFTER_SHURUQ,
        "midday" to PayloadFixture.ONE_PM,
        "twilight" to PayloadFixture.TWILIGHT,
        "isha" to PayloadFixture.AFTER_ISHA
    )

    @Test
    fun aSeaWidgetDrawsItsOwnSky() {
        WidgetStore.write(context, PayloadFixture.forJan15Sea())
        for ((name, now) in moments) {
            SeaGl.lastDrawn = null
            val views = WidgetRenderer.render(
                context = context,
                kind = WidgetKind.WIDE,
                config = WidgetConfig(palette = WidgetPalette.SKY),
                sizeDp = 150,
                nowMillis = now,
                boxDp = 320 to 150
            )
            val drawn = SeaGl.lastDrawn
            assertNotNull("$name: the widget fell back to a painter", drawn)

            val view = views.apply(context, FrameLayout(context))
            val width = (320 * context.resources.displayMetrics.density).toInt()
            val height = (150 * context.resources.displayMetrics.density).toInt()
            view.measure(
                View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(height, View.MeasureSpec.EXACTLY)
            )
            view.layout(0, 0, view.measuredWidth, view.measuredHeight)
            val shot = Bitmap.createBitmap(
                view.measuredWidth, view.measuredHeight, Bitmap.Config.ARGB_8888
            )
            view.draw(Canvas(shot))
            val colours = IntArray(shot.width * shot.height)
            shot.getPixels(colours, 0, shot.width, 0, 0, shot.width, shot.height)
            assertTrue("$name: the widget is blank", colours.toHashSet().size > 200)

            val file = File(
                instrumentation.targetContext.getExternalFilesDir(null),
                "sea-widget-$name.png"
            )
            file.parentFile?.mkdirs()
            file.outputStream().use { shot.compress(Bitmap.CompressFormat.PNG, 100, it) }
            println("SEA WIDGET: wrote ${file.absolutePath}, GL $drawn")
        }
    }
}
