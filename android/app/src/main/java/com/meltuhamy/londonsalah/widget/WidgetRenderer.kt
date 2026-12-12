package com.meltuhamy.londonsalah.widget

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Canvas
import android.graphics.Color
import android.text.Layout
import android.os.Build
import android.os.SystemClock
import android.util.SizeF
import android.util.TypedValue
import android.view.View
import android.widget.FrameLayout
import android.widget.RemoteViews
import android.widget.TextView
import com.meltuhamy.londonsalah.MainActivity
import com.meltuhamy.londonsalah.R
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * The five arrangements, and the layout each draws into.
 *
 * WIDE and TALL give the countdown a heading of its own; COMPACT (one row) and
 * COLUMN (one column) have no room for one and put it inside the next prayer's
 * cell instead. TILE is the square next-prayer widget.
 */
enum class WidgetKind(val layoutId: Int) {
    TILE(R.layout.widget_next_prayer_tile),
    COMPACT(R.layout.widget_prayer_times_compact),
    COLUMN(R.layout.widget_prayer_times_column),
    WIDE(R.layout.widget_prayer_times),
    TALL(R.layout.widget_prayer_times_vertical);

    companion object {
        fun forProvider(className: String): WidgetKind = when {
            className.endsWith("NextPrayerTileProvider") -> TILE
            className.endsWith("PrayerTimesCompactWidgetProvider") -> COMPACT
            className.endsWith("PrayerTimesColumnWidgetProvider") -> COLUMN
            className.endsWith("PrayerTimesVerticalWidgetProvider") -> TALL
            else -> WIDE
        }
    }
}

/**
 * Builds the RemoteViews for a widget.
 *
 * Lives apart from the providers so the configuration screen can render a
 * preview through RemoteViews.apply() using this exact code. A preview built
 * from a second, parallel implementation would be a preview of something else
 * - which is the failure mode worth designing out.
 */
object WidgetRenderer {

    private val NAME_IDS = intArrayOf(
        R.id.prayer_name_0, R.id.prayer_name_1, R.id.prayer_name_2,
        R.id.prayer_name_3, R.id.prayer_name_4, R.id.prayer_name_5
    )
    private val TIME_IDS = intArrayOf(
        R.id.prayer_time_0, R.id.prayer_time_1, R.id.prayer_time_2,
        R.id.prayer_time_3, R.id.prayer_time_4, R.id.prayer_time_5
    )
    private val COLUMN_IDS = intArrayOf(
        R.id.prayer_col_0, R.id.prayer_col_1, R.id.prayer_col_2,
        R.id.prayer_col_3, R.id.prayer_col_4, R.id.prayer_col_5
    )

    /**
     * The views the two inline-countdown layouts are drawn through. They differ
     * only in which way the six cells run, so they share a renderer and this
     * says which ids that renderer should reach for.
     */
    private class InlineIds(
        val root: Int,
        val cells: IntArray,
        val names: IntArray,
        val times: IntArray,
        val countdowns: IntArray
    )

    private val COMPACT_IDS = InlineIds(
        root = R.id.compact_root,
        cells = intArrayOf(
            R.id.compact_col_0, R.id.compact_col_1, R.id.compact_col_2,
            R.id.compact_col_3, R.id.compact_col_4, R.id.compact_col_5
        ),
        names = intArrayOf(
            R.id.compact_name_0, R.id.compact_name_1, R.id.compact_name_2,
            R.id.compact_name_3, R.id.compact_name_4, R.id.compact_name_5
        ),
        times = intArrayOf(
            R.id.compact_time_0, R.id.compact_time_1, R.id.compact_time_2,
            R.id.compact_time_3, R.id.compact_time_4, R.id.compact_time_5
        ),
        countdowns = intArrayOf(
            R.id.compact_countdown_0, R.id.compact_countdown_1, R.id.compact_countdown_2,
            R.id.compact_countdown_3, R.id.compact_countdown_4, R.id.compact_countdown_5
        )
    )

    private val COLUMN_IDS_INLINE = InlineIds(
        root = R.id.column_root,
        cells = intArrayOf(
            R.id.column_row_0, R.id.column_row_1, R.id.column_row_2,
            R.id.column_row_3, R.id.column_row_4, R.id.column_row_5
        ),
        names = intArrayOf(
            R.id.column_name_0, R.id.column_name_1, R.id.column_name_2,
            R.id.column_name_3, R.id.column_name_4, R.id.column_name_5
        ),
        times = intArrayOf(
            R.id.column_time_0, R.id.column_time_1, R.id.column_time_2,
            R.id.column_time_3, R.id.column_time_4, R.id.column_time_5
        ),
        countdowns = intArrayOf(
            R.id.column_countdown_0, R.id.column_countdown_1, R.id.column_countdown_2,
            R.id.column_countdown_3, R.id.column_countdown_4, R.id.column_countdown_5
        )
    )

