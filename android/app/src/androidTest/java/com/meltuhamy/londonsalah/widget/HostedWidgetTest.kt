package com.meltuhamy.londonsalah.widget

import android.appwidget.AppWidgetHost
import android.appwidget.AppWidgetHostView
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProviderInfo
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.util.SizeF
import android.util.TypedValue
import android.view.View
import android.widget.Button
import android.widget.CheckBox
import android.widget.RadioButton
import android.widget.TextView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.MediumTest
import androidx.test.platform.app.InstrumentationRegistry
import com.meltuhamy.londonsalah.R
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import kotlin.math.abs

/**
 * The widgets as the system runs them, with this test standing in for the
 * launcher.
 *
 * The JVM tests draw the widgets directly. What they cannot reach is
 * everything between a launcher and the renderer: that the manifest and the
 * provider XML describe five widgets the system accepts, that binding one
 * calls its provider, that the provider's RemoteViews reach the host, that a
 * resize comes back through onAppWidgetOptionsChanged, and that saving the
 * configuration screen redraws what is on the home screen. Here the test is
 * the host - an AppWidgetHost, as a launcher would have - so all of that runs
 * for real, on a device, without depending on any particular launcher.
 *
 * `appwidget grantbind` is what lets it: binding widgets normally takes a
 * dialog the user answers, and the shell can grant it outright.
 */
@RunWith(AndroidJUnit4::class)
@MediumTest
class HostedWidgetTest {

    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context: Context = instrumentation.targetContext
    private val manager = AppWidgetManager.getInstance(context)
    private lateinit var host: AppWidgetHost
    private val bound = mutableListOf<Int>()

    /** What the shell said to the grant, for when binding is refused anyway. */
    private var grantOutput = ""

    @Before
    fun hostWidgets() {
        // Installing the app does not register its widgets on the spot: the
        // widget service picks the package up when the install broadcast
        // reaches it, which on a slow emulator can be a few seconds behind.
        // Asking before then finds none - one run did - so wait for them.
        waitUntil("the system to register the widgets", timeoutMs = 30_000) {
            installedProviders().size == 5
        }

        // "current" is what the documentation gives for --user; the explicit
        // id is the same user on a test device, and is there in case a
        // system image reads the flag differently.
        grantOutput = listOf("current", "0").joinToString("\n") { user ->
            val command = "appwidget grantbind --package ${context.packageName} --user $user"
            "$ $command\n" + shell(command).ifBlank { "(no output)" }
        }

        // The device's real clock drives these widgets, so the times are
        // placed relative to it: Asr, at "14:01", due in two hours.
        WidgetStore.write(
            context,
            PayloadFixture.relativeTo(System.currentTimeMillis(), PayloadFixture.ASR)
        )

        onMain {
            host = AppWidgetHost(context, HOST_ID)
            host.startListening()
        }
    }

    @After
    fun removeWidgets() {
        onMain {
            bound.forEach { host.deleteAppWidgetId(it) }
            host.stopListening()
        }
        shell("appwidget revokebind --package ${context.packageName} --user current")
        shell("appwidget revokebind --package ${context.packageName} --user 0")
    }

    @Test
    fun theSystemAcceptsAllFiveWidgets() {
        val providers = installedProviders()
        assertEquals(
            listOf(
                "NextPrayerTileProvider",
                "PrayerTimesColumnWidgetProvider",
                "PrayerTimesCompactWidgetProvider",
                "PrayerTimesVerticalWidgetProvider",
                "PrayerTimesWidgetProvider"
            ),
            providers.map { it.provider.className.substringAfterLast('.') }.sorted()
        )

        for (info in providers) {
            val name = info.provider.shortClassName
            assertEquals(
                "$name configure",
                ComponentName(context, WidgetConfigActivity::class.java),
                info.configure
            )
            assertNotEquals("$name initialLayout", 0, info.initialLayout)
            assertNotEquals("$name previewLayout", 0, info.previewLayout)
            assertTrue(
                "$name reconfigurable",
                info.widgetFeatures and AppWidgetProviderInfo.WIDGET_FEATURE_RECONFIGURABLE != 0
            )
            // Every one is captioned with the app's name on the home screen,
            // which comes from this label.
            assertEquals("$name label", "Prayer Times", info.loadLabel(context.packageManager))
        }
    }

