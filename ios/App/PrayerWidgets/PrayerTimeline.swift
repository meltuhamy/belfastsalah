import Foundation
import WidgetKit

/**
 * One moment of a widget: what it shows from `date` until the next entry.
 *
 * Plain data, so the views can be drawn - and tested - from an entry made by
 * hand, without WidgetKit running anything.
 */
struct PrayerEntry: TimelineEntry {
    let date: Date
    let settings: WidgetSettings
    let content: Content
    /**
     * Why there is nothing to show, for an empty entry: Debug builds print
     * it under "No times", so a preview screenshot says what went wrong.
     */
    var note: String? = nil
    /**
     * The sky at `date`, for the Sky palette, worked out from the payload by
     * WidgetSky - or, on Sea's minutes countdown, at the last step of the sky
     * before it (PrayerTimeline). Nil for every other palette, and for an empty entry.
     */
    var sky: SkyState? = nil

    enum Content: Equatable {
        case times(Times)
        /** Nothing usable: no payload yet, an old one, or it has run out. */
        case empty
    }

    struct Times: Equatable {
        let location: String
        /**
         * The day of the next prayer, e.g. "Thu 15 Jan" - or its Hijri date
         * when that comes first (MEL-394).
         */
        let dateLabel: String
        /** The other calendar's date, under it, when both are shown. */
        var otherDate: String? = nil
        /**
         * The Hijri date alone, "22 Jumada II", for the lock screen, which
         * has room for nothing longer; nil when the Calendar shows none.
         */
        var hijriLabel: String? = nil
        /**
         * Which date line is an ask notice's pill: "main" or "other". Nil
         * when the line is a date, or a greeting, which is just its words.
         */
        var askSlot: String? = nil
        /** That day's six, as display strings. */
        let prayers: [WidgetPrayer]
        /** Which of `prayers` is next; nil if its name is not among them. */
        let nextIndex: Int?
        let nextName: String
        let nextTime: String
        /** What the seconds countdown counts down to. */
        let nextAt: Date
        /**
         * Whole minutes left, rounded down as a timer does - so it reads
         * "1h 1m" beside the seconds countdown's "1:01:00", and 0 in the last
         * minute. Fixed per entry: that countdown is redrawn by having an
         * entry every minute.
         */
        let minutesLeft: Int
    }
}

/**
 * Turns the payload into timeline entries.
 *
 * WidgetKit draws each entry when its date arrives, whether or not anything
 * of ours is running, and asking for a fresh timeline is rationed. So rather
 * than an alarm per prayer, as on Android, the widget gets one entry per
 * prayer boundary - the payload already lists them all as `upcoming` - and
 * the system's own timer text does the ticking in between.
 *
 * The minutes countdown is the exception. iOS has no live text style that
 * leaves out seconds, so in that mode there is an entry for every minute,
 * each with its own fixed text. A timeline is capped at `maxEntries` and asks
 * for the next one when it runs out, which is a few reloads a day even then.
 * On Sea every sky is a picture, and a timeline holds few of them
 * (SeaPainter.entriesThatFit), so there a minute's entry shows the sky of the
 * last step below, not its own: with one each, a large widget asked for a
 * timeline every eight minutes, past what iOS allows in a day, and its
 * countdown froze (MEL-419).
 *
 * The Sky palette is the other: the sky moves all day, so there is an entry
 * at every quarter of an hour as well, each with its own sky - about a
 * hundred a day, so a timeline of sixty lasts about fifteen hours and it
 * reloads about twice a day. Sea's pictures cut that shorter, to about 20
 * reloads a day on a large widget. On Sea, with the sun's sink on, there is an
 * entry a minute while the disc rises after Shuruq and sinks before
 * Maghrib, about ten more a day.
 */
enum PrayerTimeline {

    enum Reload: Equatable {
        /** Ask again once the last entry's moment arrives. */
        case atEnd
        /** Nothing more to come until the app writes a new payload. */
        case never
    }

    static let maxEntries = 60
    static let maxMinuteEntries = 180

