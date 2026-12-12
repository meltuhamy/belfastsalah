import SwiftUI
import WidgetKit
import XCTest

/**
 * What the widget tests share: the payload fixtures, the moments they are
 * looked at, and the sizes iOS draws each family at.
 *
 * The fixtures are the JSON files in fixtures/widget-payload at the root,
 * written by the real buildWidgetPayload (src/lib/widgetPayload.fixture.test.ts)
 * and copied into this bundle as a folder. 15 January in London, on GMT, so
 * the clock strings are the UTC ones - the same day as Android's
 * PayloadFixture, and not 15 February, which the gallery's sample entry uses.
 */
enum Fixture {
    static let names = ["Fajr", "Shuruq", "Duhr", "Asr", "Maghrib", "Isha"]
    static let times = ["06:20", "07:57", "12:15", "14:02", "16:24", "18:01"]
    static let tomorrowTimes = ["06:19", "07:56", "12:15", "14:03", "16:26", "18:03"]
    /** The 15th's passed prayers, then the 16th's Fajr, as the night's row. */
    static let nightTimes = ["07:57", "12:15", "14:02", "16:24", "18:01", "06:19"]
    /** The dates as a widget shows them by default: no weekday, no year. */
    static let date = "15 Jan"
    static let tomorrowDate = "16 Jan"
    /** The payload's own date labels, which an older widget reads as they are. */
    static let dateLabel = "Thu 15 Jan"
    static let tomorrowDateLabel = "Fri 16 Jan"
    /** The 15th's Hijri date, Umm al-Qura's, and the 27th from its Maghrib (MEL-394). */
    static let hijri = "26 Rajab"
    static let hijriAfterMaghrib = "27 Rajab"
    /** The widest dates there are: the longest months on their 30th, the widest weekday. */
    static let widestHijri = "30 Dhu al-Qaʿdah"
    static let widestGregorian = "30 Sept"
    static let widestWeekday = "Wed"

    static func json(_ name: String) -> String {
        let bundle = Bundle(for: BundleToken.self)
        guard let url = bundle.url(forResource: name, withExtension: "json", subdirectory: "widget-payload"),
              let text = try? String(contentsOf: url, encoding: .utf8)
        else {
            fatalError("Missing fixture \(name).json - is fixtures/widget-payload in the test bundle?")
        }
        return text
    }

    /**
     * The payloads are written on Sea, the app's default theme. `painted`
     * reads one as the Sky theme writes it, for the painted sky's tests.
     */
    static func payload(
        _ name: String = "london-2026-01-15",
        painted: Bool = false,
        appDates: DateOrder? = nil,
        widestHijri: Bool = false
    ) -> WidgetPayload {
        var text = json(name)
        if painted {
            text = text.replacingOccurrences(of: "\"skyStyle\": \"sea\"", with: "\"skyStyle\": \"sky\"")
        }
        // Settings' Show dates, as the app would have written it.
        if let appDates {
            text = text.replacingOccurrences(
                of: "\"hijriDates\": \"gregorian-first\"", with: "\"hijriDates\": \"\(appDates.rawValue)\""
            )
        }
        // Every date the widest there is, for the fit checks.
        if widestHijri {
            for (key, value) in [
                ("hijri", Fixture.widestHijri),
                ("gregorian", Fixture.widestGregorian),
                ("weekday", Fixture.widestWeekday),
            ] {
                text = text.replacingOccurrences(
                    of: "\"\(key)\": \"[^\"]*\"", with: "\"\(key)\": \"\(value)\"",
                    options: .regularExpression)
            }
        }
        guard let payload = WidgetPayload.parse(text) else {
            fatalError("\(name).json did not parse - has the payload version moved on?")
        }
        return payload
    }

    /**
     * The January fixture with one notice covering `[from, to)` milliseconds.
     * The default covers every moment the tests draw, so the line is on show.
     */
    static func noticed(
        _ text: String,
        kind: String,
        from: Int64 = 0,
        to: Int64 = 9_000_000_000_000,
        fixture: String = "london-2026-01-15"
    ) -> WidgetPayload {
        let notice =
            "\"notices\":[{\"from\":\(from),\"to\":\(to),\"text\":\"\(text)\",\"kind\":\"\(kind)\",\"link\":\"/\"}],"
        let text = json(fixture).replacingOccurrences(
            of: "\"days\":", with: notice + "\"days\":"
        )
        guard let payload = WidgetPayload.parse(text) else {
            fatalError("A noticed payload did not parse")
        }
        return payload
    }

    /** "HH:mm" on the 15th, in London - which in January is UTC. */
    static func on15th(_ clock: String, seconds: TimeInterval = 0) -> Date {
        let parts = clock.split(separator: ":").compactMap { Double($0) }
        return Date(timeIntervalSince1970: 1_768_435_200 + parts[0] * 3600 + parts[1] * 60 + seconds)
    }

