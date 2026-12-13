import XCTest

/**
 * The timeline: which entries WidgetKit is given, what each says, and when
 * it is told to ask again. This is where the widget's behaviour over a day -
 * and over days without the app being opened - is decided.
 */
class PrayerTimelineTests: XCTestCase {

    /** The Gregorian date alone, which most of these tests follow over a day. */
    private static let gregorian = WidgetSettings(calendar: .gregorian)

    private func build(at now: Date, _ settings: WidgetSettings = gregorian,
                       payload: WidgetPayload? = Fixture.payload()) -> ([PrayerEntry], PrayerTimeline.Reload) {
        let result = PrayerTimeline.build(payload: payload, now: now, settings: settings)
        return (result.entries, result.reload)
    }

    private func times(_ entry: PrayerEntry, file: StaticString = #filePath, line: UInt = #line) -> PrayerEntry.Times? {
        guard case .times(let times) = entry.content else {
            XCTFail("expected times, got \(entry.content)", file: file, line: line)
            return nil
        }
        return times
    }

    func testStartsNowWithTheNextPrayer() throws {
        let (entries, _) = build(at: Fixture.onePM)
        XCTAssertEqual(entries[0].date, Fixture.onePM)
        let first = try XCTUnwrap(times(entries[0]))
        XCTAssertEqual(first.nextName, "Asr")
        XCTAssertEqual(first.nextTime, "14:02")
        XCTAssertEqual(first.nextIndex, 3)
        XCTAssertEqual(first.nextAt, Fixture.on15th("14:02"))
        XCTAssertEqual(first.location, "London")
        XCTAssertEqual(first.dateLabel, Fixture.date)
        XCTAssertEqual(first.prayers.map(\.time), Fixture.times)
    }

    func testHasAnEntryAtEachPrayerAfterThat() throws {
        let (entries, _) = build(at: Fixture.onePM)
        XCTAssertEqual(entries[1].date, Fixture.on15th("14:02"))
        XCTAssertEqual(try XCTUnwrap(times(entries[1])).nextName, "Maghrib")
        XCTAssertEqual(entries[2].date, Fixture.on15th("16:24"))
        XCTAssertEqual(try XCTUnwrap(times(entries[2])).nextName, "Isha")
    }

    func testShowsTheEveningWithFajrLastBetweenIshaAndFajr() throws {
        // The same row before and after midnight: the evening's passed times,
        // the coming Fajr last and highlighted. The date is the reader's own,
        // as on the day card: the evening's, then the new day's from midnight.
        for (now, date) in [(Fixture.afterIsha, Fixture.date), (Fixture.afterMidnight, Fixture.tomorrowDate)] {
            let (entries, _) = build(at: now)
            let first = try XCTUnwrap(times(entries[0]))
            XCTAssertEqual(first.nextName, "Fajr")
            XCTAssertEqual(first.dateLabel, date)
            XCTAssertEqual(first.prayers.map(\.time), Fixture.nightTimes)
            XCTAssertEqual(first.nextIndex, 5)
        }
    }

    func testTurnsTheNightsDateOverAtMidnight() throws {
        // One entry at Isha's end and another at midnight, both counting down
        // to Fajr, so the date changes when the card's does - in every mode.
        let midnight = Fixture.on15th("00:00").addingTimeInterval(24 * 3600)
        for settings in [
            WidgetSettings(calendar: .gregorian),
            WidgetSettings(countdown: .minutes, calendar: .gregorian),
            WidgetSettings(palette: .sky, calendar: .gregorian),
        ] {
            // Half an hour before: the minutes mode's cap is well short of
            // the six hours from Isha.
            let (entries, _) = build(at: midnight.addingTimeInterval(-1800.5), settings)
            let before = try XCTUnwrap(entries.last { $0.date < midnight })
            let after = try XCTUnwrap(entries.first { $0.date >= midnight })
            XCTAssertEqual(after.date, midnight, "\(settings)")
            XCTAssertEqual(try XCTUnwrap(times(before)).dateLabel, Fixture.date)
            XCTAssertEqual(try XCTUnwrap(times(after)).dateLabel, Fixture.tomorrowDate)
            XCTAssertEqual(try XCTUnwrap(times(after)).nextName, "Fajr")
        }
    }

