import XCTest

/**
 * The payload, as decoded from what the TypeScript actually writes. If
 * buildWidgetPayload changes shape, the fixtures change with it and these are
 * the tests that notice.
 */
class WidgetPayloadTests: XCTestCase {

    func testReadsTheDayAsTheAppWroteIt() {
        let payload = Fixture.payload()
        XCTAssertEqual(payload.version, WidgetPayload.supportedVersion)
        XCTAssertEqual(payload.locationLabel, "London")
        XCTAssertEqual(payload.days[0].dateLabel, Fixture.dateLabel)
        XCTAssertEqual(payload.days[0].prayers.map(\.name), Fixture.names)
        XCTAssertEqual(payload.days[0].prayers.map(\.time), Fixture.times)
        XCTAssertEqual(payload.days[1].dateLabel, Fixture.tomorrowDateLabel)
        XCTAssertEqual(payload.days[1].prayers.map(\.time), Fixture.tomorrowTimes)
    }

    func testCountsDownToTheInstantNamedByTheClockString() {
        // In January London is on UTC, so the instant and the string agree.
        let asr = Fixture.payload().upcoming.first { $0.name == "Asr" && $0.day == 0 }!
        XCTAssertEqual(asr.time, "14:02")
        XCTAssertEqual(asr.date, Fixture.on15th("14:02"))
    }

    func testFollowsTheAsrMethodAndTheLocation() {
        XCTAssertNotEqual(
            Fixture.payload("london-hanafi-2026-01-15").days[0].prayers[3].time,
            Fixture.times[3]
        )
        XCTAssertEqual(Fixture.payload("belfast-2026-01-15").locationLabel, "Belfast")
    }

    func testShowsIstanbulOnItsOwnClock() {
        // Diyanet's table for 15 January 2026, in Istanbul's time (UTC+3).
        let payload = Fixture.payload("istanbul-2026-01-15")
        XCTAssertEqual(payload.locationLabel, "Istanbul")
        XCTAssertEqual(
            payload.days[0].prayers.map(\.time),
            ["06:50", "08:20", "13:18", "15:45", "18:07", "19:31"]
        )
        // The countdown runs on the instant: 06:50 in Istanbul is 03:50 UTC.
        // The fixture is written at 03:00 Istanbul, so this Fajr is next and
        // points at the night row borrowed from the previous evening.
        let fajr = payload.upcoming.first { $0.name == "Fajr" }!
        XCTAssertEqual(fajr.date, Fixture.on15th("03:50"))
        XCTAssertEqual(payload.days[fajr.day].dateLabel, "Wed 14 Jan")
    }

    func testWritesTheNightRowTheTimelineReads() {
        let payload = Fixture.payload()
        let fajr = payload.upcoming.first { $0.name == "Fajr" && $0.time == "06:19" }!
        let row = payload.days[fajr.day]
        XCTAssertEqual(row.dateLabel, Fixture.dateLabel)
        XCTAssertEqual(row.prayers.map(\.time), Fixture.nightTimes)
        // The display row borrows the coming day's sky, so adding it cannot
        // change what a Sky widget paints.
        XCTAssertEqual(row.sky, payload.days[1].sky)
    }

    func testReadsTheDatesInBothCalendars() throws {
        // MEL-394: finished text, the Hijri date turning at Maghrib.
        let payload = Fixture.payload()
        XCTAssertEqual(payload.hijriDates, .gregorianFirst)
        XCTAssertTrue(payload.hasHijri)
        let day = payload.days[0]
        XCTAssertEqual(day.dates.count, 2)
        XCTAssertNil(day.dates[0].from)
        XCTAssertEqual(day.dates[1].from, Fixture.on15th("16:24"))
        XCTAssertEqual(day.dateLines(at: Fixture.onePM, .gregorianFirst).other, Fixture.hijri)
        XCTAssertEqual(
            day.dateLines(at: Fixture.on15th("16:24"), .gregorianFirst).other, Fixture.hijriAfterMaghrib
        )
        XCTAssertEqual(day.dateLines(at: Fixture.onePM, .hijri).main, Fixture.hijri)
    }