    @Test
    fun bindingEachWidgetDrawsTheDayIntoIt() {
        val problems = mutableListOf<String>()

        for (case in CASES) {
            val widget = bind(case.provider, case.widthDp, case.heightDp)

            // Waiting for text the layouts do not carry as sample text proves
            // the provider ran: until it does, the host shows the layout as
            // it stands, placeholders and all.
            waitUntil("${case.name} to draw") { widget.text(case.proofId) == case.proof }

            // The proof says the provider drew it once, not that the host is
            // done: it can apply a later update - the provider draws again
            // when the launcher's options arrive - inflating the layout
            // afresh. One run read the wide widget in between, with the
            // layout's own sample times and sample highlight on Duhr. So
            // wait, without failing, for what is drawn to hold still; the
            // checks below then say what is wrong if it never does.
            val cells = case.cells
            settle {
                widget.text(case.proofId) == case.proof &&
                    (cells == null || widget.lit(cells) == listOf(PayloadFixture.ASR))
            }
            onMain {
                if (cells != null) {
                    val lit = widget.lit(cells)
                    if (lit != listOf(PayloadFixture.ASR)) {
                        problems += "${case.name} highlights $lit, not Asr"
                    }
                }
                // Twice: the first layout is where the host can swap in the
                // views for this size, the second lays those out.
                widget.layOut(case.widthDp, case.heightDp)
                widget.layOut(case.widthDp, case.heightDp)
                TextFit.problems(widget.content()).forEach {
                    problems += "${case.name} at ${case.widthDp}x${case.heightDp}dp: $it"
                }
            }
        }

        assertTrue(problems.joinToString("\n"), problems.isEmpty())
    }

    @Test
    fun resizingTheTileRescalesItsText() {
        val tile = bind(NextPrayerTileProvider::class.java, 70, 70)
        waitUntil("the tile to draw") { tile.text(R.id.tile_prayer) == "Asr in" }
        assertEquals(sp(13f), tile.textSize(R.id.tile_countdown), 0.5f)
        assertFalse(onMain { tile.isShown(R.id.tile_location) })

        // What a launcher does when the user drags the handles. It reaches the
        // provider as onAppWidgetOptionsChanged, not onUpdate.
        manager.updateAppWidgetOptions(tile.id, sizeOptions(170, 190))

        waitUntil("the tile to rescale") { abs(tile.textSize(R.id.tile_countdown) - sp(22f)) < 0.5f }
        assertTrue(onMain { tile.isShown(R.id.tile_location) })
        assertEquals("London", tile.text(R.id.tile_location))
    }

    @Test
    fun resizingTheTimetableToOneUiCellsGrowsItsText() {
        // MEL-370: Samsung's 4 x 2 is 374 x 221dp. The timetable grows into
        // it, by the width for its row, when the launcher says how big it is.
        val wide = bind(PrayerTimesWidgetProvider::class.java, 295, 139)
        waitUntil("the timetable to draw") { wide.text(R.id.prayer_time_3) == "14:01" }
        val before = wide.textSize(R.id.prayer_time_3)

        manager.updateAppWidgetOptions(wide.id, sizeOptions(374, 221))

        val grown = before * 374f / 295f
        waitUntil("the timetable to grow") { abs(wide.textSize(R.id.prayer_time_3) - grown) < 0.5f }
        onMain {
            wide.layOut(374, 221)
            val problems = TextFit.problems(wide.content())
            assertTrue(problems.joinToString("\n"), problems.isEmpty())
        }
    }

