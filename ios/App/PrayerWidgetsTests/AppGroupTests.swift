import JavaScriptCore
import UIKit
import XCTest

/**
 * The App Group, from inside the app - this bundle is hosted by it - which
 * is the side that writes. If the entitlement is missing from a build, the
 * widget extension can never see what the app wrote, and nothing else would
 * say so: the widgets would just ask to be opened, forever.
 */
final class AppGroupTests: XCTestCase {

    /**
     * The controller the app launches into is the one that registers the
     * widget plugin. It once was Capacitor's own, created by SceneDelegate,
     * and nothing failed: the web layer's updates were rejected quietly and
     * every placed widget said "No times".
     */
    func testTheAppLaunchesIntoTheControllerThatRegistersThePlugin() throws {
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.first as? UIWindowScene)
        let root = try XCTUnwrap(scene.windows.first { $0.isKeyWindow }?.rootViewController
            ?? scene.windows.first?.rootViewController)
        XCTAssertEqual(NSStringFromClass(type(of: root)), "App.MainViewController")
    }

    func testTheAppIsEntitledToTheGroup() {
        XCTAssertNotNil(
            FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: WidgetStore.appGroup),
            "the app is missing the \(WidgetStore.appGroup) entitlement"
        )
    }

    func testWhatIsWrittenCanBeReadBackThroughTheGroup() throws {
        let store = try XCTUnwrap(WidgetStore.shared)
        let json = Fixture.json("london-2026-01-15")
        store.write(json)

        // A fresh handle on the suite, as the extension would open it.
        let reader = WidgetStore(defaults: try XCTUnwrap(UserDefaults(suiteName: WidgetStore.appGroup)))
        XCTAssertEqual(WidgetPayload.parse(reader.read()), Fixture.payload())
    }

    /**
     * Not about the group, but this is the bundle hosted by the app. A
     * reminder names its sound by file, and iOS plays the default for a name
     * it cannot find at the root of the app bundle, so a missing file would
     * pass for working. scripts/ios/add-reminder-sounds.rb adds them.
     */
    func testTheAdhanSoundsAreAtTheRootOfTheAppBundle() {
        for n in 1...5 {
            XCTAssertNotNil(
                Bundle.main.url(forResource: "adhan-\(n)", withExtension: "caf"),
                "adhan-\(n).caf is not in the app bundle"
            )
        }
    }

    /**
     * Not about the group either: whether this system's JavaScript engine
     * counts the Umm al-Qura calendar (MEL-391). The app's Hijri date comes
     * from Intl in the WebView, which is this same JavaScriptCore and ICU,
     * and an engine without the calendar answers in the Gregorian one rather
     * than failing (src/lib/hijri.ts, supportsHijri). 10 December 2026 is
     * 1 Rajab 1448 and 18 February 2026 is 1 Ramadan 1447.
     */
    func testTheJavaScriptEngineCountsUmmAlQura() throws {
        let context = try XCTUnwrap(JSContext())
        let answer = context.evaluateScript("""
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
            """)?.toString()
        print("PrayerHijri: Umm al-Qura in this engine: \(answer ?? "nil")")
        XCTAssertNil(context.exception, "\(String(describing: context.exception))")
        XCTAssertEqual(answer, "islamic-umalqura 1448-7-1 1447-9-1")
    }
}
