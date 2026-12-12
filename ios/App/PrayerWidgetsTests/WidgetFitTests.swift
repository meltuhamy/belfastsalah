import SwiftUI
import UIKit
import WidgetKit
import XCTest

/**
 * No text in any widget is cut off, at every size it is drawn at.
 *
 * The counterpart of Android's WidgetFitTest, and the check that matters
 * most: a shortened line is the bug widgets actually have, and it never shows
 * as an error. Each probed text (see FitProbe) reports the width it was given
 * and the width it needed, from real text layout on the simulator.
 *
 * The circular lock screen widget is left out: it is allowed to scale its
 * text down to fit, so a natural width larger than its room is by design.
 */
final class WidgetFitTests: XCTestCase {

    /** The cases most likely to run out of room. */
    private var entries: [(String, PrayerEntry)] {
        var cases: [(String, PrayerEntry)] = [
            ("asr", Fixture.entry()),
            // "Maghrib" is the longest name.
            ("maghrib", Fixture.entry(at: Fixture.threePM)),
            // Hours of countdown in the longest form it takes.
            ("after-isha", Fixture.entry(at: Fixture.afterIsha)),
            ("belfast", Fixture.entry(payload: "belfast-2026-01-15")),
        ]
        for mode in WidgetSettings.Countdown.allCases {
            cases.append(("maghrib-\(mode.rawValue)",
                          Fixture.entry(at: Fixture.threePM, settings: WidgetSettings(countdown: mode))))
        }
        // Sea's large widget lays the six out as the day card's strip.
        for (moment, at) in [("maghrib", Fixture.threePM), ("after-isha", Fixture.afterIsha)] {
            cases.append(("sea-\(moment)", Fixture.entry(at: at, settings: WidgetSettings(palette: .sky))))
        }
        cases.append(("no-highlight", Fixture.entry(at: Fixture.threePM, settings: WidgetSettings(accent: nil))))
        // The ask notice, held to the same fit check as the widest Hijri date.
        cases.append(("notice-ask", Fixture.entry(
            built: Fixture.noticed("Dhul Hijjah tomorrow? ›", kind: "ask")
        )))
        // Belfast is the longer of the two city names on that same line.
        cases.append(("belfast-notice-ask", Fixture.entry(
            built: Fixture.noticed(
                "Dhul Hijjah tomorrow? ›", kind: "ask", fixture: "belfast-2026-01-15"
            )
        )))
        cases.append(("notice-greeting", Fixture.entry(
            settings: WidgetSettings(palette: .sky),
            built: Fixture.noticed("Eid Mubarak", kind: "greeting")
        )))
        // The widest dates there are, with their weekday and years: the
        // Gregorian alone, the Hijri under it, over it, and alone (MEL-394).
        for (name, calendar, app) in [
            ("gregorian-only", WidgetSettings.DateCalendar.gregorian, DateOrder.gregorianFirst),
            ("hijri-second", .both, .gregorianFirst),
            ("hijri-first", .both, .hijriFirst),
            ("hijri-only", .hijri, .gregorianFirst),
        ] {
            for (moment, at) in [("maghrib", Fixture.threePM), ("after-isha", Fixture.afterIsha)] {
                cases.append(("\(moment)-widest-\(name)", Fixture.entry(
                    at: at, settings: WidgetSettings(calendar: calendar, showDay: true, showYear: true),
                    appDates: app, widestHijri: true
                )))
            }
        }
        return cases
    }

    func testNothingIsCutOff() {
        var failures: [String] = []
        let families = WidgetFamily.home + [.accessoryRectangular, .accessoryInline]
        for device in DeviceSizes.all {
            for family in families {
                // The default, one larger, and the largest of all, which each
                // family caps at its own largestTypeSize (MEL-105).
                for typeSize in [DynamicTypeSize.large, .xLarge, .xxxLarge, .accessibility5] {
                    for (name, entry) in entries {
                        let size = device.sizes[family]!
                        for (id, m) in measure(entry, family, size, typeSize) where m.isCutOff {
                            failures.append(
                                "\(device.name) \(family.slug) \(typeSize) \(name): '\(id)' " +
                                "needs \(Int((m.natural * m.minimumScale).rounded(.up)))pt " +
                                "(at its smallest), has \(Int(m.given))pt"
                            )
                        }
                    }
                }
            }
        }
        XCTAssertTrue(failures.isEmpty, "Cut off:\n" + failures.joined(separator: "\n"))
    }

    /** The probe's readings for one widget, laid out in a real window. */
    private func measure(
        _ entry: PrayerEntry, _ family: WidgetFamily, _ size: CGSize, _ typeSize: DynamicTypeSize
    ) -> [String: FitMeasurement] {
        let box = Box()
        let view = WidgetFrame(entry: entry, family: family, scheme: .light, probing: true)
            .environment(\.dynamicTypeSize, typeSize)
            .frame(width: size.width, height: size.height)
            .onPreferenceChange(FitPreferenceKey.self) { box.values = $0 }

        layOut(view, size)
        return box.values
    }

    /**
     * Puts a view on screen in the host app's scene long enough for SwiftUI
     * to lay it out and report its preferences. A window outside any scene is
     * never shown, and an unshown hosting view does not always lay out.
     */
    private func layOut<V: View>(_ view: V, _ size: CGSize) {
        let controller = UIHostingController(rootView: view)
        let window: UIWindow
        if let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene {
            window = UIWindow(windowScene: scene)
            window.frame = CGRect(origin: .zero, size: size)
        } else {
            window = UIWindow(frame: CGRect(origin: .zero, size: size))
        }
        window.rootViewController = controller
        window.isHidden = false
        controller.view.frame = window.bounds
        controller.view.layoutIfNeeded()
        RunLoop.main.run(until: Date().addingTimeInterval(0.05))
        window.isHidden = true
    }

    /**
     * The app fades every strip cell but the next to 0.6, name and time
     * together, and on Sea only as far as the words can spare. SwiftUI's colours cannot be read back from a view here, so
     * this pins the one value both home-screen strips apply; the snapshots
     * check where it lands on the actual pixels.
     */
    func testEveryStripCellButTheNextIsFaded() {
        XCTAssertEqual(stripCellOpacity(isNext: true), 1)
        XCTAssertEqual(stripCellOpacity(isNext: false), 0.6)
        XCTAssertEqual(stripCellOpacity(isNext: false, fade: 0.85), 0.85)
        XCTAssertEqual(stripCellOpacity(isNext: true, fade: 0.85), 1)
    }

    private final class Box {
        var values: [String: FitMeasurement] = [:]
    }

    /** The probe itself: a line that cannot fit is reported as one. */
    func testTheProbeNoticesALongLine() {
        let box = Box()
        let view = Text(String(repeating: "Maghrib ", count: 20))
            .lineLimit(1)
            .fitProbe("long")
            .environment(\.fitProbing, true)
            .frame(width: 100, height: 40)
            .onPreferenceChange(FitPreferenceKey.self) { box.values = $0 }
        layOut(view, CGSize(width: 100, height: 40))

        let long = box.values["long"]
        XCTAssertNotNil(long)
        XCTAssertGreaterThan(long?.natural ?? 0, (long?.given ?? 0) + 100)
    }
}