    @Test
    fun turningTheHomeScreenFitsTheWidgetToItsOtherBox() {
        // The Pixel launcher on a Pixel 9 Pro XL reports the 4 x 2 as 396 x
        // 250dp upright and 706 x 140dp turned. Drawn only for the upright box,
        // it grew past the turned one's height and lost its row of times.
        // Drawn for each, the host picks as it is laid out; Android 12 is
        // where a host can pick between sizes.
        assumeTrue(Build.VERSION.SDK_INT >= Build.VERSION_CODES.S)
        val wide = bind(
            PrayerTimesWidgetProvider::class.java,
            orientedOptions(portrait = 396 to 250, landscape = 706 to 140)
        )
        waitUntil("the timetable to draw") { wide.text(R.id.prayer_time_3) == "14:01" }

        for ((width, height) in listOf(706 to 140, 396 to 250, 706 to 140)) {
            onMain {
                // Twice: the first layout is where the host swaps in the
                // views for this size, the second lays those out.
                wide.layOut(width, height)
                wide.layOut(width, height)
                val problems = TextFit.problems(wide.content())
                assertTrue(
                    "at ${width}x$height:\n" + problems.joinToString("\n"),
                    problems.isEmpty()
                )
            }
        }
        onMain { wide.layOut(396, 250); wide.layOut(396, 250) }
        val upright = wide.textSize(R.id.prayer_time_3)
        onMain { wide.layOut(706, 140); wide.layOut(706, 140) }
        assertTrue(
            "upright should grow past turned: $upright vs ${wide.textSize(R.id.prayer_time_3)}",
            upright > wide.textSize(R.id.prayer_time_3) * 1.2f
        )
    }

    @Test
    fun savingTheAppearanceScreenRedrawsTheWidget() {
        val wide = bind(PrayerTimesWidgetProvider::class.java, 390, 139)
        waitUntil("the widget to draw") { wide.text(R.id.prayer_time_3) == "14:01" }
        assertTrue(onMain { wide.isShown(R.id.widget_location) })

        // The real screen, with its real listeners - clicked through its own
        // views rather than through Espresso. Espresso waits for the window
        // to take focus first, and on an emulator with software rendering it
        // can sit unfocused indefinitely; whether a tap reaches a checkbox is
        // Android's business, and what happens after it is ours.
        val intent = Intent(context, WidgetConfigActivity::class.java)
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, wide.id)
        ActivityScenario.launch<WidgetConfigActivity>(intent).use { scenario ->
            scenario.onActivity { screen ->
                screen.findViewById<CheckBox>(R.id.show_location).performClick()
                screen.findViewById<Button>(R.id.config_save).performClick()
            }
        }