    func testShowsTheNewDayAtFajr() throws {
        let (entries, _) = build(at: Fixture.on16thFajr)
        let first = try XCTUnwrap(times(entries[0]))
        XCTAssertEqual(first.nextName, "Shuruq")
        XCTAssertEqual(first.dateLabel, Fixture.tomorrowDate)
        XCTAssertEqual(first.prayers.map(\.time), Fixture.tomorrowTimes)
        XCTAssertEqual(first.nextIndex, 1)
    }

    // MARK: The Hijri date (MEL-394)

    func testShowsTheHijriDateAloneByDefault() throws {
        let first = try XCTUnwrap(times(build(at: Fixture.onePM, WidgetSettings()).0[0]))
        XCTAssertEqual(first.dateLabel, Fixture.hijri)
        XCTAssertNil(first.otherDate)
        XCTAssertEqual(first.hijriLabel, Fixture.hijri)
    }

    func testShowsANoticeBetweenItsBoundsAndRedrawsAtBoth() throws {
        let from = Int64(Fixture.onePM.addingTimeInterval(30 * 60).timeIntervalSince1970 * 1000)
        let to = Int64(Fixture.threePM.timeIntervalSince1970 * 1000)
        let payload = Fixture.noticed("Eid tomorrow? ›", kind: "ask", from: from, to: to)
        let during = PrayerTimeline.build(
            payload: payload, now: Date(timeIntervalSince1970: TimeInterval(from) / 1000 + 1),
            settings: WidgetSettings()
        ).entries[0]
        XCTAssertEqual(try XCTUnwrap(times(during)).dateLabel, "Eid tomorrow? ›")
        let before = try XCTUnwrap(times(build(at: Fixture.onePM, payload: payload).0[0]))
        XCTAssertNotEqual(before.dateLabel, "Eid tomorrow? ›")
        let built = build(at: Fixture.onePM, payload: payload).0
        XCTAssertTrue(built.contains { abs($0.date.timeIntervalSince1970 - TimeInterval(from) / 1000) < 1 })
        XCTAssertTrue(built.contains { abs($0.date.timeIntervalSince1970 - TimeInterval(to) / 1000) < 1 })

        let greeting = Fixture.noticed("Eid Mubarak", kind: "greeting", from: from, to: to)
        let greeted = try XCTUnwrap(times(build(
            at: Date(timeIntervalSince1970: TimeInterval(from) / 1000 + 1), payload: greeting
        ).0[0]))
        XCTAssertEqual(greeted.dateLabel, "☾ Eid Mubarak")
        XCTAssertNil(greeted.askSlot)
    }

    func testTurnsTheHijriDateAtMaghrib() throws {
        let both = WidgetSettings(calendar: .both)
        let (entries, _) = build(at: Fixture.onePM, both)
        let maghrib = try XCTUnwrap(entries.first { $0.date == Fixture.on15th("16:24") })
        XCTAssertEqual(try XCTUnwrap(times(maghrib)).otherDate, Fixture.hijriAfterMaghrib)
        // The night keeps it, past the Gregorian date's midnight.
        let night = try XCTUnwrap(times(build(at: Fixture.afterMidnight, both).0[0]))
        XCTAssertEqual(night.dateLabel, Fixture.tomorrowDate)
        XCTAssertEqual(night.otherDate, Fixture.hijriAfterMaghrib)
    }

    func testFollowsTheCalendarChoice() throws {
        func dates(_ calendar: WidgetSettings.DateCalendar, _ app: DateOrder) throws -> [String?] {
            let entry = PrayerTimeline.build(
                payload: Fixture.payload(appDates: app), now: Fixture.onePM,
                settings: WidgetSettings(calendar: calendar)
            ).entries[0]
            let t = try XCTUnwrap(times(entry))
            return [t.dateLabel, t.otherDate, t.hijriLabel]
        }
        let gregorianFirst: [String?] = [Fixture.date, Fixture.hijri, Fixture.hijri]
        // Hijri first keeps the weekday on the Gregorian line.
        let hijriFirst: [String?] = [Fixture.hijri, Fixture.date, Fixture.hijri]
        XCTAssertEqual(try dates(.app, .gregorianFirst), gregorianFirst)
        XCTAssertEqual(try dates(.app, .hijriFirst), hijriFirst)
        XCTAssertEqual(try dates(.app, .gregorian), [Fixture.date, nil, nil])
        XCTAssertEqual(try dates(.gregorian, .hijriFirst), [Fixture.date, nil, nil])
        XCTAssertEqual(try dates(.hijri, .gregorian), [Fixture.hijri, nil, Fixture.hijri])
        XCTAssertEqual(try dates(.both, .gregorian), gregorianFirst)
        XCTAssertEqual(try dates(.both, .hijriFirst), hijriFirst)
    }

