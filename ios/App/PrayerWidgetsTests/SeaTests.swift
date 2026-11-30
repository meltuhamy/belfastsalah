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
        let image = SeaPainter.image(for: scene, size: CGSize(width: 338, height: 158), family: .systemMedium)
        XCTAssertNotNil(image)

        let tone = SeaPainter.toneState(scene)
        XCTAssertEqual(tone.sea, scene)
        XCTAssertNotEqual(tone.top, tone.horizon)
    }
}
