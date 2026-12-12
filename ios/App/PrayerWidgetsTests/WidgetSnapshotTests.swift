import SnapshotTesting
import SwiftUI
import WidgetKit
import XCTest

/**
 * Each widget's pixels, compared with the references in __Snapshots__.
 *
 * The references have to come from the CI runner: push with
 * "[record screenshots]" in the commit message and the record workflow
 * re-records them there and commits them back. Another machine, or another
 * Xcode, draws text a pixel differently and every comparison would fail.
 *
 * Drawn at the 6.9" phone's sizes. WidgetFitTests covers the smaller ones.
 */
final class WidgetSnapshotTests: XCTestCase {

    private func snapshot(
        _ entry: PrayerEntry,
        _ family: WidgetFamily,
        _ scheme: ColorScheme = .light,
        named name: String,
        file: StaticString = #filePath,
        testName: String = #function,
        line: UInt = #line
    ) {
        let size = DeviceSizes.proMax.sizes[family]!
        assertSnapshot(
            of: WidgetFrame(entry: entry, family: family, scheme: scheme),
            as: .image(
                precision: 0.995,
                perceptualPrecision: 0.98,
                layout: .fixed(width: size.width, height: size.height),
                traits: UITraitCollection(userInterfaceStyle: scheme == .dark ? .dark : .light)
            ),
            named: name,
            file: file,
            testName: testName,
            line: line
        )
    }

    func testHomeScreen() {
        for family in WidgetFamily.home {
            snapshot(Fixture.entry(), family, .light, named: "\(family.slug)-light")
            snapshot(Fixture.entry(), family, .dark, named: "\(family.slug)-dark")
        }
    }

    func testLockScreen() {
        for family in WidgetFamily.lockScreen {
            snapshot(Fixture.entry(settings: WidgetSettings(accent: nil, showDate: false)),
                     family, named: family.slug)
        }
    }

    func testCountdownModes() {
        for mode in WidgetSettings.Countdown.allCases {
            let entry = Fixture.entry(settings: WidgetSettings(countdown: mode))
            snapshot(entry, .systemSmall, named: "small-\(mode.rawValue)")
            snapshot(entry, .accessoryRectangular, named: "rectangular-\(mode.rawValue)")
        }
    }

    func testHighlightsAndPalettes() {
        for accent in WidgetSettings.Accent.allCases {
            snapshot(Fixture.entry(settings: WidgetSettings(accent: accent)),
                     .systemMedium, named: "medium-\(accent.rawValue)")
        }
        snapshot(Fixture.entry(settings: WidgetSettings(accent: nil)),
                 .systemMedium, named: "medium-no-highlight")
        // Chosen palettes win over the phone's appearance.
        snapshot(Fixture.entry(settings: WidgetSettings(palette: .dark)),
                 .systemMedium, .light, named: "medium-dark-on-light-phone")
        snapshot(Fixture.entry(settings: WidgetSettings(palette: .light)),
                 .systemMedium, .dark, named: "medium-light-on-dark-phone")
    }

    func testWithoutCityOrDate() {
        let entry = Fixture.entry(settings: WidgetSettings(showLocation: false, showDate: false))
        snapshot(entry, .systemSmall, named: "small")
        snapshot(entry, .systemMedium, named: "medium")
    }

    /** The Calendar choice (MEL-394): the Hijri date first, and alone. */
    func testCalendars() {
        let hijriFirst = Fixture.entry(settings: WidgetSettings(calendar: .both), appDates: .hijriFirst)
        let hijriOnly = Fixture.entry(settings: WidgetSettings(calendar: .hijri))
        snapshot(hijriFirst, .systemSmall, named: "small-hijri-first")
        snapshot(hijriFirst, .systemMedium, named: "medium-hijri-first")
        snapshot(hijriOnly, .systemMedium, named: "medium-hijri-only")
        // With the weekday and years (MEL-394).
        let full = Fixture.entry(
            settings: WidgetSettings(calendar: .both, showDay: true, showYear: true), appDates: .hijriFirst
        )
        snapshot(full, .systemSmall, named: "small-day-and-year")
        snapshot(full, .systemMedium, named: "medium-day-and-year")
    }

    func testAfterIsha() {
        snapshot(Fixture.entry(at: Fixture.afterIsha), .systemLarge, named: "large")
    }

    func testSky() {
        let sky = WidgetSettings(palette: .sky)
        func entry(at now: Date = Fixture.onePM) -> PrayerEntry {
            Fixture.entry(at: now, settings: sky, painted: true)
        }
        // Midday with the sun high, the sun going down just after Maghrib,
        // and stars after Isha. The phone's appearance makes no difference.
        for family in WidgetFamily.home {
            snapshot(entry(), family, named: "\(family.slug)-midday")
        }
        // Before Fajr, the haze with Fajr's thread in it; before sunrise, the
        // dawn glow and no sun yet.
        snapshot(entry(at: Fixture.beforeFajr), .systemMedium, .dark, named: "medium-before-fajr")
        snapshot(entry(at: Fixture.beforeSunrise), .systemMedium, named: "medium-before-sunrise")
        snapshot(entry(at: Fixture.sunset), .systemMedium, named: "medium-sunset")
        snapshot(entry(at: Fixture.afterIsha), .systemMedium, .dark, named: "medium-after-isha")
    }

    /**
     * Sea (MEL-377): the Sky palette when the app is on Sea. False dawn and
     * the thread, the sun just up, midday, the red twilight and Isha, on
     * every home screen family.
     */
    func testSea() {
        let sky = WidgetSettings(palette: .sky)
        let moments: [(String, Date)] = [
            ("before-fajr", Fixture.beforeFajr),
            ("after-shuruq", Fixture.afterShuruq),
            ("midday", Fixture.onePM),
            ("twilight", Fixture.twilight),
            ("isha", Fixture.afterIsha),
        ]
        for family in WidgetFamily.home {
            for (name, at) in moments {
                snapshot(Fixture.entry(at: at, settings: sky), family, named: "\(family.slug)-\(name)")
            }
        }
    }

    /// The ask and the greeting, on Sea and the light palette (MEL-393).
    func testNotices() {
        let ask = Fixture.noticed("Eid tomorrow? ›", kind: "ask")
        let greeting = Fixture.noticed("Eid Mubarak", kind: "greeting")
        let sea = WidgetSettings(palette: .sky)
        let light = WidgetSettings(palette: .light)
        for family in WidgetFamily.home + [.accessoryRectangular, .accessoryInline] {
            snapshot(Fixture.entry(settings: sea, built: ask), family, .dark, named: "\(family.slug)-sea-ask")
            snapshot(Fixture.entry(settings: light, built: ask), family, .light, named: "\(family.slug)-light-ask")
            snapshot(
                Fixture.entry(settings: sea, built: greeting), family, .dark,
                named: "\(family.slug)-sea-greeting"
            )
            snapshot(
                Fixture.entry(settings: light, built: greeting), family, .light,
                named: "\(family.slug)-light-greeting"
            )
        }
    }

    func testNoTimes() {
        let empty = PrayerEntry(date: Date(), settings: WidgetSettings(), content: .empty)
        snapshot(empty, .systemSmall, named: "small")
        snapshot(empty, .accessoryRectangular, named: "rectangular")
    }
}