    func testShowsTheGregorianDateAloneFromAnOlderPayload() throws {
        let older = Fixture.json("london-2026-01-15").replacingOccurrences(
            of: "\"version\": \(WidgetPayload.supportedVersion)",
            with: "\"version\": \(WidgetPayload.seaVersion)"
        )
        let payload = try XCTUnwrap(WidgetPayload.parse(older))
        let first = try XCTUnwrap(times(build(at: Fixture.onePM, WidgetSettings(calendar: .hijri),
                                              payload: payload).0[0]))
        XCTAssertEqual(first.dateLabel, Fixture.dateLabel)
        XCTAssertNil(first.otherDate)
        XCTAssertNil(first.hijriLabel)
    }

    func testAsksToBeOpenedWhenTheWrittenTimesRunOut() {
        let payload = Fixture.payload()
        let (entries, reload) = build(at: Fixture.onePM, payload: payload)
        XCTAssertEqual(entries.last?.content, PrayerEntry.Content.empty)
        XCTAssertEqual(entries.last?.date, payload.upcoming.last?.date)
        XCTAssertEqual(reload, .never)
    }

    func testHasNothingToShowWithoutAPayload() {
        let (entries, reload) = build(at: Fixture.onePM, payload: nil)
        XCTAssertEqual(entries.map(\.content), [.empty])
        XCTAssertEqual(reload, .never)

        let (late, _) = build(at: Fixture.on15th("23:59").addingTimeInterval(3 * 86_400))
        XCTAssertEqual(late.map(\.content), [.empty])
    }

    func testCarriesTheWidgetsSettingsIntoEveryEntry() {
        let settings = WidgetSettings(palette: .dark, accent: .amber, countdown: .time,
                                      showLocation: false, showDate: false)
        let (entries, _) = build(at: Fixture.onePM, settings)
        XCTAssertTrue(entries.allSatisfy { $0.settings == settings })
    }

    func testStopsAtTheCapAndAsksForMore() {
        let (entries, reload) = PrayerTimeline.build(
            payload: Fixture.payload(), now: Fixture.onePM,
            settings: WidgetSettings(countdown: .minutes)
        )
        XCTAssertEqual(entries.count, PrayerTimeline.maxMinuteEntries)
        XCTAssertEqual(reload, .atEnd)
    }

    func testTheMinutesCountdownHasAnEntryEachMinute() throws {
        let (entries, _) = build(at: Fixture.onePM, WidgetSettings(countdown: .minutes))
        // 12:59:59.5 to Asr at 14:02 is 62 minutes and a half second: 62,
        // rounded down as the seconds countdown's 1:02:00 is. Then 61 from
        // 13:00 exactly, 60 from 13:01, and so on down to 0.
        let lefts = try entries.prefix(64).map { try XCTUnwrap(times($0)).minutesLeft }
        XCTAssertEqual(Array(lefts.prefix(3)), [62, 61, 60])
        XCTAssertEqual(entries[1].date, Fixture.on15th("13:00"))
        XCTAssertEqual(entries[2].date, Fixture.on15th("13:01"))
        // The last minute before Asr reads 0, and the next entry is Maghrib's.
        XCTAssertEqual(entries[62].date, Fixture.on15th("14:01"))
        XCTAssertEqual(try XCTUnwrap(times(entries[62])).minutesLeft, 0)
        XCTAssertEqual(entries[63].date, Fixture.on15th("14:02"))
        XCTAssertEqual(try XCTUnwrap(times(entries[63])).nextName, "Maghrib")
    }

    // MARK: The minutes countdown on Sea

    private static let seaMinutes = WidgetSettings(palette: .sky, countdown: .minutes)