    /**
     * `sizeDp` is the widget's smaller side, or null when it is not known.
     *
     * `nowMillis` decides which prayer is next and what the countdown reads.
     * The app passes nothing and then uses the payload's previewAt when the
     * day preview is on, and the real clock otherwise. Tests pass an instant,
     * which is what makes a rendered widget the same on every run.
     *
     * `boxDp` is the widget's width and height, for the Sky palette's picture
     * to be drawn in the right proportions. Null draws it in the kind's usual
     * shape, cropped to fit.
     *
     * `pictures` is how many of these go to the launcher together
     * ([renderPlaced]), which share the Sky pictures' budget.
     */
    fun render(
        context: Context,
        kind: WidgetKind,
        config: WidgetConfig,
        sizeDp: Int? = null,
        nowMillis: Long = previewNowMillis(context) ?: System.currentTimeMillis(),
        boxDp: Pair<Int, Int>? = null,
        pictures: Int = 1
    ): RemoteViews {
        val views = RemoteViews(context.packageName, kind.layoutId)
        val payload = WidgetPayload.parse(WidgetStore.read(context))
        val next = payload?.nextAfter(nowMillis)
        val day = if (payload != null && next != null) payload.dayOf(next) else null
        // The date in the calendars this widget's Calendar choice and the
        // app's Show dates say, as this kind lays them out (MEL-394).
        val dates = if (payload != null && day != null) {
            dateText(
                kind, day, nowMillis, config.calendar.order(payload.appDates),
                config.showDay, config.showYear, payload.noticeAt(nowMillis)
            )
        } else null
        val extraDateLine = config.showDate && dates?.extraLine(kind) == true
        // Sea follows the app's theme (the payload's skyStyle); it is drawn
        // from the ported model rather than sky.ts's painted gradient.
        val sea =
            if (config.palette == WidgetPalette.SKY && next != null) payload?.seaAt(nowMillis)
            else null
        val sky =
            if (sea == null && config.palette == WidgetPalette.SKY && next != null)
                payload?.skyAt(nowMillis)
            else null

        // The font scale, as far as this kind has room for (WidgetTextScale),
        // and then as far as the launcher's box is bigger than the one the
        // layout was drawn for (WidgetGrowth) - a Samsung 4 x 2 is half as tall
        // again as the design's.
        // In a box smaller than the design's, the font scale only goes as far
        // as the design box's cap shrunk to fit it (WidgetGrowth.room).
        val growth = WidgetGrowth.of(kind, boxDp)
        val textScale = WidgetTextScale.scale(context, kind)
            .let { if (growth.room < 1f) min(it, WidgetTextScale.cap(kind) * growth.room) else it }
            .let { if (extraDateLine) min(it, WidgetTextScale.TALL_TWO_DATES_CAP) else it }
        WidgetTextScale.apply(context, views, kind) { id ->
            textScale * (if (id in HEADING_IDS) growth.heading else growth.body)
        }
        spaceOut(context, views, kind, growth.body * growth.room)

        // On Sea a tall box keeps its rows together at the foot and gives the
        // rest to the sky and the sea (tallPackDp); the horizon follows.
        val rowScale =
            if (sea != null && kind == WidgetKind.TALL) textScale * growth.body else null
        if (kind == WidgetKind.TALL) {
            // Set either way: a launcher reapplies a new RemoteViews onto the
            // views it already has, so a padding left from Sea would stay
            // after the widget leaves it.
            val pad = rowScale?.let { tallPackDp(boxDp ?: usualBoxDp(kind), extraDateLine, it) } ?: 0.0
            val density = context.resources.displayMetrics.density
            views.setViewPadding(R.id.prayer_list, 0, (pad * density).roundToInt(), 0, 0)
        }

        // For Sea this is the painted sky's tone, sampled by the painter: the
        // text and the highlight are judged against what is actually drawn.
        val skyTone = paintSky(
            context, views, kind, config, sky, sea, boxDp, pictures, extraDateLine, rowScale
        )

        val drawn = when (kind) {
            WidgetKind.TILE ->
                renderTile(
                    context, views, config, skyTone, payload, next, sizeDp, nowMillis, textScale
                )
            WidgetKind.COMPACT ->
                renderInline(context, views, config, skyTone, day, next, COMPACT_IDS, nowMillis)
            WidgetKind.COLUMN ->
                renderInline(context, views, config, skyTone, day, next, COLUMN_IDS_INLINE, nowMillis)
            else -> renderTimetable(
                context, views, config, skyTone, payload, day, next, dates, nowMillis
            )
        }
        // A weekday and years can make the date wider than its heading has
        // room for; the date then gives way, never the countdown or the place.
        if (dates != null && config.showDate &&
            (config.showDay || config.showYear || dates.noticeSlot != null) &&
            (kind == WidgetKind.WIDE || kind == WidgetKind.TALL)
        ) {
            fitDates(context, drawn, kind, boxDp ?: usualBoxDp(kind), textScale * growth.heading)
        }
        return drawn
    }