    func testPutsTheWeekdayFirstAndEachCalendarsYearAfterItsDate() {
        let day = Fixture.payload().days[0]
        func lines(_ order: DateOrder, day showDay: Bool = false, year showYear: Bool = false) -> [String?] {
            let lines = day.dateLines(at: Fixture.onePM, order, showDay: showDay, showYear: showYear)
            return [lines.main, lines.other]
        }
        XCTAssertEqual(lines(.gregorianFirst, day: true), ["Thu 15 Jan", "26 Rajab"])
        XCTAssertEqual(lines(.hijriFirst, day: true), ["Thu 26 Rajab", "15 Jan"])
        XCTAssertEqual(lines(.gregorianFirst, year: true), ["15 Jan 2026", "26 Rajab 1447"])
        XCTAssertEqual(lines(.hijri, day: true, year: true), ["Thu 26 Rajab 1447", nil])
        XCTAssertEqual(lines(.gregorian, day: true, year: true), ["Thu 15 Jan 2026", nil])
    }

    func testShowsTheGregorianDateAloneWithoutHijriParts() throws {
        // As an engine without Umm al-Qura writes it (MEL-394).
        let json = Fixture.json("london-2026-01-15").replacingOccurrences(
            of: #",\s*"hijri(Year)?": "[^"]*""#, with: "", options: .regularExpression
        )
        let payload = try XCTUnwrap(WidgetPayload.parse(json))
        XCTAssertFalse(payload.hasHijri)
        let lines = payload.days[0].dateLines(at: Fixture.onePM, .hijri, showDay: true)
        XCTAssertEqual(lines.main, "Thu 15 Jan")
        XCTAssertNil(lines.other)
    }

    func testStillReadsAVersion6PayloadWithNoNotices() throws {
        var text = Fixture.json("london-2026-01-15")
        text = text.replacingOccurrences(
            of: "\"version\": \(WidgetPayload.supportedVersion)",
            with: "\"version\": \(WidgetPayload.datesVersion)"
        )
        let payload = try XCTUnwrap(WidgetPayload.parse(text))
        XCTAssertTrue(payload.hasHijri)
        XCTAssertTrue(payload.notices.isEmpty)
        XCTAssertNil(payload.notice(at: Fixture.onePM))
    }

    func testFindsTheNextPrayer() {
        let payload = Fixture.payload()
        XCTAssertEqual(payload.nextAfter(Fixture.onePM)?.name, "Asr")
        let afterIsha = payload.nextAfter(Fixture.afterIsha)
        XCTAssertEqual(afterIsha?.name, "Fajr")
        XCTAssertEqual(payload.days[afterIsha!.day].dateLabel, Fixture.dateLabel)
    }

    func testStillReadsThePayloadTheVersionBeforeTheSkyWrote() throws {
        // After an upgrade, until the app is opened, this is what every placed
        // widget holds. Its times still show; there is just no sky.
        var json = try XCTUnwrap(
            JSONSerialization.jsonObject(with: Data(Fixture.json("london-2026-01-15").utf8)) as? [String: Any]
        )
        json["version"] = WidgetPayload.skylessVersion
        json["skyColours"] = nil
        json["days"] = (json["days"] as? [[String: Any]])?.map { day in
            var day = day
            day["sky"] = nil
            return day
        }
        let before = String(decoding: try JSONSerialization.data(withJSONObject: json), as: UTF8.self)

        let payload = try XCTUnwrap(WidgetPayload.parse(before))
        XCTAssertEqual(payload.nextAfter(Fixture.onePM)?.name, "Asr")
        XCTAssertNil(payload.skyAt(Fixture.onePM))

        // Only a payload that has a sky must have the whole of it.
        json["version"] = WidgetPayload.supportedVersion
        let broken = String(decoding: try JSONSerialization.data(withJSONObject: json), as: UTF8.self)
        XCTAssertNil(WidgetPayload.parse(broken))
    }

    func testRejectsAnythingItCannotTrust() {
        XCTAssertNil(WidgetPayload.parse(nil))
        XCTAssertNil(WidgetPayload.parse(""))
        XCTAssertNil(WidgetPayload.parse("{not json"))
        let otherVersion = Fixture.json("london-2026-01-15")
            .replacingOccurrences(
                of: "\"version\": \(WidgetPayload.supportedVersion)", with: "\"version\": 99"
            )
        XCTAssertNil(WidgetPayload.parse(otherVersion))
    }
}

/**
 * The Sky palette's colours, held to TypeScript's.
 *
 * WidgetSky repeats skyAtDays from src/lib/sky.ts. The samples are what
 * TypeScript worked out from the same London fixture, every ten minutes for
 * two days and every minute through dawn and into sunset; if the two blends
 * drift apart, this fails. WidgetSkyTest checks Android against the same file.
 */
final class SkyTests: XCTestCase {

    private struct Samples: Decodable {
        struct Sun: Decodable {
            let x: Double
            let y: Double
            let colour: String
        }