    /**
     * Half a second before the minute, as on Android, where the fixture's
     * moments come from. Here the countdown is held at the entry's moment
     * (`countdownFrozenAt`), so the clock does not matter.
     */
    static let beforeFajr = on15th("06:05", seconds: -0.5) // Fajr's thread in its haze
    static let beforeSunrise = on15th("07:35", seconds: -0.5) // the dawn glow, no sun yet
    static let onePM = on15th("13:00", seconds: -0.5) // Asr next, 1:02:00 away
    static let threePM = on15th("15:00", seconds: -0.5) // Maghrib: the longest name
    static let afterIsha = on15th("18:02", seconds: -0.5) // tomorrow's Fajr
    static let afterMidnight = on15th("02:00", seconds: -0.5).addingTimeInterval(24 * 3600)
    static let on16thFajr = on15th("06:19").addingTimeInterval(24 * 3600)
    static let sunset = on15th("16:30", seconds: -0.5) // just after Maghrib, 16:24
    static let afterShuruq = on15th("08:10", seconds: -0.5) // the sun just up
    static let twilight = on15th("16:50", seconds: -0.5) // the red twilight

    /** The first entry at `now`, for drawing. */
    static func entry(
        at now: Date = onePM,
        settings: WidgetSettings = WidgetSettings(),
        payload: String = "london-2026-01-15",
        painted: Bool = false,
        appDates: DateOrder? = nil,
        widestHijri: Bool = false,
        built: WidgetPayload? = nil
    ) -> PrayerEntry {
        PrayerTimeline.build(
            payload: built ?? Fixture.payload(
                payload, painted: painted, appDates: appDates, widestHijri: widestHijri
            ),
            now: now,
            settings: settings
        ).entries[0]
    }
}

private final class BundleToken {}

/** A phone's widget sizes, in points, as iOS lays them out. */
struct DeviceSizes {
    let name: String
    let sizes: [WidgetFamily: CGSize]

    /** The 6.9" phones, whose screenshots the App Store asks for. */
    static let proMax = DeviceSizes(name: "pro-max", sizes: [
        .systemSmall: CGSize(width: 170, height: 170),
        .systemMedium: CGSize(width: 364, height: 170),
        .systemLarge: CGSize(width: 364, height: 382),
        .accessoryRectangular: CGSize(width: 172, height: 76),
        .accessoryCircular: CGSize(width: 76, height: 76),
        .accessoryInline: CGSize(width: 257, height: 26),
    ])

    /** The smallest phone iOS 17 still runs on, where text is tightest. */
    static let se = DeviceSizes(name: "se", sizes: [
        .systemSmall: CGSize(width: 148, height: 148),
        .systemMedium: CGSize(width: 321, height: 148),
        .systemLarge: CGSize(width: 321, height: 324),
        .accessoryRectangular: CGSize(width: 153, height: 68),
        .accessoryCircular: CGSize(width: 68, height: 68),
        .accessoryInline: CGSize(width: 234, height: 26),
    ])

    static let all = [proMax, se]
}

extension WidgetFamily {
    static let home: [WidgetFamily] = [.systemSmall, .systemMedium, .systemLarge]
    static let lockScreen: [WidgetFamily] = [.accessoryRectangular, .accessoryCircular, .accessoryInline]

    var isAccessory: Bool { WidgetFamily.lockScreen.contains(self) }

    var slug: String {
        switch self {
        case .systemSmall: return "small"
        case .systemMedium: return "medium"
        case .systemLarge: return "large"
        case .accessoryRectangular: return "rectangular"
        case .accessoryCircular: return "circular"
        case .accessoryInline: return "inline"
        default: return "other"
        }
    }
}

/**
 * The widget as close to how a phone draws it as a test can get without
 * WidgetKit: its content inside the system's 16-point margins, on its
 * background, with the home screen's rounded corners. Lock screen widgets go
 * on a dark backdrop with no margins, as they sit on a wallpaper.
 */
struct WidgetFrame: View {
    let entry: PrayerEntry
    let family: WidgetFamily
    let scheme: ColorScheme
    var probing = false

    var body: some View {
        GeometryReader { geometry in
            framed(whole: geometry.size)
                .frame(width: geometry.size.width, height: geometry.size.height)
        }
        .environment(\.fitProbing, probing)
        // The countdown as of the entry's moment, not of whenever it is drawn.
        .environment(\.countdownFrozenAt, entry.date)
        .environment(\.colorScheme, family.isAccessory ? .dark : scheme)
    }

    /** As PrayerWidgetEntryView: Sea's words take their colour from the whole widget's picture. */
    @ViewBuilder private func framed(whole: CGSize) -> some View {
        let sky = SeaPainter.settledSky(entry.sky, size: whole, family: family)
        let colors = WidgetColors(settings: entry.settings, systemScheme: scheme, sky: sky)
        Group {
            if family.isAccessory {
                PrayerWidgetContent(entry: entry, family: family, colors: colors)
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(Color(white: 0.18))
            } else {
                PrayerWidgetContent(entry: entry, family: family, colors: colors)
                    .padding(16)
                    .background(WidgetBackground(colors: colors, family: family))
                    .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
            }
        }
    }
}

/**
 * Sets the time zone that Foundation's dates, calendars and formatters read
 * for the rest of `test`, and puts it back after. The widget logic's tests
 * run again in zones far from the timetables' (`...InAuckland` and the
 * others, after each class), in the same run as everything else: as a
 * process of their own, through TEST_RUNNER_TZ, each zone cost half a
 * minute of start-up for under a second of tests (MEL-424).
 */
func useTimeZone(_ identifier: String, for test: XCTestCase) {
    let previous = NSTimeZone.default
    NSTimeZone.default = TimeZone(identifier: identifier)!
    test.addTeardownBlock { NSTimeZone.default = previous }
}
