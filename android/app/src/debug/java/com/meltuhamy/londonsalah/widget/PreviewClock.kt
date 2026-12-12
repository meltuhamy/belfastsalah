package com.meltuhamy.londonsalah.widget

import android.content.Context

/**
 * The debug day preview's moment, from the payload, or null when the clock
 * is real. Release builds have the sibling that always returns null, so the
 * call sites stay the same and a store build never reads a pin.
 */
fun previewNowMillis(context: Context): Long? =
    WidgetPayload.parse(WidgetStore.read(context))?.previewAt