    /** How often the Sky palette's sky moves on between prayers. */
    static let skyStep: TimeInterval = 15 * 60

    /** The next quarter past, half past, or hour after `moment`. */
    static func nextSkyStep(after moment: Date) -> Date {
        let t = moment.timeIntervalSince1970
        return Date(timeIntervalSince1970: ((t / skyStep).rounded(.down) + 1) * skyStep)
    }

    /**
     * The sky's next step, or sooner while Sea's disc rises after Shuruq or
     * sinks before Maghrib (MEL-405): an entry a minute then, as the card
     * moves it.
     */
    static func nextSkyStep(after moment: Date, _ payload: WidgetPayload) -> Date {
        let quarter = nextSkyStep(after: moment)
        guard let sun = payload.sunStep(after: moment) else { return quarter }
        return min(quarter, sun)
    }

    static func build(
        payload: WidgetPayload?,
        now: Date,
        settings: WidgetSettings
    ) -> (entries: [PrayerEntry], reload: Reload) {
        let settings = settings.resolved(for: payload)
        guard let payload,
              let first = payload.upcoming.firstIndex(where: { $0.date > now })
        else {
            return ([PrayerEntry(date: now, settings: settings, content: .empty)], .never)
        }

        let limit = settings.countdown == .minutes ? maxMinuteEntries : maxEntries
        let sea = settings.palette == .sky && payload.skyStyle == .sea
        var entries: [PrayerEntry] = []
        var start = now

        for upcoming in payload.upcoming[first...] {
            guard payload.days.indices.contains(upcoming.day) else { break }
            let day = payload.days[upcoming.day]
            // A row's date turns at the reader's midnight overnight, and its
            // Hijri date at Maghrib - a prayer, so an entry already - or at
            // the place's midnight: an entry then, whatever else falls
            // between.
            let turns = day.dateTurns + payload.notices.flatMap { [$0.starts, $0.ends] }
            func turnsBetween(_ from: Date, _ to: Date) -> Date? {
                turns.filter { from < $0 && $0 < to }.min()
            }

            if settings.countdown == .minutes {
                var moment = start
                // Sea's sky is held from one step to the next, as it is on
                // the seconds countdown, so a run of minutes shares a picture.
                var skyAt = start
                while moment < upcoming.date {
                    if sea {
                        while case let step = nextSkyStep(after: skyAt, payload), step <= moment {
                            skyAt = step
                        }
                    } else {
                        skyAt = moment
                    }
                    let left = minutesLeft(from: moment, to: upcoming.date)
                    entries.append(entry(moment, settings, payload, day, upcoming, left, skyAt: skyAt))
                    if entries.count >= limit { return (entries, .atEnd) }
                    // The instant the count drops by one; at 0, the prayer.
                    let following = upcoming.date.addingTimeInterval(-Double(left) * 60)
                    if let turn = turnsBetween(moment, following) {
                        entries.append(entry(turn, settings, payload, day, upcoming,
                                             minutesLeft(from: turn, to: upcoming.date),
                                             skyAt: sea ? skyAt : turn))
                        if entries.count >= limit { return (entries, .atEnd) }
                    }
                    moment = following
                }
            } else if settings.palette == .sky {
                var moment = start
                while moment < upcoming.date {
                    let left = minutesLeft(from: moment, to: upcoming.date)
                    entries.append(entry(moment, settings, payload, day, upcoming, left))
                    if entries.count >= limit { return (entries, .atEnd) }
                    let step = nextSkyStep(after: moment, payload)
                    let following = min(step, upcoming.date)
                    if let turn = turnsBetween(moment, following) {
                        entries.append(entry(turn, settings, payload, day, upcoming,
                                             minutesLeft(from: turn, to: upcoming.date)))
                        if entries.count >= limit { return (entries, .atEnd) }
                    }
                    moment = step
                }
            } else {
                let left = minutesLeft(from: start, to: upcoming.date)
                entries.append(entry(start, settings, payload, day, upcoming, left))
                if entries.count >= limit { return (entries, .atEnd) }
                var moment = start
                while let turn = turnsBetween(moment, upcoming.date) {
                    entries.append(entry(turn, settings, payload, day, upcoming,
                                         minutesLeft(from: turn, to: upcoming.date)))
                    if entries.count >= limit { return (entries, .atEnd) }
                    moment = turn
                }
            }
            start = upcoming.date
        }

        // Past the last prayer the app wrote: ask to be opened.
        entries.append(PrayerEntry(date: start, settings: settings, content: .empty))
        return (entries, .never)
    }