    func testAMinuteOnSeaShowsTheSkyOfItsStep() throws {
        // A sky a minute was a picture a minute (MEL-419).
        let (entries, _) = build(at: Fixture.onePM, Self.seaMinutes)
        let payload = Fixture.payload()
        func sky(at clock: String) throws -> SkyState? {
            try XCTUnwrap(entries.first { $0.date == Fixture.on15th(clock) }, clock).sky
        }
        for (minute, step) in [
            ("13:00", "13:00"), ("13:14", "13:00"), ("13:15", "13:15"), ("14:01", "14:00"),
            // Asr's own, as on the seconds countdown, then the next quarter.
            ("14:02", "14:02"), ("14:14", "14:02"), ("14:15", "14:15"),
        ] {
            XCTAssertEqual(try sky(at: minute), payload.skyState(at: Fixture.on15th(step)), minute)
        }
    }

    func testTheSinkingDiscStillMovesEachMinuteOnTheMinutesCountdown() throws {
        let (entries, _) = build(at: Fixture.threePM, Self.seaMinutes)
        let payload = Fixture.payload()
        for clock in ["16:19", "16:20", "16:21", "16:22", "16:23", "16:24"] {
            let at = Fixture.on15th(clock)
            XCTAssertEqual(entries.first { $0.date == at }?.sky, payload.skyState(at: at), clock)
        }
    }

    func testTheSunsStepsAlwaysMoveOnWhateverTheSinksLength() throws {
        // In seconds, 83 / 5 rounded back to the step it was given, and the
        // minutes countdown waited on it for ever.
        for seconds in 1...600 {
            var payload = Fixture.payload()
            payload.sunSink = WidgetSunSink(seconds: Double(seconds), ease: .plunge)
            var at = Fixture.on15th("00:01")
            var steps = 0
            while let next = payload.sunStep(after: at), steps < 100 {
                guard next > at else { return XCTFail("\(seconds)s stuck at \(at)") }
                at = next
                steps += 1
            }
            XCTAssertLessThan(steps, 100, "\(seconds)s")
        }
        var payload = Fixture.payload()
        payload.sunSink = WidgetSunSink(seconds: 83, ease: .plunge)
        let (entries, _) = build(at: Fixture.threePM, Self.seaMinutes, payload: payload)
        XCTAssertEqual(entries.count, PrayerTimeline.maxMinuteEntries)
    }

    func testThePaintedSkyKeepsAnEntrysOwnSkyOnTheMinutesCountdown() {
        let payload = Fixture.payload(painted: true)
        let (entries, _) = build(at: Fixture.onePM, Self.seaMinutes, payload: payload)
        for entry in entries.prefix(30) {
            XCTAssertEqual(entry.sky, payload.skyState(at: entry.date))
        }
        XCTAssertEqual(SeaPainter.entriesThatFit(entries, size: CGSize(width: 378, height: 394), scale: 3),
                       PrayerTimeline.maxMinuteEntries)
    }

    /**
     * A whole day of reloads, each asked for when the last timeline ran out:
     * iOS allows a widget about 40 to 70, and past that it stops answering
     * and the minutes stand still. At 3x on the biggest phone.
     */
    func testSeaReloadsWellWithinADaysBudget() throws {
        let payload = Fixture.payload()
        func reloads(_ settings: WidgetSettings, _ size: CGSize) -> (count: Int, shortest: TimeInterval) {
            var now = Fixture.on15th("00:00")
            let end = now.addingTimeInterval(86_400)
            var count = 0
            var shortest = TimeInterval.infinity
            while now < end, count < 500 {
                let all = PrayerTimeline.build(payload: payload, now: now, settings: settings).entries
                let fits = SeaPainter.entriesThatFit(all, size: size, scale: 3)
                let last = all[fits - 1].date
                shortest = min(shortest, last.timeIntervalSince(now))
                guard last > now else { break }
                now = last
                count += 1
            }
            return (count, shortest)
        }
        let sizes: [(String, CGSize, Int, Double)] = [
            ("small", CGSize(width: 177, height: 177), 9, 170),
            ("medium", CGSize(width: 378, height: 177), 12, 80),
            // Shortest over sunset, whose sink is a picture a minute.
            ("large", CGSize(width: 378, height: 394), 25, 20),
        ]
        for (name, size, most, minutes) in sizes {
            let day = reloads(Self.seaMinutes, size)
            XCTAssertLessThanOrEqual(day.count, most, name)
            XCTAssertGreaterThanOrEqual(day.shortest, minutes * 60, name)
            let seconds = reloads(WidgetSettings(palette: .sky), size)
            XCTAssertLessThanOrEqual(seconds.count, most, name)
            XCTAssertGreaterThanOrEqual(seconds.shortest, minutes * 60, name)
        }
    }