    /**
     * Shrinks the date lines until every piece of the timetable's heading is
     * seen in full in `boxDp`, measured by laying the widget out here as the
     * launcher will (the check TextFit makes in the tests), down to
     * [MIN_DATE_SHRINK] of their size. Only for a widget showing the weekday
     * or year (MEL-394): "Wed 30 Dhu al-Qaʿdah 1447" is wider than the wide
     * widget can give beside its countdown, and "Wed 30 Sept 2026" than the
     * tall one can beside "London".
     */
    private fun fitDates(
        context: Context,
        views: RemoteViews,
        kind: WidgetKind,
        boxDp: Pair<Int, Int>,
        scale: Float
    ) {
        val sizes = DATE_IDS.mapNotNull { id ->
            WidgetTextScale.baseSize(context, kind, id)?.let { id to it * scale }
        }
        var shrink = 1f
        while (!headingFits(context, views, boxDp) && shrink > MIN_DATE_SHRINK) {
            shrink = (shrink - DATE_SHRINK_STEP).coerceAtLeast(MIN_DATE_SHRINK)
            for ((id, size) in sizes) {
                views.setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_DIP, size * shrink)
            }
        }
    }

    private fun headingFits(context: Context, views: RemoteViews, boxDp: Pair<Int, Int>): Boolean {
        val density = context.resources.displayMetrics.density
        val width = (boxDp.first * density).roundToInt()
        val height = (boxDp.second * density).roundToInt()
        val root = views.apply(context, FrameLayout(context))
        root.measure(
            View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(height, View.MeasureSpec.EXACTLY)
        )
        root.layout(0, 0, width, height)
        return HEADING_IDS.all { id ->
            val text = root.findViewById<TextView>(id)
            if (text == null || text.visibility != View.VISIBLE || text.text.isNullOrEmpty()) {
                true
            } else {
                val room = text.width - text.totalPaddingLeft - text.totalPaddingRight
                Layout.getDesiredWidth(text.text, text.paint) <= room + 0.5f
            }
        }
    }

    private val DATE_IDS = listOf(R.id.widget_date, R.id.widget_date_other, R.id.widget_date_above)
    private const val DATE_SHRINK_STEP = 0.05f
    private const val MIN_DATE_SHRINK = 0.6f

    /**
     * A placed widget, drawn for each box its launcher may show it in
     * (WidgetBoxes), for the launcher to pick from as it turns or unfolds.
     * The tile's text is sized from each box's smaller side.
     */
    fun renderPlaced(
        context: Context,
        kind: WidgetKind,
        config: WidgetConfig,
        boxes: WidgetBoxes,
        nowMillis: Long = previewNowMillis(context) ?: System.currentTimeMillis()
    ): RemoteViews {
        val pictures = boxes.all.size.coerceAtLeast(1)
        fun at(box: Pair<Int, Int>?) = render(
            context, kind, config, box?.let { min(it.first, it.second) }, nowMillis, box, pictures
        )
        return when (boxes) {
            is WidgetBoxes.Sized ->
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    RemoteViews(
                        boxes.boxes.associate { box ->
                            SizeF(box.first.toFloat(), box.second.toFloat()) to at(box)
                        }
                    )
                } else {
                    at(boxes.boxes.first())
                }
            is WidgetBoxes.Oriented -> RemoteViews(at(boxes.landscape), at(boxes.portrait))
            is WidgetBoxes.Single -> at(boxes.box)
        }
    }

    /** The timetable's heading, which may grow further than its row. */
    private val HEADING_IDS = setOf(
        R.id.widget_next_label, R.id.widget_countdown, R.id.widget_location, R.id.widget_date,
        R.id.widget_date_other, R.id.widget_date_above
    )

    /**
     * A timetable's date lines: the one beside the place, and the lines
     * above and below it, each null when not shown.
     */
    internal data class DateText(
        val above: String?,
        val main: String?,
        val below: String?,
        val noticeSlot: NoticeSlot? = null,
        val noticeKind: String? = null
    ) {
        /** Whether the tall widget needs a line more than it had for one date. */
        fun extraLine(kind: WidgetKind) = kind == WidgetKind.TALL && (above != null || below != null)
    }

    /**
     * The date lines for a kind. The wide widget puts the other calendar's
     * date under the first. The tall one is too narrow for a Hijri date
     * beside the place - "London" and "30 Dhu al-Qaʿdah" do not fit 138dp -
     * so its Hijri date has a line of its own: above the place when it comes
     * first, below when second, and the Gregorian date stays beside the place.
     */
    internal fun dateText(
        kind: WidgetKind,
        day: WidgetDay,
        nowMillis: Long,
        order: DateOrder,
        showDay: Boolean = false,
        showYear: Boolean = false,
        notice: WidgetNotice? = null
    ): DateText {
        var lines = day.dateLinesAt(nowMillis, order, showDay, showYear)
        var slot: NoticeSlot? = null
        if (notice != null) {
            val replaced = lines.withNotice(notice.shown())
            lines = replaced.first
            slot = replaced.second
        }
        val tallSlot = when {
            kind != WidgetKind.TALL || slot == null -> slot
            slot == NoticeSlot.MAIN &&
                (lines.order == DateOrder.HIJRI_FIRST || lines.order == DateOrder.HIJRI) ->
                NoticeSlot.ABOVE
            else -> slot
        }
        val laid = if (kind != WidgetKind.TALL) {
            DateText(null, lines.main, lines.other)
        } else when (lines.order) {
            DateOrder.GREGORIAN, DateOrder.GREGORIAN_FIRST ->
                DateText(null, lines.main, lines.other)
            DateOrder.HIJRI_FIRST -> DateText(lines.main, lines.other, null)
            DateOrder.HIJRI -> DateText(lines.main, null, null)
        }
        return laid.copy(noticeSlot = tallSlot, noticeKind = notice?.kind)
    }

    /**
     * The padding the layouts were drawn with, grown with their text so that
     * a bigger box is filled in proportion rather than only its text growing.
     * The values are the layouts' own, in dp; keep them in step.
     */
    private fun spaceOut(context: Context, views: RemoteViews, kind: WidgetKind, growth: Float) {
        val density = context.resources.displayMetrics.density
        fun px(dp: Float) = (dp * growth * density).roundToInt()
        when (kind) {
            WidgetKind.WIDE -> {
                val pad = px(12f)
                views.setViewPadding(R.id.widget_root, pad, pad, pad, pad)
                views.setViewPadding(R.id.widget_row, 0, px(10f), 0, 0)
                for (cell in COLUMN_IDS) views.setViewPadding(cell, 0, px(6f), 0, px(6f))
            }
            WidgetKind.COMPACT -> {
                views.setViewPadding(R.id.compact_root, px(6f), px(4f), px(6f), px(4f))
                for (cell in COMPACT_IDS.cells) views.setViewPadding(cell, 0, px(4f), 0, px(4f))
            }
            else -> Unit
        }
    }

    /** A kind's usual shape on a phone, for when the launcher has not said. */
    private fun usualBoxDp(kind: WidgetKind): Pair<Int, Int> = when (kind) {
        WidgetKind.TILE -> 160 to 160
        WidgetKind.COMPACT -> 320 to 80
        WidgetKind.COLUMN -> 80 to 300
        WidgetKind.WIDE -> 320 to 150
        WidgetKind.TALL -> 150 to 300
    }

    /**
     * The Sky palette's picture behind the content, or nothing for every
     * other palette - and for a Sky widget with no times, which shows the
     * dark palette's plain background while it asks to be opened.
     */
    private fun paintSky(
        context: Context,
        views: RemoteViews,
        kind: WidgetKind,
        config: WidgetConfig,
        sky: SkyState?,
        sea: SeaScene?,
        boxDp: Pair<Int, Int>?,
        pictures: Int,
        extraDateLine: Boolean,
        rowScale: Float?
    ): SkyState? {
        if (sea == null && sky == null) {
            views.setViewVisibility(R.id.sky_background, View.GONE)
            return null
        }
        val (widthDp, heightDp) = boxDp ?: usualBoxDp(kind)
        val narrow = kind == WidgetKind.COMPACT || kind == WidgetKind.COLUMN
        val density = context.resources.displayMetrics.density
        // The sun size prototype (MEL-405) is Sea's alone: its disc has its
        // own radius (SkyMoment.sunRadius), and Sky's bloom keeps its size.
        val sunDp = sunDiameterDp(widthDp, heightDp, narrow)
        val maxPixels = SkyPainter.MAX_PIXELS / pictures.coerceAtLeast(1)
        val (bitmap, tone) = if (sea != null) {
            // Sea is drawn by the card's own shader, and by the CPU painter
            // where that cannot run - a device with no GLES 3, and the JVM
            // tests. Then its words are judged on what was drawn, and the
            // sky gives way behind them (SeaText).
            val horizon = seaHorizon(kind, widthDp to heightDp, extraDateLine, rowScale)
            // The disc kept under this box's ceiling, as the card keeps it
            // under its own (MEL-405, RealSky.inBox).
            val boxed = sea.copy(
                moment = RealSky.inBox(
                    sea.moment, widthDp.toDouble(), (1 - horizon) * heightDp
                )
            )
            val gl = SeaGl.paint(
                context, boxed, widthDp, heightDp, density,
                horizonY = horizon, maxPixels = maxPixels
            )?.also {
                SeaPainter.drawStars(
                    Canvas(it), it.width, it.height, (1 - horizon) * it.height,
                    boxed.moment.stars, it.width.toFloat() / widthDp
                )
            }
            val drawn = gl ?: SeaPainter.paint(
                boxed, widthDp, heightDp, density,
                horizonY = horizon, sunDp = sunDp, maxPixels = maxPixels
            ).bitmap
            val (settled, judgement) = SeaText.settle(drawn, horizon)
            // Sea's own lens flare, still, about wherever the disc was drawn,
            // over the give-way so the sun is not left grey under it; and the
            // disc's core again where the shader drew it (the painter draws
            // its own bloom).
            val (sunX, sunY) = SeaPainter.sunOnPicture(boxed, settled.width, settled.height, horizon)
            val skyPx = (1 - horizon) * settled.height
            SeaFlare.draw(
                settled, sunX, sunY, widthDp,
                on = RealSky.discShowing(boxed.moment.sun.discEl, boxed.moment.sunRadius),
                radius = if (gl == null) 0f else (boxed.moment.sunRadius /
                    RealSky.degreesPerPixel(settled.width.toDouble(), skyPx)).toFloat(),
                horizon = skyPx.toFloat(),
                elevation = boxed.moment.sun.el
            )
            settled to SeaPainter.toneOfBitmap(settled).copy(
                lightText = judgement.tone == SeaText.Tone.WHITE,
                stripFade = judgement.dim
            )
        } else {
            SkyPainter.paint(
                sky!!,
                widthDp,
                heightDp,
                density,
                sunDp = sunDp,
                sunArc = if (kind == WidgetKind.WIDE) SkyPainter.SunArc.WIDE
                else SkyPainter.SunArc.RAW,
                maxPixels = maxPixels
            ) to sky
        }
        views.setImageViewBitmap(R.id.sky_background, bitmap)
        views.setInt(R.id.sky_background, "setImageAlpha", config.alpha())
        views.setViewVisibility(R.id.sky_background, View.VISIBLE)
        return tone
    }

    /**
     * Where the sea line sits, as a share of the height from the bottom
     * (onCard's `horizonY`). A RemoteViews cannot be measured as it is drawn,
     * so each kind's edge is worked out here, and SeaHorizonTest holds it to
     * the laid-out widget at every size it is checked at:
     *
     * - the timetable: the top of the prayers' row, which grows with the box
     *   (WidgetGrowth), so it is the row's height in the design box, grown;
     * - the tall one: the top of the list of times, under a heading of fixed
     *   height, and a line more when it shows the Hijri date (`extraDateLine`);
     *   or, packed at the foot of a tall box (`rowScale`, tallPackDp), a third
     *   of the way up the open space above them, the rest being sky;
     * - one row: between the names and the times, as the card's horizon runs
     *   through the middle of its row;
     * - the column, six rows and no heading: behind the last row;
     * - the tile: under the countdown, behind the place.
     */
    internal fun seaHorizon(
        kind: WidgetKind,
        boxDp: Pair<Int, Int>,
        extraDateLine: Boolean = false,
        rowScale: Float? = null
    ): Double {
        val heightDp = boxDp.second.coerceAtLeast(1).toDouble()
        val share = when (kind) {
            WidgetKind.WIDE -> {
                val growth = WidgetGrowth.of(kind, boxDp)
                WIDE_ROW_DP * growth.body * growth.room / heightDp
            }
            WidgetKind.TALL -> {
                val top = 1 - (TALL_HEADING_DP + if (extraDateLine) TALL_DATE_LINE_DP else 0.0) / heightDp
                if (rowScale == null) top
                else top - tallPackDp(boxDp, extraDateLine, rowScale) * (1 - TALL_SEA_SHARE) / heightDp
            }
            WidgetKind.COMPACT -> 0.53
            WidgetKind.COLUMN -> 0.19
            // The place under it is shown from 120dp (renderTile); without it
            // the centred words sit lower.
            WidgetKind.TILE -> if (min(boxDp.first, boxDp.second) < 120) 0.33 else 0.42
        }
        return share.coerceIn(0.1, 0.9)
    }

    /** The timetable's prayer row, in its design box (WidgetGrowth.designBoxDp). */
    private const val WIDE_ROW_DP = 58.0

    /** The tall widget's heading, above its list of times. */
    private const val TALL_HEADING_DP = 84.0

    /** The tall widget's line for the Hijri date, when it shows one. */
    private const val TALL_DATE_LINE_DP = 16.0

    /**
     * How much of the tall widget's height, on Sea, opens up above its list
     * of times: whatever its six rows of [TALL_ROW_DP] (grown with the text)
     * leave under the heading. Its rows used to share the whole height, and
     * on a Samsung 2 x 4 they spread a row's height apart with a strip of
     * sky above them. Zero in a box they fill.
     */
    internal fun tallPackDp(boxDp: Pair<Int, Int>, extraDateLine: Boolean, rowScale: Float): Double {
        val heading = TALL_HEADING_DP + if (extraDateLine) TALL_DATE_LINE_DP else 0.0
        val rows = 6 * TALL_ROW_DP * rowScale
        return (boxDp.second - heading - TALL_FOOT_DP - rows).coerceAtLeast(0.0)
    }

    /** A row of the tall widget's list, packed: the highlight's height. */
    private const val TALL_ROW_DP = 40.0

    /** The tall widget's padding under its list. */
    private const val TALL_FOOT_DP = 12.0

    /** The share of the open space packing makes that is sea; the rest is sky. */
    private const val TALL_SEA_SHARE = 1.0 / 3

    /**
     * The sun's diameter on a widget: 12% of its shorter side, from 26dp up to
     * the card's 40, so it is not lost on a widget stretched large. The
     * narrow ones, one row and one column, keep their 20.
     */
    internal fun sunDiameterDp(widthDp: Int, heightDp: Int, narrow: Boolean): Float =
        if (narrow) 20f
        else (0.12 * min(widthDp, heightDp)).roundToInt().coerceIn(26, 40).toFloat()

    /**
     * The app fades every strip cell but the next prayer, name and time
     * together (PrayerDayCard.css): to 0.6, or on Sea only as far as its words
     * can spare. RemoteViews cannot set a view's alpha, so the widget composes
     * the fade into each cell's two text colours. The Sky palette's black or
     * white is kept underneath it rather than replaced.
     */
    internal fun stripTextColor(color: Int, isNext: Boolean, fade: Double = STRIP_FADE): Int =
        if (isNext) color
        else (color and 0x00FFFFFF) or ((Color.alpha(color) * fade).roundToInt() shl 24)

    /**
     * The whole timetable, with no room for a countdown of its own.
     *
     * One row one cell high, or one narrow column - either way there is no
     * header to spare, so the countdown goes inside the next prayer's cell,
     * beneath its time and within the highlight. Only in the ticking mode:
     * showing the prayer's clock time there would repeat the number directly
     * above it, and neither shape can spend a line saying something twice.
     */
    private fun renderInline(
        context: Context,
        views: RemoteViews,
        config: WidgetConfig,
        sky: SkyState?,
        day: WidgetDay?,
        next: WidgetUpcoming?,
        ids: InlineIds,
        nowMillis: Long
    ): RemoteViews {
        views.setOnClickPendingIntent(ids.root, openApp(context))
        views.setInt(ids.root, "setBackgroundColor", config.backgroundColor(context, sky))

        val primary = config.primaryTextColor(context, sky)
        val secondary = config.secondaryTextColor(context, sky)
        val onAccent = config.accentTextColor(context, sky)

        for (i in ids.cells.indices) {
            WidgetCountdown.stopTicking(views, ids.countdowns[i])
            views.setViewVisibility(ids.countdowns[i], View.GONE)

            val prayer = day?.prayers?.getOrNull(i)
            if (prayer == null) {
                views.setTextViewText(ids.names[i], "")
                views.setTextViewText(ids.times[i], "")
                views.setInt(ids.cells[i], "setBackgroundResource", 0)
                continue
            }

            views.setTextViewText(ids.names[i], prayer.name)
            views.setTextViewText(ids.times[i], prayer.time)

            // Matched by name because that is what both sides agree on: the
            // upcoming list and today's rows come from the same source.
            val isNext = next != null && prayer.name == next.name
            val highlight = if (isNext) config.accentDrawable(context, sky) else 0
            views.setInt(ids.cells[i], "setBackgroundResource", highlight)

            val onHighlight = highlight != 0
            views.setTextColor(
                ids.names[i],
                stripTextColor(if (onHighlight) onAccent else secondary, isNext, sky?.stripFade ?: STRIP_FADE)
            )
            views.setTextColor(
                ids.times[i],
                stripTextColor(if (onHighlight) onAccent else primary, isNext, sky?.stripFade ?: STRIP_FADE)
            )

            if (isNext && next != null && config.countdown == CountdownMode.SECONDS) {
                views.setTextColor(
                    ids.countdowns[i],
                    if (onHighlight) onAccent else secondary
                )
                views.setViewVisibility(ids.countdowns[i], View.VISIBLE)
                WidgetCountdown.startTicking(views, next, ids.countdowns[i], nowMillis)
            }
        }

        return views
    }

    private fun renderTile(
        context: Context,
        views: RemoteViews,
        config: WidgetConfig,
        sky: SkyState?,
        payload: WidgetPayload?,
        next: WidgetUpcoming?,
        sizeDp: Int?,
        nowMillis: Long,
        textScale: Float
    ): RemoteViews {
        views.setOnClickPendingIntent(R.id.tile_root, openApp(context))
        views.setInt(R.id.tile_root, "setBackgroundColor", config.backgroundColor(context, sky))
        views.setTextColor(R.id.tile_prayer, config.secondaryTextColor(context, sky))
        views.setTextColor(R.id.tile_countdown, config.primaryTextColor(context, sky))
        views.setTextColor(R.id.tile_location, config.secondaryTextColor(context, sky))

        // RemoteViews has no auto-sizing text before API 31, so a one-cell
        // tile would simply clip "3:27:23". Sized here instead, from whichever
        // side is smaller.
        val size = sizeDp ?: Int.MAX_VALUE
        val (countdownSp, prayerSp, padDp) = when {
            size < 80 -> Triple(13f, 9f, 4)
            size < 120 -> Triple(18f, 12f, 8)
            else -> Triple(22f, 14f, 12)
        }
        // In dp, already scaled by as much of the font scale as fits
        // (WidgetTextScale), so the launcher does not scale them again.
        val dip = TypedValue.COMPLEX_UNIT_DIP
        views.setTextViewTextSize(R.id.tile_countdown, dip, countdownSp * textScale)
        views.setTextViewTextSize(R.id.tile_prayer, dip, prayerSp * textScale)
        views.setTextViewTextSize(R.id.tile_location, dip, prayerSp * textScale)

        val padPx = (padDp * context.resources.displayMetrics.density).toInt()
        views.setViewPadding(R.id.tile_root, padPx, padPx, padPx, padPx)
        views.setViewVisibility(
            R.id.tile_location,
            if (size < 120 || !config.showLocation) View.GONE else View.VISIBLE
        )

        if (payload == null || next == null) {
            views.setTextViewText(R.id.tile_prayer, context.getString(R.string.widget_unavailable))
            // Shown whatever the setting says: this line is carrying the only
            // instruction on how to fix an empty widget, not the location.
            views.setViewVisibility(R.id.tile_location, View.VISIBLE)
            views.setTextViewText(R.id.tile_location, context.getString(R.string.widget_open_app))
            views.setChronometer(R.id.tile_countdown, SystemClock.elapsedRealtime(), null, false)
            views.setTextViewText(R.id.tile_countdown, "")
            return views
        }

        views.setTextViewText(R.id.tile_location, payload.locationLabel)
        WidgetCountdown.bind(
            views, context, config, next, R.id.tile_countdown, R.id.tile_prayer, nowMillis
        )
        return views
    }

    private fun renderTimetable(
        context: Context,
        views: RemoteViews,
        config: WidgetConfig,
        sky: SkyState?,
        payload: WidgetPayload?,
        day: WidgetDay?,
        next: WidgetUpcoming?,
        dates: DateText?,
        nowMillis: Long
    ): RemoteViews {
        views.setOnClickPendingIntent(R.id.widget_root, openApp(context))

        val primary = config.primaryTextColor(context, sky)
        val secondary = config.secondaryTextColor(context, sky)
        val onAccent = config.accentTextColor(context, sky)
        views.setInt(R.id.widget_root, "setBackgroundColor", config.backgroundColor(context, sky))
        views.setTextColor(R.id.widget_next_label, secondary)
        views.setTextColor(R.id.widget_countdown, primary)
        views.setTextColor(R.id.widget_location, secondary)
        views.setTextColor(R.id.widget_date, secondary)
        views.setTextColor(R.id.widget_date_other, secondary)
        views.setTextColor(R.id.widget_date_above, secondary)

        if (payload == null || day == null || next == null || dates == null) {
            views.setTextViewText(
                R.id.widget_next_label, context.getString(R.string.widget_unavailable)
            )
            // Shown whatever the setting says: this line is carrying the only
            // instruction on how to fix an empty widget, not the location.
            views.setViewVisibility(R.id.widget_location, View.VISIBLE)
            views.setTextViewText(
                R.id.widget_location, context.getString(R.string.widget_open_app)
            )
            views.setViewVisibility(R.id.widget_date, View.GONE)
            views.setTextViewText(R.id.widget_date, "")
            for (id in intArrayOf(R.id.widget_date_other, R.id.widget_date_above)) {
                views.setViewVisibility(id, View.GONE)
                views.setTextViewText(id, "")
            }
            views.setChronometer(
                R.id.widget_countdown, SystemClock.elapsedRealtime(), null, false
            )
            views.setTextViewText(R.id.widget_countdown, "")
            for (i in COLUMN_IDS.indices) {
                views.setTextViewText(NAME_IDS[i], "")
                views.setTextViewText(TIME_IDS[i], "")
                views.setInt(COLUMN_IDS[i], "setBackgroundResource", 0)
            }
            return views
        }

        views.setViewVisibility(
            R.id.widget_location,
            if (config.showLocation) View.VISIBLE else View.GONE
        )
        fun date(id: Int, text: String?, slot: NoticeSlot) {
            val notice = dates.noticeSlot == slot && text != null
            views.setViewVisibility(
                id, if (config.showDate && text != null) View.VISIBLE else View.GONE
            )
            views.setTextViewText(id, text ?: "")
            if (!notice) {
                views.setInt(id, "setBackgroundResource", 0)
                views.setViewPadding(id, 0, 0, 0, 0)
                views.setOnClickPendingIntent(id, openApp(context))
                return
            }
            val glass = sky != null
            if (dates.noticeKind == "ask") {
                // White on glass reads on a sky that has white text. A notice
                // lasts until the next Maghrib, though, and on a pale daytime
                // sky it needs the highlight's darker block behind it.
                val background = if (glass && primary == android.graphics.Color.WHITE)
                    R.drawable.widget_notice_glass
                else if (glass) R.drawable.widget_accent_sky_dark
                else config.accentDrawable(context, sky).let {
                    if (it == 0) R.drawable.widget_notice_glass else it
                }
                views.setInt(id, "setBackgroundResource", background)
                views.setTextColor(
                    id,
                    if (glass) android.graphics.Color.WHITE
                    else config.accentTextColor(context, sky)
                )
                val density = context.resources.displayMetrics.density
                views.setViewPadding(
                    id,
                    (8 * density).roundToInt(),
                    (2 * density).roundToInt(),
                    (8 * density).roundToInt(),
                    (2 * density).roundToInt()
                )
            } else {
                views.setInt(id, "setBackgroundResource", 0)
                views.setViewPadding(id, 0, 0, 0, 0)
                if (glass) views.setTextColor(id, primary)
            }
            views.setOnClickPendingIntent(id, openHome(context))
        }
        date(R.id.widget_date, dates.main, NoticeSlot.MAIN)
        date(R.id.widget_date_other, dates.below, NoticeSlot.BELOW)
        date(R.id.widget_date_above, dates.above, NoticeSlot.ABOVE)
        views.setTextViewText(R.id.widget_location, payload.locationLabel)

        WidgetCountdown.bind(
            views,
            context,
            config,
            next,
            R.id.widget_countdown,
            R.id.widget_next_label,
            nowMillis
        )

        for (i in COLUMN_IDS.indices) {
            val prayer = day.prayers.getOrNull(i)
            if (prayer == null) {
                views.setTextViewText(NAME_IDS[i], "")
                views.setTextViewText(TIME_IDS[i], "")
                views.setInt(COLUMN_IDS[i], "setBackgroundResource", 0)
                continue
            }

            views.setTextViewText(NAME_IDS[i], prayer.name)
            views.setTextViewText(TIME_IDS[i], prayer.time)

            // Matched by name because that is what both sides agree on: the
            // upcoming list and today's rows come from the same source.
            val isNext = prayer.name == next.name
            val highlight = if (isNext) config.accentDrawable(context, sky) else 0
            views.setInt(COLUMN_IDS[i], "setBackgroundResource", highlight)
            val onHighlight = highlight != 0
            views.setTextColor(
                NAME_IDS[i],
                stripTextColor(if (onHighlight) onAccent else secondary, isNext, sky?.stripFade ?: STRIP_FADE)
            )
            views.setTextColor(
                TIME_IDS[i],
                stripTextColor(if (onHighlight) onAccent else primary, isNext, sky?.stripFade ?: STRIP_FADE)
            )
        }

        return views
    }

    private fun openApp(context: Context): PendingIntent =
        PendingIntent.getActivity(
            context,
            0,
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

    /** A notice's tap opens Home, where the card is. */
    private fun openHome(context: Context): PendingIntent =
        PendingIntent.getActivity(
            context,
            1,
            Intent(Intent.ACTION_VIEW, android.net.Uri.parse("belfastsalah://home"), context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
}
