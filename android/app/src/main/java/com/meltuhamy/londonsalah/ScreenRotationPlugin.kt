package com.meltuhamy.londonsalah

import android.content.pm.ActivityInfo
import android.os.Build
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Turns the screen to landscape from a button, and gives it back
 * (MEL-444), for the full screen today card: src/lib/screenRotation.ts.
 *
 * SENSOR_LANDSCAPE, not LANDSCAPE: it holds with the phone's rotation lock
 * on, and still turns over when the phone is held the other way round.
 */
@CapacitorPlugin(name = "ScreenRotation")
class ScreenRotationPlugin : Plugin() {

    /**
     * Not in split screen, and not on a large screen from Android 16, where
     * the system ignores what an app targeting it asks for.
     */
    @PluginMethod
    fun canRotate(call: PluginCall) {
        val activity = activity
        val large = activity.resources.configuration.smallestScreenWidthDp >= 600
        val can = !activity.isInMultiWindowMode &&
            !(large && Build.VERSION.SDK_INT >= 36)
        call.resolve(JSObject().put("value", can))
    }

    @PluginMethod
    fun landscape(call: PluginCall) {
        request(call, ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE)
    }

    @PluginMethod
    fun release(call: PluginCall) {
        request(call, ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED)
    }

    private fun request(call: PluginCall, orientation: Int) {
        val activity = activity
        activity.runOnUiThread {
            activity.requestedOrientation = orientation
            call.resolve()
        }
    }
}