    // MARK: The Sky palette

    func testTheSkyMovesOnEveryQuarterOfAnHour() throws {
        let (entries, _) = build(at: Fixture.onePM, WidgetSettings(palette: .sky))
        // 12:59:59.5, then each quarter until Asr at 14:02, which starts its own.
        XCTAssertEqual(
            entries.prefix(7).map(\.date),
            [Fixture.onePM, Fixture.on15th("13:00"), Fixture.on15th("13:15"),
             Fixture.on15th("13:30"), Fixture.on15th("13:45"), Fixture.on15th("14:00"),
             Fixture.on15th("14:02")]
        )
        XCTAssertEqual(try XCTUnwrap(times(entries[5])).nextName, "Asr")
        XCTAssertEqual(try XCTUnwrap(times(entries[6])).nextName, "Maghrib")
    }

    func testEachSkyEntryCarriesItsOwnSky() throws {
        let (entries, _) = build(at: Fixture.onePM, WidgetSettings(palette: .sky))
        let payload = Fixture.payload()
        for entry in entries.prefix(20) {
            // The fixture's settings are Sea (the default), so each entry
            // carries Sea's real sky, not the painted one.
            XCTAssertEqual(entry.sky, payload.skyState(at: entry.date))
        }
        XCTAssertNotEqual(entries[0].sky, entries[19].sky)
    }

    func testSeasDiscHasAnEntryAMinuteAsItSinks() {
        // The fixture is Sea with the default sink, five minutes before
        // Maghrib at 16:24: an entry each minute of it (MEL-405).
        let (entries, _) = build(at: Fixture.onePM, WidgetSettings(palette: .sky))
        let dates = entries.map(\.date)
        for time in ["16:15", "16:19", "16:20", "16:21", "16:22", "16:23", "16:24"] {
            XCTAssertTrue(dates.contains(Fixture.on15th(time)), time)
        }
        XCTAssertFalse(dates.contains(Fixture.on15th("16:18")))
        // After Maghrib, back to the quarters.
        XCTAssertFalse(dates.contains(Fixture.on15th("16:25")))
        XCTAssertTrue(dates.contains(Fixture.on15th("16:30")))
    }

    func testOtherPalettesCarryNoSkyAndNoExtraEntries() {
        let (entries, _) = build(at: Fixture.onePM, WidgetSettings(palette: .light))
        XCTAssertTrue(entries.allSatisfy { $0.sky == nil })
        XCTAssertEqual(entries[1].date, Fixture.on15th("14:02"))
    }

    func testTheSkyStopsAtTheCapAndAsksForMore() {
        let (entries, reload) = build(at: Fixture.onePM, WidgetSettings(palette: .sky))
        XCTAssertEqual(entries.count, PrayerTimeline.maxEntries)
        XCTAssertEqual(reload, .atEnd)
    }

    func testMinutesTextReadsNaturally() {
        XCTAssertEqual(minutesText(61), "1h 1m")
        XCTAssertEqual(minutesText(60), "1h 0m")
        XCTAssertEqual(minutesText(59), "59 min")
        XCTAssertEqual(minutesText(1), "1 min")
        XCTAssertEqual(minutesText(0), "<1 min")
    }
}

// The same tests in zones far from London. Nothing on the native side should
// do calendar arithmetic, and these are what would catch it if it started
// to, as test:zones does for the TypeScript (useTimeZone, Support.swift).
final class PrayerTimelineTestsInAuckland: PrayerTimelineTests {
    override func setUp() {
        super.setUp()
        useTimeZone("Pacific/Auckland", for: self)
    }
}

final class PrayerTimelineTestsInLosAngeles: PrayerTimelineTests {
    override func setUp() {
        super.setUp()
        useTimeZone("America/Los_Angeles", for: self)
    }
}

final class PrayerTimelineTestsInDubai: PrayerTimelineTests {
    override func setUp() {
        super.setUp()
        useTimeZone("Asia/Dubai", for: self)
    }
}
