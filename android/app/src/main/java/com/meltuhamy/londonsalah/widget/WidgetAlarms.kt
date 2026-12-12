package com.meltuhamy.londonsalah.widget

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent

object WidgetAlarms {
    private const val REQUEST_CODE = 8100
    private const val SKY_REQUEST_CODE = 8101

    /**
     * How often a Sky widget is redrawn between prayers. The sun moves about
     * a fortieth of the widget's width in that time, so it glides rather than
     * jumps - and the alarm does not wake the phone (see scheduleSkyTick).
     */
    const val SKY_TICK_MILLIS = 15 * 60_000L

    /**
     * Sets one alarm, at the next prayer - or the midnight before it, where
     * the night's date turns over - to redraw the widgets, and while
     * any widget uses the Sky palette, another for the sky's next quarter of
     * an hour.
     */
    fun scheduleNextBoundary(context: Context) {
        val payload = WidgetPayload.parse(WidgetStore.read(context)) ?: return
        val alarmManager =
            context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val pendingIntent = PendingIntent.getBroadcast(
            context,
            REQUEST_CODE,
            Intent(context, WidgetAlarmReceiver::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        // While the debug day preview pins a moment the widgets stand still
        // at it, and the app redraws them when the pin changes. Its next
        // boundary is in the pinned day, not the real one: armed for a pinned
        // day in the past, the alarm would come due at once and re-arm itself
        // for ever.
        if (payload.previewAt != null) {
            alarmManager.cancel(pendingIntent)
            alarmManager.cancel(skyIntent(context))
            return
        }

        val now = System.currentTimeMillis()
        val at = payload.nextRedrawAfter(now) ?: return

        // The app holds USE_EXACT_ALARM for prayer reminders, so this normally
        // succeeds. On API 31-32 the equivalent permission is revocable, and
        // a widget that redraws late is much better than one that crashes.
        try {
            alarmManager.setExactAndAllowWhileIdle(
                AlarmManager.RTC,
                at,
                pendingIntent
            )
        } catch (e: SecurityException) {
            alarmManager.set(AlarmManager.RTC, at, pendingIntent)
        }

        scheduleSkyTick(context, alarmManager, now, at, payload.sunStepAfter(now))
    }

    /**
     * The sky's own redraw, at the next quarter past, half past and so on,
     * while one of the widgets shows it - or sooner, a minute at a time,
     * while Sea's disc rises after Shuruq or sinks before Maghrib.
     *
     * Plain RTC and inexact on purpose. A non-waking alarm that comes due
     * while the phone sleeps waits for it to wake, and a sleeping phone's
     * home screen is not being looked at - so the sky costs nothing while the
     * screen is off, and is redrawn the moment it comes on. The prayer's own
     * exact alarm above is untouched by this: one never replaces the other.
     */
    private fun scheduleSkyTick(
        context: Context,
        alarmManager: AlarmManager,
        now: Long,
        nextPrayerAt: Long,
        sunStep: Long?
    ) {
        val pendingIntent = skyIntent(context)
        val anySky = WidgetUpdater.placedIds(context).any {
            WidgetConfig.load(context, it).palette == WidgetPalette.SKY
        }
        val quarter = (now / SKY_TICK_MILLIS + 1) * SKY_TICK_MILLIS
        val tick = if (sunStep != null && sunStep < quarter) sunStep else quarter
        if (!anySky || tick >= nextPrayerAt) {
            alarmManager.cancel(pendingIntent)
            return
        }
        if (tick == sunStep) {
            // Sea's disc rising or sinking (MEL-405): a step a minute for a
            // few minutes, on time, or the steps bunch up. Still RTC, so a
            // sleeping phone is not woken for it.
            try {
                alarmManager.setExact(AlarmManager.RTC, tick, pendingIntent)
                return
            } catch (e: SecurityException) {
                // Falls through to the inexact alarm.
            }
        }
        alarmManager.set(AlarmManager.RTC, tick, pendingIntent)
    }

    private fun skyIntent(context: Context): PendingIntent =
        PendingIntent.getBroadcast(
            context,
            SKY_REQUEST_CODE,
            Intent(context, WidgetAlarmReceiver::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
}
