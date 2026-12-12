package com.meltuhamy.londonsalah.widget

import android.content.Context

/**
 * The moment the payload says to draw, or null when the clock is real.
 *
 * Present in every build. The app only writes `previewAt` while debug mode
 * is on, so a release build with no pin follows the system clock.
 */
fun previewNowMillis(context: Context): Long? =
    WidgetPayload.parse(WidgetStore.read(context))?.previewAt
