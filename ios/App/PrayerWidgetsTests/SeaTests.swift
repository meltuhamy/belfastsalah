import WidgetKit
import XCTest

/**
 * The Sea widgets' model, held to TypeScript's.
 *
 * RealSky repeats src/lib/realSky.ts. The fixtures in fixtures/real-sky are
 * written by the real model (realSky.fixture.test.ts) with every ten minutes
 * of a day, and every minute through dawn and the hour after Shuruq. Android's
 * WidgetRealSkyTest reads the same files; if either port drifts from the
 * model, this fails.
 */
final class SeaTests: XCTestCase {

    /// The repository's fixtures, found from this file's own place in it.
    private static let fixtures = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent() // PrayerWidgetsTests
        .deletingLastPathComponent() // App
        .deletingLastPathComponent() // ios
        .deletingLastPathComponent() // the repository
        .appendingPathComponent("fixtures/real-sky")

    private static let files = [
        "istanbul-2026-11-27.json",
        "london-2026-01-15.json",
        "london-2026-06-21.json",
    ]

    private func fixture(_ name: String) throws -> [String: Any] {
        let data = try Data(contentsOf: Self.fixtures.appendingPathComponent(name))
        return try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    private func times(_ json: [String: Any]) throws -> SkyTimes {
        let times = try XCTUnwrap(json["times"] as? [String: Any])
        func value(_ key: String) throws -> Int64 {
            Int64(try XCTUnwrap(times[key] as? NSNumber).int64Value)
        }
        return SkyTimes(
            prevIsha: try value("prevIsha"),
            fajr: try value("fajr"),
            shuruq: try value("shuruq"),
            duhr: try value("duhr"),
            asr: try value("asr"),
            maghrib: try value("maghrib"),
            isha: try value("isha"),
            nextFajr: try value("nextFajr")
        )
    }

    private func place(_ json: [String: Any]) throws -> Place {
        let place = try XCTUnwrap(json["place"] as? [String: Any])
        return Place(
            lat: try XCTUnwrap(place["lat"] as? NSNumber).doubleValue,
            lon: try XCTUnwrap(place["lon"] as? NSNumber).doubleValue
        )
    }

    private func columns(_ json: [String: Any]) throws -> [Double] {
        try XCTUnwrap(json["columns"] as? [NSNumber]).map(\.doubleValue)
    }

    func testDrawsTheSameSkyAsTheAppAtEverySample() throws {
        for file in Self.files {
            let json = try fixture(file)
            let times = try times(json)
            let place = try place(json)
            let columns = try columns(json)
            let samples = try XCTUnwrap(json["samples"] as? [[String: Any]])
            XCTAssertGreaterThan(samples.count, 200, "\(file) has samples")

            for sample in samples {
                let at = try XCTUnwrap(sample["t"] as? NSNumber).doubleValue
                let moment = RealSky.skyMoment(at, times, place, columns)
                let label = "\(file) sample at \(at)"

                XCTAssertEqual(try expected(sample, "el"), moment.sun.el, accuracy: 1e-4, label + " el")
                XCTAssertEqual(try expected(sample, "discEl"), moment.sun.discEl, accuracy: 1e-4, label + " discEl")
                XCTAssertEqual(try expected(sample, "az"), moment.sun.az, accuracy: 1e-4, label + " az")
                XCTAssertEqual(try expected(sample, "trueEl"), moment.sun.trueEl, accuracy: 1e-4, label + " trueEl")
                XCTAssertEqual(try expected(sample, "bearing"), moment.bearing, accuracy: 1e-4, label + " bearing")
                XCTAssertEqual(try expected(sample, "exposure"), moment.exposure, accuracy: 1e-6, label + " exposure")
                XCTAssertEqual(try expected(sample, "fajrAge"), moment.fajrAge, accuracy: 1e-6, label + " fajrAge")
                XCTAssertEqual(try expected(sample, "dusk"), moment.dusk, accuracy: 1e-6, label + " dusk")
                XCTAssertEqual(try expected(sample, "stars"), moment.stars, accuracy: 1e-6, label + " stars")
            }
        }
    }

    private func expected(_ sample: [String: Any], _ key: String) throws -> Double {
        try XCTUnwrap(sample[key] as? NSNumber).doubleValue
    }

    func testMeetsTheTimetablesAnchorsAndLiftsTheDiscAfterShuruq() throws {
        let json = try fixture("london-2026-01-15.json")
        let times = try times(json)
        let place = try place(json)
        let radius = RealSky.sunRadius

        XCTAssertEqual(RealSky.shownSun(Double(times.fajr), times, place).el, RealSky.fajrAngle, accuracy: 1e-6)
        XCTAssertEqual(RealSky.shownSun(Double(times.shuruq), times, place).el, -radius, accuracy: 1e-6)
        XCTAssertEqual(RealSky.shownSun(Double(times.maghrib), times, place).el, -radius, accuracy: 1e-6)
        XCTAssertEqual(RealSky.shownSun(Double(times.isha), times, place).el, RealSky.ishaAngle, accuracy: 1e-6)

        let lifted = RealSky.shownSun(Double(times.shuruq) + 60_000, times, place)
        XCTAssertEqual(lifted.discEl - lifted.el, 2 * radius + 1, accuracy: 1e-6)
        // The disc is lifted, the light is not: the sky is lit from the
        // unlifted sun.
        let above = RealSky.shownSun(Double(times.shuruq) + 60_001, times, place)
        XCTAssertGreaterThan(above.discEl, above.el)
    }

    func testKeepsTheDiscUnderItsCeilingAsTheAppDoes() throws {
        let json = try fixture("ceiling.json")
        XCTAssertEqual(try expected(json, "share"), RealSky.sunCeiling, accuracy: 1e-9)
        let samples = try XCTUnwrap(json["samples"] as? [[String: Any]])
        XCTAssertFalse(samples.isEmpty)
        for sample in samples {
            let discEl = try expected(sample, "discEl")
            let radius = try expected(sample, "radius")
            let ceiling = try expected(sample, "ceiling")
            XCTAssertEqual(
                RealSky.underCeiling(discEl, radius: radius, ceiling: ceiling),
                try expected(sample, "shown"), accuracy: 1e-5,
                "disc at \(discEl), radius \(radius), ceiling \(ceiling)"
            )
        }
    }

    func testPlacesTheSinkingAndRisingDiscAsTheAppDoes() throws {
        let json = try fixture("sink.json")
        let times = try times(json)
        let samples = try XCTUnwrap(json["samples"] as? [[String: Any]])
        XCTAssertFalse(samples.isEmpty)
        for sample in samples {
            let ease = try XCTUnwrap(WidgetSunSink.Ease(rawValue: try XCTUnwrap(sample["ease"] as? String)))
            let sink = WidgetSunSink(seconds: try expected(sample, "seconds"), ease: ease).checked
            let t = try expected(sample, "t")
            let radius = try expected(sample, "radius")
            XCTAssertEqual(
                RealSky.discElFor(t, times, el: 0, radius: radius, sink: sink),
                try expected(sample, "discEl"), accuracy: 1e-5,
                "\(ease) over \(sink?.seconds ?? 0)s, radius \(radius), at \(t)"
            )
        }
    }

    func testAWidgetsMiddaySunStaysInItsSkyAndItsGlowFollowsTheDisc() throws {
        let json = try fixture("london-2026-06-21.json")
        let times = try times(json)
        let place = try place(json)
        let columns = RealSky.layoutColumns()
        let moment = RealSky.skyMoment(Double(times.duhr), times, place, columns)
        // The medium widget's sky: 0.66 of a 155pt-tall, 338pt-wide box.
        let sky = 155 * (1 - SeaPainter.horizon(for: .systemMedium))
        let boxed = RealSky.inBox(moment, width: 338, skyHeight: sky)
        let skyDegrees = sky * RealSky.degreesPerPixel(338, sky)
        XCTAssertGreaterThan(moment.sun.discEl, 50)
        XCTAssertLessThan(boxed.sun.discEl + boxed.sunRadius, skyDegrees)
        XCTAssertEqual(boxed.sun.el, moment.sun.el, accuracy: 1e-9)
        XCTAssertEqual(boxed.squeeze, boxed.sun.discEl - moment.sun.discEl, accuracy: 1e-9)

        let dawn = RealSky.skyMoment(Double(times.shuruq), times, place, columns)
        XCTAssertEqual(RealSky.inBox(dawn, width: 338, skyHeight: sky).sun.discEl, dawn.sun.discEl, accuracy: 1e-9)
    }

    func testReadsTheNightsEndsFromTheNeighbouringDays() {
        let days: [[Int64]] = [
            [0, 0, 0, 0, 0, 0, 0, 0, 111],
            [0, 222, 0, 0, 0, 0, 0, 0, 333],
            [0, 444, 0, 0, 0, 0, 0, 0, 0],
        ]
        let times = RealSky.skyTimesFor(days, index: 1)
        XCTAssertEqual(times?.prevIsha, 111)
        XCTAssertEqual(times?.fajr, 222)
        XCTAssertEqual(times?.isha, 333)
        XCTAssertEqual(times?.nextFajr, 444)
    }

    func testBeforeFajrTheNightsEndsComeFromTheCalendarDays() throws {
        // The fixture was written before the 15th's Fajr, so that Fajr points
        // at a night row after the calendar days (MEL-373), which repeats the
        // 15th's sky points. The night before it ends at the 14th's Isha - no
        // later than Fajr - not at the Isha of whichever row came before it.
        let payload = Fixture.payload()
        let dawn = try XCTUnwrap(ISO8601DateFormatter().date(from: "2026-01-15T06:00:00Z"))
        let times = try XCTUnwrap(payload.seaAt(dawn)).times
        XCTAssertEqual(times.fajr, payload.days[0].sky[1])
        XCTAssertLessThan(times.prevIsha, times.fajr)
        XCTAssertEqual(times.nextFajr, payload.days[1].sky[1])
        XCTAssertEqual(WidgetPayload.calendarSky(payload.days.map(\.sky)).count, 2)
    }

    func testPutsTheSunOverEachPrayersDotAtItsTime() throws {
        let json = try fixture("london-2026-01-15.json")
        let times = try times(json)
        let place = try place(json)
        let columns = try columns(json)

        for (index, at) in RealSky.prayerInstants(times).enumerated() {
            let bearing = RealSky.viewBearing(at, times, place, columns)
            let sun = RealSky.sunPosition(at, place)
            let point = RealSky.onCard(sun.el, sun.az, bearing, 380, 252, 90)
            XCTAssertEqual(point.x / 380, columns[index], accuracy: 1e-4, "prayer \(index)")
        }
    }

    func testPaintsAPictureAndReadsTheWordsAgainstIt() throws {
        let json = try fixture("london-2026-01-15.json")
        let times = try times(json)
        let place = try place(json)
        // Noon, when the sky is at its brightest.
        let scene = SeaScene(
            at: times.duhr,
            moment: RealSky.skyMoment(Double(times.duhr), times, place, RealSky.layoutColumns()),
            times: times,
            place: place
        )
        let picture = SeaPainter.picture(for: scene, size: CGSize(width: 338, height: 158), family: .systemMedium)
        XCTAssertNotNil(picture)

        let tone = SeaPainter.toneState(scene)
        XCTAssertEqual(tone.sea, scene)
        XCTAssertNotEqual(tone.top, tone.horizon)
    }

    /** "Match the app": the sky on Sea, the phone's colours otherwise; other choices kept. */
    func testMatchTheAppFollowsTheTheme() {
        let app = WidgetSettings(palette: .app)
        XCTAssertEqual(app.resolved(for: Fixture.payload()).palette, .sky)
        XCTAssertEqual(app.resolved(for: Fixture.payload(painted: true)).palette, .system)
        XCTAssertEqual(app.resolved(for: nil).palette, .system)
        XCTAssertEqual(WidgetSettings(palette: .dark).resolved(for: Fixture.payload()).palette, .dark)
        XCTAssertEqual(BackgroundOption.app.palette, .app)
    }

    // MARK: The text rule (SeaText), held to text.json

    private func tone(_ name: String) -> SeaText.Tone { name == "white" ? .white : .black }

    private func number(_ any: Any?) throws -> Double { try XCTUnwrap(any as? NSNumber).doubleValue }

    func testTextRuleConstants() throws {
        let json = try fixture("text.json")
        XCTAssertEqual(try number(json["giveCap"]), SeaText.giveCap)
        XCTAssertEqual(try number(json["choose"]), SeaText.chooseGive, accuracy: 1e-9)
    }

    func testAPCA() throws {
        let samples = try XCTUnwrap(try fixture("text.json")["apca"] as? [[String: Any]])
        for s in samples {
            let bg = SeaText.apcaLuminance(hex: try XCTUnwrap(s["bg"] as? String))
            XCTAssertEqual(SeaText.apca(try number(s["text"]), bg), try number(s["lc"]), accuracy: 1e-4, "\(s)")
        }
    }

    func testGiveWay() throws {
        let samples = try XCTUnwrap(try fixture("text.json")["givenWay"] as? [[String: Any]])
        for s in samples {
            let got = SeaText.givenWay(
                tone(try XCTUnwrap(s["tone"] as? String)), try number(s["bg"]), try number(s["give"])
            )
            XCTAssertEqual(got, try number(s["got"]), accuracy: 1e-6, "\(s)")
        }
    }

    func testGroupsAndTheGiveTheyNeed() throws {
        let groups = try XCTUnwrap(try fixture("text.json")["groups"] as? [[String: Any]])
        for (i, g) in groups.enumerated() {
            let lums = try XCTUnwrap(g["lums"] as? [NSNumber]).map(\.doubleValue)
            for (key, give) in [("contrast", 0.0), ("chosenOn", SeaText.chooseGive)] {
                let want = try XCTUnwrap(g[key] as? [String: Any])
                let got = SeaText.contrastOn(lums, give: give)
                XCTAssertEqual(got[.black]!, try number(want["black"]), accuracy: 1e-4, "\(i) \(key)")
                XCTAssertEqual(got[.white]!, try number(want["white"]), accuracy: 1e-4, "\(i) \(key)")
            }
            let needs = try XCTUnwrap(g["give"] as? [String: Any])
            for name in ["black", "white"] {
                let got = SeaText.giveNeeded { SeaText.contrastOn(lums, give: $0)[self.tone(name)]! }
                XCTAssertEqual(got, try number(needs[name]), accuracy: 1e-6, "\(i) give \(name)")
            }
        }
    }

    func testTheStripsFade() throws {
        let samples = try XCTUnwrap(try fixture("text.json")["dim"] as? [[String: Any]])
        for s in samples {
            XCTAssertEqual(SeaText.dimFor(try number(s["lowest"])), try number(s["dim"]), "\(s)")
        }
    }

    func testTheColourChosenForTwoGroups() throws {
        let json = try fixture("text.json")
        let groups = try XCTUnwrap(json["groups"] as? [[String: Any]])
        let pairs = try XCTUnwrap(json["pairs"] as? [[String: Any]])
        for p in pairs {
            let which = try XCTUnwrap(p["groups"] as? [Int])
            let words = try which.enumerated().map { k, index in
                let lums = try XCTUnwrap(groups[index]["lums"] as? [NSNumber]).map(\.doubleValue)
                return SeaText.JudgedWord(
                    contrast: SeaText.contrastOn(lums, give: SeaText.chooseGive), weight: Double(k + 1)
                )
            }
            XCTAssertEqual(SeaText.chooseTone(words, current: nil), tone(try XCTUnwrap(p["tone"] as? String)), "\(p)")
        }
    }

    /** Every group of words reads once the sky has given way, or it gave all it may. */
    func testTheSkyGivesWayUntilTheWordsRead() throws {
        let json = try fixture("london-2026-01-15.json")
        let times = try times(json)
        let place = try place(json)
        for offset in stride(from: -3 * 3_600_000, through: 15 * 3_600_000, by: 2 * 3_600_000) {
            let at = times.fajr + Int64(offset)
            let scene = SeaScene(
                at: at,
                moment: RealSky.skyMoment(Double(at), times, place, RealSky.layoutColumns()),
                times: times,
                place: place
            )
            for family in [WidgetFamily.systemSmall, .systemMedium, .systemLarge] {
                let picture = try XCTUnwrap(
                    SeaPainter.picture(for: scene, size: CGSize(width: 338, height: 158), family: family)
                )
                let cg = try XCTUnwrap(picture.image.cgImage)
                var px = [UInt8](repeating: 0, count: cg.width * cg.height * 4)
                let context = px.withUnsafeMutableBytes {
                    CGContext(data: $0.baseAddress, width: cg.width, height: cg.height, bitsPerComponent: 8,
                              bytesPerRow: cg.width * 4, space: CGColorSpaceCreateDeviceRGB(),
                              bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
                }
                px.withUnsafeMutableBytes { _ in
                    context?.draw(cg, in: CGRect(x: 0, y: 0, width: cg.width, height: cg.height))
                }
                let line = Int((1 - SeaPainter.horizon(for: family)) * Double(cg.height))
                let margin = Int(0.04 * Double(cg.height))
                let tone: SeaText.Tone = picture.lightText ? .white : .black
                let groups = [
                    (0..<(line - margin), "sky", picture.judgement.skyGive),
                    ((line + margin)..<cg.height, "sea", picture.judgement.seaGive),
                ]
                for (rows, name, give) in groups {
                    guard !rows.isEmpty else { continue }
                    let lums = SeaText.luminancesIn(px, width: cg.width, top: rows.lowerBound, bottom: rows.upperBound)
                    let got = SeaText.contrastOn(lums)[tone]!
                    // As far as the cap allows: not every group can reach it.
                    XCTAssertTrue(
                        got >= SeaText.targetContrast - 2 || give >= SeaText.giveCap,
                        "\(family) \(offset / 3_600_000)h \(name): Lc \(got), give \(give)"
                    )
                }
            }
        }
    }
}
