package com.meltuhamy.londonsalah.hijri

import android.util.Log
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.MediumTest
import androidx.test.platform.app.InstrumentationRegistry
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Whether the system WebView counts the Umm al-Qura calendar (MEL-391).
 *
 * The app's Hijri date comes from the WebView's own Intl
 * (src/lib/hijri.ts, supportsHijri), and an engine without the calendar's
 * data answers in the Gregorian one rather than failing - Android WebView's
 * trimmed ICU was the doubt. This asks the same question the app does, of a
 * real WebView: 10 December 2026 is 1 Rajab 1448 and 18 February 2026 is
 * 1 Ramadan 1447. The answer is logged under the PrayerHijri tag.
 */
@RunWith(AndroidJUnit4::class)
@MediumTest
class UmmAlQuraDeviceTest {

    private val instrumentation = InstrumentationRegistry.getInstrumentation()

    @Test
    fun theWebViewCountsUmmAlQura() {
        val done = CountDownLatch(1)
        var answer: String? = null
        var webView: WebView? = null
        instrumentation.runOnMainSync {
            val view = WebView(instrumentation.targetContext)
            view.settings.javaScriptEnabled = true
            view.webViewClient = object : WebViewClient() {
                override fun onPageFinished(page: WebView, url: String?) {
                    page.evaluateJavascript(CHECK) { result ->
                        answer = result
                        done.countDown()
                    }
                }
            }
            view.loadDataWithBaseURL(null, "<html><body></body></html>", "text/html", "utf-8", null)
            webView = view
        }
        try {
            assertTrue("the WebView did not answer", done.await(60, TimeUnit.SECONDS))
            Log.i("PrayerHijri", "Umm al-Qura in this WebView: $answer")
            assertEquals("\"islamic-umalqura 1448-7-1 1447-9-1\"", answer)
        } finally {
            instrumentation.runOnMainSync { webView?.destroy() }
        }
    }

    companion object {
        /**
         * The calendar Intl resolved, and two known month starts, as y-m-d.
         * Read as numbers, as the app reads them: Android's WebView writes
         * the month and day with leading zeros ("1448-07-01").
         */
        const val CHECK = """
            (() => {
              const f = new Intl.DateTimeFormat("en-GB-u-ca-islamic-umalqura", {
                timeZone: "UTC", year: "numeric", month: "numeric", day: "numeric"
              });
              const read = (iso) => {
                const p = {};
                for (const x of f.formatToParts(new Date(iso))) p[x.type] = Number(x.value);
                return p.year + "-" + p.month + "-" + p.day;
              };
              return [
                f.resolvedOptions().calendar,
                read("2026-12-10T12:00:00Z"),
                read("2026-02-18T12:00:00Z")
              ].join(" ");
            })()
        """
    }
}