        assertFalse(WidgetConfig.load(context, wide.id).showLocation)
        waitUntil("the city to go") { !wide.isShown(R.id.widget_location) }
        assertTrue(onMain { wide.isShown(R.id.widget_date) })
    }

    @Test
    fun choosingTheSkyDrawsTheSkyBehindTheWidget() {
        val wide = bind(PrayerTimesWidgetProvider::class.java, 390, 139)
        waitUntil("the widget to draw") { wide.text(R.id.prayer_time_3) == "14:01" }
        assertFalse(onMain { wide.isShown(R.id.sky_background) })

        val intent = Intent(context, WidgetConfigActivity::class.java)
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, wide.id)
        ActivityScenario.launch<WidgetConfigActivity>(intent).use { scenario ->
            scenario.onActivity { screen ->
                screen.findViewById<RadioButton>(R.id.palette_sky).performClick()
                screen.findViewById<Button>(R.id.config_save).performClick()
            }
        }

        assertEquals(WidgetPalette.SKY, WidgetConfig.load(context, wide.id).palette)
        // Drawn through the real host, so this is the picture crossing from
        // the app's process to the launcher's in one piece - a bitmap too big
        // for that never arrives, and the widget would stay as it was.
        waitUntil("the sky to be drawn") { onMain { wide.isShown(R.id.sky_background) } }
    }

    // --- Hosting -------------------------------------------------------------

    private fun installedProviders(): List<AppWidgetProviderInfo> =
        manager.getInstalledProvidersForPackage(context.packageName, null)

    private inner class Hosted(val id: Int, val view: AppWidgetHostView) {
        /** The widget's own layout, inside the host's frame. */
        fun content(): View = view.getChildAt(0)

        fun text(viewId: Int): String? =
            onMain { view.findViewById<TextView>(viewId)?.text?.toString() }

        fun textSize(viewId: Int): Float =
            onMain { view.findViewById<TextView>(viewId)?.textSize ?: 0f }

        fun isShown(viewId: Int): Boolean =
            view.findViewById<View>(viewId)?.visibility == View.VISIBLE

        /** Which of `cells` carry a background: the highlight. On the main thread. */
        fun lit(cells: IntArray): List<Int> =
            cells.indices.filter { view.findViewById<View>(cells[it])?.background != null }

        /** Measures and lays out at a size, as a launcher's grid would. */
        fun layOut(widthDp: Int, heightDp: Int) {
            val width = View.MeasureSpec.makeMeasureSpec(px(widthDp), View.MeasureSpec.EXACTLY)
            val height = View.MeasureSpec.makeMeasureSpec(px(heightDp), View.MeasureSpec.EXACTLY)
            view.measure(width, height)
            view.layout(0, 0, view.measuredWidth, view.measuredHeight)
        }
    }

    private fun bind(provider: Class<*>, widthDp: Int, heightDp: Int): Hosted =
        bind(provider, sizeOptions(widthDp, heightDp))

    private fun bind(provider: Class<*>, options: Bundle): Hosted {
        val id = host.allocateAppWidgetId()
        bound += id
        assertTrue(
            "could not bind ${provider.simpleName}. The grant said:\n$grantOutput",
            manager.bindAppWidgetIdIfAllowed(
                id, ComponentName(context, provider), options
            )
        )
        val view = onMain {
            host.createView(context, id, manager.getAppWidgetInfo(id)).apply {
                // Launchers lay widgets out edge to edge in their cells; the
                // host view's default padding would only shrink the space the
                // tests are checking.
                setPadding(0, 0, 0, 0)
            }
        }
        return Hosted(id, view)
    }

    private fun sizeOptions(widthDp: Int, heightDp: Int) = Bundle().apply {
        putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, widthDp)
        putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, widthDp)
        putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, heightDp)
        putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, heightDp)
    }

    /** A launcher's options for a widget it has worked out both orientations of. */
    private fun orientedOptions(portrait: Pair<Int, Int>, landscape: Pair<Int, Int>) =
        Bundle().apply {
            putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, portrait.first)
            putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, portrait.second)
            putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, landscape.first)
            putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, landscape.second)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                putParcelableArrayList(
                    AppWidgetManager.OPTION_APPWIDGET_SIZES,
                    arrayListOf(
                        SizeF(portrait.first.toFloat(), portrait.second.toFloat()),
                        SizeF(landscape.first.toFloat(), landscape.second.toFloat())
                    )
                )
            }
        }

    // --- Plumbing ------------------------------------------------------------

    /**
     * Runs `block` on the main thread, where the host delivers its views and
     * the only place they may be touched. Already there, it just runs it:
     * runOnMainSync from the main thread would wait on itself forever.
     */
    private fun <T> onMain(block: () -> T): T {
        if (Looper.myLooper() == Looper.getMainLooper()) return block()
        var result: Result<T>? = null
        instrumentation.runOnMainSync { result = runCatching(block) }
        return result!!.getOrThrow()
    }

    private fun waitUntil(what: String, timeoutMs: Long = 15_000, check: () -> Boolean) {
        val deadline = SystemClock.uptimeMillis() + timeoutMs
        while (SystemClock.uptimeMillis() < deadline) {
            if (onMain(check)) return
            Thread.sleep(100)
        }
        fail("Timed out after ${timeoutMs}ms waiting for $what")
    }

    /**
     * Waits for `check` to hold on three polls in a row, a third of a second,
     * and gives up quietly after `timeoutMs`: for state the host may still be
     * applying, which the assertions after it judge either way.
     */
    private fun settle(timeoutMs: Long = 10_000, check: () -> Boolean) {
        val deadline = SystemClock.uptimeMillis() + timeoutMs
        var held = 0
        while (held < 3 && SystemClock.uptimeMillis() < deadline) {
            held = if (onMain(check)) held + 1 else 0
            Thread.sleep(100)
        }
    }

    /** Runs a shell command as the shell user, and returns what it printed. */
    private fun shell(command: String): String {
        val output: ParcelFileDescriptor = instrumentation.uiAutomation.executeShellCommand(command)
        // Reading to the end is also what waits for the command to finish.
        return ParcelFileDescriptor.AutoCloseInputStream(output).use {
            it.readBytes().toString(Charsets.UTF_8).trim()
        }
    }

    private fun px(dp: Int): Int = TypedValue.applyDimension(
        TypedValue.COMPLEX_UNIT_DIP, dp.toFloat(), context.resources.displayMetrics
    ).toInt()

    private fun sp(value: Float): Float = TypedValue.applyDimension(
        TypedValue.COMPLEX_UNIT_SP, value, context.resources.displayMetrics
    )

    /**
     * One widget to bind, at one size, with a piece of text it can only be
     * showing if its provider drew it, and the cells to find the highlight in.
     */
    private class Case(
        val name: String,
        val provider: Class<*>,
        val widthDp: Int,
        val heightDp: Int,
        val proofId: Int,
        val proof: String,
        val cells: IntArray? = null
    )

    private companion object {
        /** Any id will do so long as nothing else on the device uses it. */
        const val HOST_ID = 0x7E57

        val CASES = listOf(
            Case(
                "tile", NextPrayerTileProvider::class.java, 77, 87,
                R.id.tile_prayer, "Asr in"
            ),
            Case(
                "one row", PrayerTimesCompactWidgetProvider::class.java, 292, 79,
                R.id.compact_time_3, "14:01",
                intArrayOf(
                    R.id.compact_col_0, R.id.compact_col_1, R.id.compact_col_2,
                    R.id.compact_col_3, R.id.compact_col_4, R.id.compact_col_5
                )
            ),
            Case(
                "one column", PrayerTimesColumnWidgetProvider::class.java, 62, 225,
                R.id.column_time_3, "14:01",
                intArrayOf(
                    R.id.column_row_0, R.id.column_row_1, R.id.column_row_2,
                    R.id.column_row_3, R.id.column_row_4, R.id.column_row_5
                )
            ),
            Case(
                "wide", PrayerTimesWidgetProvider::class.java, 295, 139,
                R.id.prayer_time_3, "14:01",
                intArrayOf(
                    R.id.prayer_col_0, R.id.prayer_col_1, R.id.prayer_col_2,
                    R.id.prayer_col_3, R.id.prayer_col_4, R.id.prayer_col_5
                )
            ),
            // Samsung One UI's taller cells (MEL-370), where both grow.
            Case(
                "wide in One UI's 4 x 2", PrayerTimesWidgetProvider::class.java, 374, 221,
                R.id.prayer_time_3, "14:01",
                intArrayOf(
                    R.id.prayer_col_0, R.id.prayer_col_1, R.id.prayer_col_2,
                    R.id.prayer_col_3, R.id.prayer_col_4, R.id.prayer_col_5
                )
            ),
            Case(
                "one row in One UI's 4 x 1", PrayerTimesCompactWidgetProvider::class.java, 374, 105,
                R.id.compact_time_3, "14:01",
                intArrayOf(
                    R.id.compact_col_0, R.id.compact_col_1, R.id.compact_col_2,
                    R.id.compact_col_3, R.id.compact_col_4, R.id.compact_col_5
                )
            ),
            // The Pixel launcher's 4 x 2 and 4 x 1 on a Pixel 9 Pro XL, upright
            // and turned (WidgetBoxes): grown in the one, not in the other.
            Case(
                "wide upright on a Pixel 9 Pro XL", PrayerTimesWidgetProvider::class.java,
                396, 250, R.id.prayer_time_3, "14:01"
            ),
            Case(
                "wide turned on a Pixel 9 Pro XL", PrayerTimesWidgetProvider::class.java,
                706, 140, R.id.prayer_time_3, "14:01"
            ),
            Case(
                "one row turned on a Pixel 9 Pro XL",
                PrayerTimesCompactWidgetProvider::class.java,
                706, 65, R.id.compact_time_3, "14:01"
            ),
            Case(
                "tall", PrayerTimesVerticalWidgetProvider::class.java, 138, 225,
                R.id.prayer_time_3, "14:01",
                intArrayOf(
                    R.id.prayer_col_0, R.id.prayer_col_1, R.id.prayer_col_2,
                    R.id.prayer_col_3, R.id.prayer_col_4, R.id.prayer_col_5
                )
            )
        )
    }
}