    /**
     * The whole minutes that remain from `moment` until the next change -
     * one less than the rounded-up count, so that an entry made exactly on a
     * minute boundary shows what the following minute will read, not the
     * single instant of the boundary itself.
     */
    static func minutesLeft(from moment: Date, to target: Date) -> Int {
        max(0, Int((target.timeIntervalSince(moment) / 60).rounded(.up)) - 1)
    }

    private static func entry(
        _ date: Date,
        _ settings: WidgetSettings,
        _ payload: WidgetPayload,
        _ day: WidgetDay,
        _ next: WidgetUpcoming,
        _ minutesLeft: Int,
        skyAt: Date? = nil
    ) -> PrayerEntry {
        let order = settings.calendar.order(app: payload.hijriDates)
        let dates = day.dateLines(
            at: date, order, showDay: settings.showDay, showYear: settings.showYear
        )
        let notice = payload.notice(at: date)
        var main = dates.main
        var other = dates.other
        var hijri = day.hijriLabel(at: date, order)
        var askSlot: String? = nil
        if let notice {
            switch order {
            case .gregorian:
                main = notice.line
                askSlot = notice.kind == "ask" ? "main" : nil
            case .gregorianFirst:
                other = notice.line
                askSlot = notice.kind == "ask" ? "other" : nil
            case .hijriFirst, .hijri:
                main = notice.line
                if order == .hijri { other = nil }
                askSlot = notice.kind == "ask" ? "main" : nil
            }
            hijri = notice.text
        }
        return PrayerEntry(
            date: date,
            settings: settings,
            content: .times(PrayerEntry.Times(
                location: payload.locationLabel,
                dateLabel: main,
                otherDate: other,
                hijriLabel: hijri,
                askSlot: askSlot,
                prayers: day.prayers,
                nextIndex: day.prayers.firstIndex { $0.name == next.name },
                nextName: next.name,
                nextTime: next.time,
                nextAt: next.date,
                minutesLeft: minutesLeft
            )),
            sky: settings.palette == .sky ? payload.skyState(at: skyAt ?? date) : nil
        )
    }
}

extension PrayerEntry {
    /** A midday sky with the sun high, for the gallery's Sky preview. */
    static let sampleSky = SkyState(
        top: "#4f9ae4", mid: "#7dbbef", horizon: "#b9def8",
        lightText: false,
        sun: SkySun(x: 0.45, y: 0.26, colour: "#fff7dc"),
        night: 0,
        light: SkyLight(sunOn: 1, dawn: 0, thread: .none)
    )

    /**
     * What the widget gallery and placeholders show: 15 February in London,
     * Duhr next. Tests use 15 January, so none can pass on these by accident.
     */

    static func sample(settings: WidgetSettings = WidgetSettings(), date: Date = Date()) -> PrayerEntry {
        let names = ["Fajr", "Shuruq", "Duhr", "Asr", "Maghrib", "Isha"]
        let times = ["05:36", "07:13", "12:20", "14:45", "17:18", "18:48"]
        return PrayerEntry(
            date: date,
            settings: settings,
            content: .times(Times(
                location: "London",
                dateLabel: "Sun 15 Feb",
                prayers: zip(names, times).map { WidgetPrayer(name: $0, time: $1) },
                nextIndex: 2,
                nextName: "Duhr",
                nextTime: "12:20",
                nextAt: date.addingTimeInterval(2 * 3600 + 20 * 60),
                minutesLeft: 139
            )),
            sky: settings.palette == .sky ? sampleSky : nil
        )
    }
}