        struct Thread: Decodable {
            let x: Double
            let hazeWidth: Double
            let hazeHeight: Double
            let haze: Double
            let lineWidth: Double
            let line: Double
            let rgb: String
        }

        struct Light: Decodable {
            let sunOn: Double
            let dawn: Double
            let thread: Thread
        }

        struct Sample: Decodable {
            let at: Int64
            let top: String
            let mid: String
            let horizon: String
            let text: String
            let sun: Sun?
            let night: Double
            let light: Light
        }

        let samples: [Sample]
    }

    /**
     * How far apart two colours are, in the largest single channel. Swift's
     * and JavaScript's maths libraries can round the last bit of a power or a
     * cube root differently, which can tip a channel by one.
     */
    private func distance(_ a: String, _ b: String) -> Int {
        zip(WidgetSky.channels(a), WidgetSky.channels(b)).map { abs($0 - $1) }.max() ?? 0
    }

    private func luminance(_ hex: String) -> Double {
        func toLinear(_ c: Int) -> Double {
            let v = Double(c) / 255
            return v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4)
        }
        let c: [Double] = WidgetSky.channels(hex).map(toLinear)
        let r: Double = 0.2126 * c[0]
        let g: Double = 0.7152 * c[1]
        let b: Double = 0.0722 * c[2]
        return r + g + b
    }

    private func contrast(_ a: String, _ b: String) -> Double {
        let x = luminance(a), y = luminance(b)
        return (max(x, y) + 0.05) / (min(x, y) + 0.05)
    }

    /** The colour painted at `f` down the widget's sky, mid stop at 60%. */
    private func painted(_ sky: SkyState, _ f: Double) -> String {
        func mix(_ a: String, _ b: String, _ t: Double) -> String {
            let x: [Int] = WidgetSky.channels(a)
            let y: [Int] = WidgetSky.channels(b)
            var hex = "#"
            for i in 0..<3 {
                let from = Double(x[i])
                let to = Double(y[i])
                let value: Double = from + (to - from) * t
                let byte: Int = max(0, min(255, Int(value.rounded())))
                hex += String(format: "%02x", byte)
            }
            return hex
        }
        return f <= 0.6 ? mix(sky.top, sky.mid, f / 0.6) : mix(sky.mid, sky.horizon, (f - 0.6) / 0.4)
    }

    /** Worst contrast of one text colour against the gradient it sits on. */
    private func worst(_ text: String, _ sky: SkyState) -> Double {
        var lowest = Double.infinity
        for i in 0...32 {
            lowest = min(lowest, contrast(text, painted(sky, Double(i) / 32)))
        }
        return lowest
    }

    func testKeepsTextReadableFromDuskToFajr() throws {
        let payload = Fixture.payload()
        // 15 January 2026, London: Maghrib at 16:24Z, the next Fajr at 06:21Z.
        // Judging only the gradient's stops left black text below AA in the
        // last hour before sunset, because sRGB's middle is darker.
        let maghrib = payload.days[0].sky[7]
        let nextFajr = payload.days[1].sky[1]
        var lowest = Double.infinity
        var minute = -30
        while true {
            let millis: Int64 = maghrib + Int64(minute) * 60_000
            if millis >= nextFajr { break }
            let at = Date(timeIntervalSince1970: Double(millis) / 1000)
            let sky = try XCTUnwrap(payload.skyAt(at))
            let white = worst("#ffffff", sky)
            let black = worst("#000000", sky)
            XCTAssertEqual(sky.lightText, white >= black, "minute \(minute) tone")
            lowest = min(lowest, max(white, black))
            XCTAssertGreaterThanOrEqual(lowest, 4.5, "minute \(minute) contrast")
            minute += 5
        }
        XCTAssertGreaterThanOrEqual(lowest, 4.5)
        let atMaghrib = Date(timeIntervalSince1970: Double(maghrib) / 1000)
        XCTAssertTrue(try XCTUnwrap(payload.skyAt(atMaghrib)).lightText)
    }

    func testDrawsTheSameSkyAsTheAppAtEverySample() throws {
        let payload = Fixture.payload()
        let samples = try JSONDecoder().decode(
            Samples.self, from: Data(Fixture.json("sky-london-2026-01-15").utf8)
        ).samples
        XCTAssertGreaterThan(samples.count, 400)

        for expected in samples {
            let at = Date(timeIntervalSince1970: TimeInterval(expected.at) / 1000)
            let sky = try XCTUnwrap(payload.skyAt(at))
            let label = "sample at \(expected.at)"
            XCTAssertLessThanOrEqual(distance(sky.top, expected.top), 1, "\(label) top")
            XCTAssertLessThanOrEqual(distance(sky.mid, expected.mid), 1, "\(label) mid")
            XCTAssertLessThanOrEqual(distance(sky.horizon, expected.horizon), 1, "\(label) horizon")
            XCTAssertEqual(sky.lightText, expected.text == "light", "\(label) text")
            XCTAssertEqual(sky.night, expected.night, accuracy: 1e-9, "\(label) night")
            if let sun = expected.sun {
                let actual = try XCTUnwrap(sky.sun, "\(label) sun")
                XCTAssertEqual(actual.x, sun.x, accuracy: 1e-9, label)
                XCTAssertEqual(actual.y, sun.y, accuracy: 1e-9, label)
                XCTAssertLessThanOrEqual(distance(actual.colour, sun.colour), 1, label)
            } else {
                XCTAssertNil(sky.sun, "\(label) sun")
            }

            // The sun's strength, the dawn glow and Fajr's thread.
            XCTAssertEqual(sky.light.sunOn, expected.light.sunOn, accuracy: 1e-9, "\(label) sunOn")
            XCTAssertEqual(sky.light.dawn, expected.light.dawn, accuracy: 1e-9, "\(label) dawn")
            let thread = sky.light.thread
            let wanted = expected.light.thread
            XCTAssertEqual(thread.x, wanted.x, accuracy: 1e-9, "\(label) thread x")
            XCTAssertEqual(thread.hazeWidth, wanted.hazeWidth, accuracy: 1e-9, "\(label) thread hazeWidth")
            XCTAssertEqual(thread.hazeHeight, wanted.hazeHeight, accuracy: 1e-9, "\(label) thread hazeHeight")
            XCTAssertEqual(thread.haze, wanted.haze, accuracy: 1e-9, "\(label) thread haze")
            XCTAssertEqual(thread.lineWidth, wanted.lineWidth, accuracy: 1e-9, "\(label) thread lineWidth")
            XCTAssertEqual(thread.line, wanted.line, accuracy: 1e-9, "\(label) thread line")
            XCTAssertEqual(thread.rgb, wanted.rgb, "\(label) thread rgb")
        }
    }

    func testReadsEachDaysSkyFromThePayload() {
        let payload = Fixture.payload()
        XCTAssertEqual(payload.skyColours.count, 10)
        XCTAssertTrue(payload.days.allSatisfy { $0.sky.count == 10 })
        // The 15th's dawn point is Fajr itself.
        XCTAssertEqual(payload.days[0].sky[1], Int64(Fixture.on15th("06:20").timeIntervalSince1970 * 1000))
    }

    func testRejectsADayWithoutItsSky() {
        let json = Fixture.json("london-2026-01-15")
            .replacingOccurrences(of: "\"sky\"", with: "\"skyless\"")
        XCTAssertNil(WidgetPayload.parse(json))
    }

    func testSkyColoursTheTextBlackByDayAndWhiteAtNight() {
        let day = WidgetColors(
            settings: WidgetSettings(palette: .sky), systemScheme: .light,
            sky: Fixture.payload().skyAt(Fixture.onePM)
        )
        XCTAssertEqual(day.primary, .black)
        XCTAssertEqual(day.secondary, .black)
        XCTAssertNotNil(day.sky)

        let night = WidgetColors(
            settings: WidgetSettings(palette: .sky), systemScheme: .light,
            sky: Fixture.payload().skyAt(Fixture.afterIsha)
        )
        XCTAssertEqual(night.primary, .white)
    }

    func testOtherPalettesIgnoreTheSky() {
        let colors = WidgetColors(
            settings: WidgetSettings(palette: .light), systemScheme: .light,
            sky: Fixture.payload().skyAt(Fixture.onePM)
        )
        XCTAssertNil(colors.sky)
        XCTAssertEqual(colors.background, .white)
    }
}

// The same tests in zones far from London. Nothing on the native side should
// do calendar arithmetic, and these are what would catch it if it started
// to, as test:zones does for the TypeScript (useTimeZone, Support.swift).
final class WidgetPayloadTestsInAuckland: WidgetPayloadTests {
    override func setUp() {
        super.setUp()
        useTimeZone("Pacific/Auckland", for: self)
    }
}

final class WidgetPayloadTestsInLosAngeles: WidgetPayloadTests {
    override func setUp() {
        super.setUp()
        useTimeZone("America/Los_Angeles", for: self)
    }
}

final class WidgetPayloadTestsInDubai: WidgetPayloadTests {
    override func setUp() {
        super.setUp()
        useTimeZone("Asia/Dubai", for: self)
    }
}
