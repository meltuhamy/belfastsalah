import Foundation

/**
 * The payload the app writes, as the widgets see it.
 *
 * Deliberately dumb, like WidgetPayload.kt. Everything that could be got
 * wrong about prayer times - which day's row, which asr column, which
 * timezone - was decided in src/lib/widgetPayload.ts, where it is tested.
 * `time` values are display strings shown as they are; `at` values are UTC
 * instants used only as the countdown's target. Nothing here does date
 * arithmetic on the calendar.
 */
struct WidgetPrayer: Codable, Equatable {
    let name: String
    let time: String
}

/** `day` indexes `WidgetPayload.days`: the day this prayer belongs to. */
struct WidgetUpcoming: Codable, Equatable {
    let name: String
    /** Epoch milliseconds. */
    let at: Int64
    let time: String
    let day: Int

    var date: Date { Date(timeIntervalSince1970: TimeInterval(at) / 1000) }
}

struct WidgetDay: Codable, Equatable {
    let dateLabel: String
    let prayers: [WidgetPrayer]
    /**
     * The day's ten sky points as epoch milliseconds, in the order
     * `WidgetPayload.skyColours` lists their colours - what WidgetSky works from.
     */
    let sky: [Int64]
    /**
     * A night row's date from the reader's midnight on: the day card's date
     * overnight turns over then, so the row says `dateLabel` until `at` and
     * this after. Nil on calendar days.
     */
    var dateAfter: DateAfter? = nil
    /**
     * The row's dates in both calendars, as finished text in parts
     * (MEL-394): the first from the row's start, each after it from its
     * `from`. Empty in a payload written before them, which shows
     * `dateLabel` as it is; without Hijri parts, from an engine that cannot
     * count one, the widget shows the Gregorian date alone.
     */
    var dates: [WidgetDates] = []

    struct DateAfter: Codable, Equatable {
        let at: Int64
        let label: String

        var date: Date { Date(timeIntervalSince1970: TimeInterval(at) / 1000) }
    }

    /** The date to show at this moment. */
    func dateLabel(at moment: Date) -> String {
        if let dateAfter, moment >= dateAfter.date { return dateAfter.label }
        return dateLabel
    }

    /** The row's dates at this moment, or nil with none in the payload. */
    func dates(at moment: Date) -> WidgetDates? {
        dates.last { $0.from.map { $0 <= moment } ?? true } ?? dates.first
    }

    /**
     * The date lines to show at this moment in `order`, with the weekday and
     * years if asked for: the main one, and the other calendar's under it or
     * nil. With no Hijri date, the Gregorian date alone, whatever was chosen.
     */
    func dateLines(
        at moment: Date, _ order: DateOrder, showDay: Bool = false, showYear: Bool = false
    ) -> (main: String, other: String?) {
        guard let dates = dates(at: moment) else { return (dateLabel(at: moment), nil) }
        return dates.lines(order, showDay: showDay, showYear: showYear)
    }

    /** The Hijri date alone, for the lock screen; nil unless `order` shows it. */
    func hijriLabel(at moment: Date, _ order: DateOrder) -> String? {
        order == .gregorian ? nil : dates(at: moment)?.hijri
    }

    /** Every moment on this row at which its date changes. */
    var dateTurns: [Date] { [dateAfter?.date].compactMap { $0 } + dates.compactMap(\.from) }
}

/**
 * One stretch of a row's dates, from `from` (nil for the row's first):
 * WidgetDates in src/lib/widgetPayload.ts.
 */
struct WidgetDates: Codable, Equatable {
    /** Epoch milliseconds, as the payload writes it. */
    var fromMillis: Int64? = nil
    /** "Tue" */
    let weekday: String
    /** "1 Dec" */
    let gregorian: String
    /** "2026" */
    let gregorianYear: String
    /** "22 Jumada II", or nil from an engine without Umm al-Qura. */
    var hijri: String? = nil
    /** "1448" */
    var hijriYear: String? = nil

    var from: Date? { fromMillis.map { Date(timeIntervalSince1970: TimeInterval($0) / 1000) } }

    enum CodingKeys: String, CodingKey {
        case fromMillis = "from", weekday, gregorian, gregorianYear, hijri, hijriYear
    }

    /**
     * These dates as lines in `order`: the weekday, if shown, before the
     * first line, whichever calendar it is in, and each calendar's year
     * after its own date. Without a Hijri date, the Gregorian one alone.
     */
    func lines(_ order: DateOrder, showDay: Bool, showYear: Bool) -> (main: String, other: String?) {
        let gregorian = showYear ? "\(gregorian) \(gregorianYear)" : gregorian
        func first(_ line: String) -> String { showDay ? "\(weekday) \(line)" : line }
        guard let hijri else { return (first(gregorian), nil) }
        let hijriLine = showYear && hijriYear != nil ? "\(hijri) \(hijriYear!)" : hijri
        switch order {
        case .gregorian: return (first(gregorian), nil)
        case .gregorianFirst: return (first(gregorian), hijriLine)
        case .hijriFirst: return (first(hijriLine), gregorian)
        case .hijri: return (first(hijriLine), nil)
        }
    }
}

/**
 * Which dates a widget shows, and in which order: the app's Show dates, and
 * the Hijri date alone, which the app has no setting for.
 */
enum DateOrder: String, Codable {
    case gregorian
    case gregorianFirst = "gregorian-first"
    case hijriFirst = "hijri-first"
    case hijri
}

extension WidgetDay {
    /** A missing `sky` is an empty one: see WidgetPayload.skylessVersion. */
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        dateLabel = try c.decode(String.self, forKey: .dateLabel)
        prayers = try c.decode([WidgetPrayer].self, forKey: .prayers)
        sky = try c.decodeIfPresent([Int64].self, forKey: .sky) ?? []
        dateAfter = try c.decodeIfPresent(DateAfter.self, forKey: .dateAfter)
        dates = try c.decodeIfPresent([WidgetDates].self, forKey: .dates) ?? []
    }
}

/** Which sky the Sky palette draws, following the app's theme. */
enum WidgetSkyStyle: String, Codable {
    case sky
    case sea
}

/**
 * A stretch of the Hijri date's line replaced by an announcement (MEL-393).
 * `text` is what to read; a greeting is drawn with a crescent in front.
 */
struct WidgetNotice: Codable, Equatable {
    let from: Int64
    let to: Int64
    let text: String
    let kind: String
    var link: String? = nil

    var starts: Date { Date(timeIntervalSince1970: TimeInterval(from) / 1000) }
    var ends: Date { Date(timeIntervalSince1970: TimeInterval(to) / 1000) }

    /// The words on a home-screen date line. A greeting leads with the crescent.
    var line: String { kind == "greeting" ? "☾ \(text)" : text }
}

struct WidgetPayload: Codable, Equatable {
    /** Must match WIDGET_PAYLOAD_VERSION in src/lib/widgetPayload.ts. */
    static let supportedVersion = 7

    /**
     * The version that added the Hijri date and not yet the notices. Still
     * read: a placed widget holds it until the app is opened, with no notices.
     */
    static let datesVersion = 6

    /**
     * The version before the Hijri date: the same shape without `dates` and
     * `hijriDates`. Still read, as the Gregorian date alone, until the app is
     * next opened.
     */
    static let seaVersion = 5

    /** The version before Sea: the painted sky, with no theme or place. */
    static let precedingVersion = 4

    /**
     * The version before the sky, which is the same shape without `sky` and
     * `skyColours`. Still read, because only the app writes a payload: after
     * an upgrade every placed widget holds this one until the app is opened,
     * and refusing it left them all saying "No times". A Sky widget draws the
     * plain dark background from it, as with no times.
     */
    static let skylessVersion = 3

    /** A day's sky points: SKY_PHASES in src/lib/sky.ts. */
    static let skyPoints = 10

    let version: Int
    let locationLabel: String
    let days: [WidgetDay]
    let upcoming: [WidgetUpcoming]
    /** Each sky point's colours, in the same order as every day's `sky`. */
    let skyColours: [SkyColours]
    /** The app's theme's sky; Sky for a payload written before Sea. */
    let skyStyle: WidgetSkyStyle
    /** The timetable's reference point, where Sea's sky is seen from. */
    let place: Place?
    /**
     * Settings' Show dates, which "Match the app" follows (MEL-394);
     * Gregorian first for a payload written before it.
     */
    var hijriDates: DateOrder = .gregorianFirst
    /** The sun size prototype (MEL-405); nil for the usual size. */
    var sunSize: WidgetSunSize? = nil
    /** How Sea's sun sets and rises (MEL-405); nil for the timetable's path. */
    var sunSink: WidgetSunSink? = nil
    /**
     * The moment to treat as now, epoch milliseconds, while the debug day
     * preview is on. Nil when the clock is real.
     */
    var previewAt: Int64? = nil
    /**
     * Ask and greeting lines for the Hijri date (MEL-393). Empty in a payload
     * written before them.
     */
    var notices: [WidgetNotice] = []

    /** Whether the payload has any Hijri date to show. */
    var hasHijri: Bool { days.contains { $0.dates.contains { $0.hijri != nil } } }

    /**
     * Nil for anything unusable - absent, malformed, or written by a version
     * that does not match. Showing nothing is right here: a wrong prayer time
     * is worse than a widget asking to be opened.
     */
    static func parse(_ json: String?) -> WidgetPayload? {
        guard let data = json?.data(using: .utf8),
              let payload = try? JSONDecoder().decode(WidgetPayload.self, from: data),
              payload.version == supportedVersion || payload.version == datesVersion
                || payload.version == seaVersion
                || payload.version == precedingVersion
                || payload.version == skylessVersion
        else { return nil }
        // The sky needs a whole day of points and a colour for each; a payload
        // that has a sky and less than that cannot be drawn.
        if payload.version >= precedingVersion {
            guard payload.skyColours.count == skyPoints,
                  payload.days.allSatisfy({ $0.sky.count == skyPoints })
            else { return nil }
        }
        return payload
    }

    /**
     * The sky a Sky widget draws at this moment: Sea's real atmosphere when
     * the app is on Sea, and the painted sky otherwise.
     */
    func skyState(at now: Date) -> SkyState? {
        if let sea = seaAt(now) { return SeaPainter.toneState(sea) }
        return skyAt(now)
    }

    /**
     * The real sky Sea draws at this moment, or nil when the app is not on
     * Sea, the payload is too old to say where it is seen from, or there are
     * no days to work it out from.
     */
    /**
     * The calendar days' sky points, without the night rows written after
     * them (MEL-373). A night row repeats its coming day's points, so the
     * calendar ends where a row's sky stops moving on from the one before.
     * Sea reads the previous Isha and next Fajr off the neighbouring rows, and
     * a night row's neighbours are not its days: the first one's "previous" is
     * the last calendar day, months ahead.
     */
    static func calendarSky(_ days: [[Int64]]) -> [[Int64]] {
        var end = 1
        while end < days.count, let first = days[end].first,
              let before = days[end - 1].first, first > before {
            end += 1
        }
        return Array(days.prefix(end))
    }

    /** The real sky's plan for the calendar day this moment is in. */
    private func skyTimes(at now: Date) -> SkyTimes? {
        let times = WidgetPayload.calendarSky(days.map(\.sky))
        var index = 0
        for i in times.indices where !times[i].isEmpty
            && times[i][0] <= Int64((now.timeIntervalSince1970 * 1000).rounded(.down)) {
            index = i
        }
        return RealSky.skyTimesFor(times, index: index)
    }

    /** How often Sea's disc is redrawn while it rises or sinks. */
    static let sunStep: TimeInterval = 60

    /**
     * The shortest step: a short sink is stepped no finer than this, since
     * every Sea entry carries a picture and a timeline holds few of them.
     */
    static let sunStepMin: TimeInterval = 15

    /**
     * The next moment Sea's disc wants an entry for its own sake (MEL-405):
     * a step at a time through the rise after Shuruq and the sink before
     * Maghrib, which the sky's quarter-hour entries would otherwise miss.
     * Nil when the disc is not about to move on its own: not Sea, no sink,
     * or past the day's last window. Always later than `now`, so a caller
     * can step through them: in whole milliseconds, since in seconds a step
     * such as 16.6 could round back to the moment it was given. Android's
     * `sunStepAfter`.
     */
    func sunStep(after now: Date) -> Date? {
        guard skyStyle == .sea, place != nil, !days.isEmpty, let sink = sunSink,
              let times = skyTimes(at: now)
        else { return nil }
        let t = Int64((now.timeIntervalSince1970 * 1000).rounded())
        let span = Int64((sink.seconds * 1000).rounded())
        let step = Int64((min(WidgetPayload.sunStep, max(WidgetPayload.sunStepMin, sink.seconds / 5)) * 1000).rounded())
        let shuruq = Int64(times.shuruq), maghrib = Int64(times.maghrib)
        let next = [(shuruq, shuruq + span), (maghrib - span, maghrib)].compactMap { from, to -> Int64? in
            if t < from { return from }
            if t < to { return min(to, from + ((t - from) / step + 1) * step) }
            return nil
        }.min()
        return next.map { Date(timeIntervalSince1970: Double($0) / 1000) }
    }

    func seaAt(_ now: Date) -> SeaScene? {
        guard skyStyle == .sea, let place, !days.isEmpty else { return nil }
        guard let sky = skyTimes(at: now) else { return nil }
        let at = Int64((now.timeIntervalSince1970 * 1000).rounded(.down))
        var moment = RealSky.skyMoment(Double(at), sky, place, RealSky.layoutColumns())
        // The sun size prototype (MEL-405): a bigger or smaller disc, placed
        // so it breaks the horizon at Shuruq and has set at Maghrib; the
        // sky's light is the usual sun's.
        // With a sink it is held clear of the sea and sinks before Maghrib,
        // rising slowly after Shuruq, as the card's does.
        if sunSize != nil || sunSink != nil {
            let radius = RealSky.sunRadius * (sunSize?.scaleAt(Double(at), sky) ?? 1)
            moment = SkyMoment(
                sun: ShownSun(
                    el: moment.sun.el,
                    discEl: RealSky.discElFor(
                        Double(at), sky, el: moment.sun.el, radius: radius, sink: sunSink
                    ),
                    az: moment.sun.az,
                    trueEl: moment.sun.trueEl
                ),
                bearing: moment.bearing,
                exposure: moment.exposure,
                fajrAge: moment.fajrAge,
                dusk: moment.dusk,
                stars: moment.stars,
                sunRadius: radius
            )
        }
        return SeaScene(at: at, moment: moment, times: sky, place: place)
    }

    /**
     * The sky a Sky widget draws at this moment, or nil with no days to draw
     * it from - or none to draw at all, in a payload written before there was
     * a sky.
     */
    func skyAt(_ now: Date) -> SkyState? {
        guard !days.isEmpty, !skyColours.isEmpty else { return nil }
        return WidgetSky.at(
            Int64((now.timeIntervalSince1970 * 1000).rounded(.down)),
            days: days.map(\.sky),
            colours: skyColours
        )
    }

    /** The first prayer still ahead, or nil once the written window runs out. */
    func nextAfter(_ now: Date) -> WidgetUpcoming? {
        upcoming.first { $0.date > now }
    }
}

// MARK: - The sky

/** One sky point's colours, top of the sky to the horizon, as "#rrggbb". */
extension WidgetPayload {
    /** Missing `skyColours` are none: see skylessVersion. */
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        version = try c.decode(Int.self, forKey: .version)
        locationLabel = try c.decode(String.self, forKey: .locationLabel)
        // Before the Hijri date a payload had no dates to read (MEL-394).
        let hasHijri = version >= WidgetPayload.datesVersion
        days = try c.decode([WidgetDay].self, forKey: .days).map { day in
            var day = day
            if !hasHijri { day.dates = [] }
            return day
        }
        upcoming = try c.decode([WidgetUpcoming].self, forKey: .upcoming)
        skyColours = try c.decodeIfPresent([SkyColours].self, forKey: .skyColours) ?? []
        skyStyle = (try? c.decode(WidgetSkyStyle.self, forKey: .skyStyle)) ?? .sky
        place = try c.decodeIfPresent(Place.self, forKey: .place)
        hijriDates = (hasHijri ? try? c.decode(DateOrder.self, forKey: .hijriDates) : nil)
            ?? .gregorianFirst
        sunSize = (try? c.decodeIfPresent(WidgetSunSize.self, forKey: .sunSize))?.clamped
        sunSink = (try? c.decodeIfPresent(WidgetSunSink.self, forKey: .sunSink))?.checked
        previewAt = try? c.decodeIfPresent(Int64.self, forKey: .previewAt)
        notices = version >= WidgetPayload.supportedVersion
            ? (try c.decodeIfPresent([WidgetNotice].self, forKey: .notices) ?? [])
            : []
    }

    /** The notice to draw at this moment. An ask hides a greeting it overlaps. */
    func notice(at moment: Date) -> WidgetNotice? {
        let ms = Int64((moment.timeIntervalSince1970 * 1000).rounded(.down))
        var greeting: WidgetNotice? = nil
        for notice in notices {
            if ms < notice.from || ms >= notice.to { continue }
            if notice.kind == "ask" { return notice }
            greeting = notice
        }
        return greeting
    }
}

/**
 * How Sea's sun sets and rises (MEL-405), from the payload's `sunSink`: held
 * clear of the sea through the afternoon and sinking over the last `seconds`
 * before Maghrib, and eased up over as long after Shuruq. A port of
 * src/lib/sunSink.ts; `RealSky.discElFor` places the disc with it. Android's
 * `WidgetSunSink`.
 */
struct WidgetSunSink: Codable, Equatable {
    enum Ease: String, Codable { case smooth, steady, plunge, linger }

    var seconds: Double
    var ease: Ease

    init(seconds: Double, ease: Ease) {
        self.seconds = seconds
        self.ease = ease
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        seconds = (try? c.decode(Double.self, forKey: .seconds)) ?? 0
        ease = (try? c.decode(Ease.self, forKey: .ease)) ?? .smooth
    }

    /** Nil when off; otherwise no longer than the app allows, 600 seconds. */
    var checked: WidgetSunSink? {
        guard seconds.isFinite, seconds > 0 else { return nil }
        return WidgetSunSink(seconds: min(600, seconds), ease: ease)
    }

    /**
     * How much of the lift is left `u` of the way back from Maghrib through
     * the sink: 1 as it starts, 0 at Maghrib (`sinkEase`).
     */
    func eased(_ u: Double) -> Double {
        let x = min(1, max(0, u))
        switch ease {
        case .steady: return x
        case .plunge: return 1 - (1 - x) * (1 - x)
        case .linger: return x * x
        case .smooth: return x * x * (3 - 2 * x)
        }
    }
}

/**
 * The sun size prototype (MEL-405), from the payload's `sunSize`: the sun's
 * scale at Shuruq, Duhr, Asr and Maghrib, 1 being its usual size. A port of
 * `sunScaleAt` in src/lib/sunSize.ts: each prayer's own at its time, eased
 * (smoothstep) between neighbours, and held before Shuruq and after Maghrib.
 * Android's `WidgetSunSize`.
 *
 * Sea's alone: it scales the disc's angular radius, and so its glare and
 * its glint (`SkyMoment.sunRadius`). The painted Sky keeps its usual bloom.
 */
struct WidgetSunSize: Codable, Equatable {
    var shuruq: Double = 1
    var duhr: Double = 1
    var asr: Double = 1
    var maghrib: Double = 1

    init(shuruq: Double = 1, duhr: Double = 1, asr: Double = 1, maghrib: Double = 1) {
        self.shuruq = shuruq
        self.duhr = duhr
        self.asr = asr
        self.maghrib = maghrib
    }

    /** A missing prayer reads as 1, as in TypeScript and Kotlin. */
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        shuruq = try c.decodeIfPresent(Double.self, forKey: .shuruq) ?? 1
        duhr = try c.decodeIfPresent(Double.self, forKey: .duhr) ?? 1
        asr = try c.decodeIfPresent(Double.self, forKey: .asr) ?? 1
        maghrib = try c.decodeIfPresent(Double.self, forKey: .maghrib) ?? 1
    }

    /** Each scale kept to the app's own range, 0.5 to 4. */
    var clamped: WidgetSunSize {
        func one(_ v: Double) -> Double { v.isFinite ? min(4, max(0.5, v)) : 1 }
        return WidgetSunSize(
            shuruq: one(shuruq), duhr: one(duhr), asr: one(asr), maghrib: one(maghrib)
        )
    }

    func scaleAt(_ now: Double, _ times: SkyTimes) -> Double {
        let at = [Double(times.shuruq), Double(times.duhr), Double(times.asr), Double(times.maghrib)]
        let scale = [shuruq, duhr, asr, maghrib]
        if !(now > at[0]) { return scale[0] }
        for i in 0..<3 where now <= at[i + 1] {
            let span = at[i + 1] - at[i]
            let u = span > 0 ? (now - at[i]) / span : 1
            let s = u * u * (3 - 2 * u)
            return scale[i] + (scale[i + 1] - scale[i]) * s
        }
        return scale[3]
    }
}

struct SkyColours: Codable, Equatable {
    let top: String
    let mid: String
    let horizon: String
}

/** Where the sun is, as fractions of the widget: x from the left, y from the top. */
struct SkySun: Equatable {
    let x: Double
    let y: Double
    let colour: String
}

/** The sky at one moment: what a Sky widget draws. */
struct SkyState: Equatable {
    let top: String
    let mid: String
    let horizon: String
    /** White text rather than black. */
    let lightText: Bool
    /** Nil while the sun is well below the horizon. */
    let sun: SkySun?
    /** 0 by day, 1 once the stars are fully out. */
    let night: Double
    /** The sun's strength, the dawn glow and Fajr's thread. */
    let light: SkyLight
    /** Sea's real sky, when the app is on Sea; nil for the painted one. */
    var sea: SeaScene? = nil
    /**
     * How strong the prayers that are not next are drawn: the card's 0.6, or
     * on Sea only as far as the words can spare (SeaText.dimFor).
     */
    var stripFade: Double = SkyState.stripFade

    /** The card fades every strip cell but the next to this (PrayerDayCard.css). */
    static let stripFade = 0.6
}

/**
 * Fajr's white thread in a haze, as fajrThread in src/lib/sky.ts gives it:
 * sizes for a card 380 wide (widths as fractions of the width, the haze's
 * height in points of that card), strengths 0 to 1, the colour as "r, g, b".
 */
struct FajrThread: Equatable {
    /** No thread: before the hour before Fajr, and from Shuruq. */
    static let none = FajrThread(
        x: 0.5, hazeWidth: 0, hazeHeight: 0, haze: 0, lineWidth: 0, line: 0, rgb: "228, 220, 255"
    )

    let x: Double
    let hazeWidth: Double
    let hazeHeight: Double
    let haze: Double
    let lineWidth: Double
    let line: Double
    let rgb: String
}

/** skyLightAtTimes in src/lib/sky.ts: the light on the sky that is not its colour. */
struct SkyLight: Equatable {
    /** How much of the sun to draw: none before Shuruq, fading after Maghrib. */
    let sunOn: Double
    /** The glow on the horizon before sunrise, 0 to 1. */
    let dawn: Double
    let thread: FajrThread
}

/**
 * The sky for a moment, worked out exactly as skyAtDays in src/lib/sky.ts
 * does - a line-by-line port, from the points and colours the app sends in
 * the payload, as is WidgetSky.kt on Android.
 *
 * The one piece of calculation the widgets do themselves, because the sky
 * changes all day and the payload is written only when the app runs.
 * SkyTests holds it to fixtures/widget-payload/sky-london-2026-01-15.json,
 * which TypeScript writes from its own answer.
 */
enum WidgetSky {

    private static let minute = 60_000.0

    /**
     * `days` are each day's ten point times, as the payload writes them. Uses
     * the last day that has begun: between one day's last point and the next
     * day's first, both are the same night.
     */
    static func at(_ t: Int64, days: [[Int64]], colours: [SkyColours]) -> SkyState {
        var chosen = days[0]
        for times in days where times[0] <= t {
            chosen = times
        }
        return atTimes(t, chosen, colours)
    }

    static func atTimes(_ t: Int64, _ times: [Int64], _ colours: [SkyColours]) -> SkyState {
        // Night: the first point's colours, which the last point's repeat.
        var sky = colours[0]
        for i in 0..<(times.count - 1) where t >= times[i] && t < times[i + 1] {
            sky = blend(colours[i], colours[i + 1], Double(t - times[i]) / Double(times[i + 1] - times[i]))
            break
        }

        let fajr = Double(times[1])
        let shuruq = Double(times[2])
        let maghrib = Double(times[7])
        let isha = Double(times[8])
        let now = Double(t)

        let progress = (now - shuruq) / (maghrib - shuruq)
        let elevation = sin(Double.pi * progress)
        let sunUp = now >= shuruq - 45 * minute && now <= maghrib + 45 * minute

        var night = 0.0
        if now >= isha {
            night = min(1, (now - isha) / (60 * minute))
        } else if now < fajr {
            night = min(1, (fajr - now) / (40 * minute))
        }

        return SkyState(
            top: sky.top,
            mid: sky.mid,
            horizon: sky.horizon,
            lightText: lightText(sky),
            sun: sunUp ? SkySun(
                x: 0.08 + clamp(progress, -0.1, 1.1) * 0.84,
                y: 0.9 - elevation * 0.66,
                colour: mixOklab("#ff9e4a", "#fff7dc", clamp(elevation * 1.6, 0, 1))
            ) : nil,
            night: night,
            light: lightAtTimes(t, times)
        )
    }

    // MARK: The light, as skyLightAtTimes in sky.ts

    private static let sunriseFade = 3 * minute
    private static let sunsetFade = 10 * minute
    private static let dawnBefore = 45 * minute
    private static let dawnAfter = 20 * minute
    private static let threadBefore = 60 * minute
    private static let threadFadeIn = 10 * minute
    private static let threadLine = 25 * minute
    private static let card = 380.0

    /** From Fajr to Shuruq, as THREAD_AFTER in sky.ts. */
    private static let threadAfter: [(Double, [Double])] = [
        (0, [50, 480, 60, 228, 220, 255, 0.32, 0.95]),
        (0.05, [50, 480, 60, 228, 220, 255, 0.3, 0.7]),
        (0.22, [44, 440, 58, 238, 218, 240, 0.26, 0.35]),
        (0.56, [32, 380, 56, 255, 212, 200, 0.22, 0.12]),
        (0.83, [18, 300, 54, 255, 200, 170, 0.14, 0]),
        (1, [10, 260, 52, 255, 196, 160, 0, 0]),
    ]

    private static let noThread = FajrThread.none

    static func lightAtTimes(_ t: Int64, _ times: [Int64]) -> SkyLight {
        let now = Double(t)
        let fajr = Double(times[1])
        let shuruq = Double(times[2])
        let maghrib = Double(times[7])
        return SkyLight(
            sunOn: sunShowing(now, shuruq, maghrib),
            dawn: dawnGlow(now, shuruq),
            thread: fajrThread(now, fajr, shuruq)
        )
    }

    private static func sunShowing(_ t: Double, _ shuruq: Double, _ maghrib: Double) -> Double {
        if t < shuruq { return 0 }
        if t <= maghrib { return clamp((t - shuruq) / sunriseFade, 0, 1) }
        return clamp(1 - (t - maghrib) / sunsetFade, 0, 1)
    }

    private static func dawnGlow(_ t: Double, _ shuruq: Double) -> Double {
        if t < shuruq { return pow(clamp(1 - (shuruq - t) / dawnBefore, 0, 1), 0.6) }
        return clamp(1 - (t - shuruq) / dawnAfter, 0, 1)
    }

    private static func fajrThread(_ t: Double, _ fajr: Double, _ shuruq: Double) -> FajrThread {
        let v: [Double]
        if t < fajr {
            let before = fajr - t
            if before > threadBefore { return noThread }
            let k = 1 - before / threadBefore
            let a = (0.1 + 0.22 * k) * clamp((threadBefore - before) / threadFadeIn, 0, 1)
            let line = 0.6 * clamp(1 - before / threadLine, 0, 1)
            v = [50, 260 + 220 * k, 34 + 26 * k, 228, 220, 255, a, line]
        } else {
            if t >= shuruq { return noThread }
            let f = (t - fajr) / (shuruq - fajr)
            let i = threadAfter.indices.first { n in
                f >= threadAfter[n].0 && f < (n + 1 < threadAfter.count ? threadAfter[n + 1].0 : .infinity)
            } ?? threadAfter.count - 1
            let (from, fromValues) = threadAfter[i]
            let (to, toValues) = threadAfter[min(i + 1, threadAfter.count - 1)]
            let s = to == from ? 0 : (f - from) / (to - from)
            v = (0..<8).map { fromValues[$0] + (toValues[$0] - fromValues[$0]) * s }
        }
        // JavaScript's Math.round, for the colour's channels.
        func round(_ x: Double) -> Int { Int((x + 0.5).rounded(.down)) }
        return FajrThread(
            x: v[0] / 100,
            hazeWidth: (v[1] * 1.1) / card,
            hazeHeight: v[2] * 1.7,
            haze: v[6] * 1.15,
            lineWidth: (v[1] * 0.65) / card,
            line: v[7],
            rgb: "\(round(v[3])), \(round(v[4])), \(round(v[5]))"
        )
    }

    // MARK: The blend, as in sky.ts

    private static let evenLuminance = (1.05 * 0.05).squareRoot() - 0.05

    private static let crossingsLock = NSLock()
    private static var crossings: [String: Double?] = [:]

    private static func crossing(_ a: String, _ b: String) -> Double? {
        let key = a + b
        crossingsLock.lock()
        let cached = crossings[key]
        crossingsLock.unlock()
        if let cached { return cached }

        func side(_ f: Double) -> Bool { luminance(mixOklab(a, b, f)) > evenLuminance }
        var result: Double?
        if side(0) != side(1) {
            var lo = 0.0
            var hi = 1.0
            for _ in 0..<30 {
                let midpoint = (lo + hi) / 2
                if side(midpoint) == side(0) { lo = midpoint } else { hi = midpoint }
            }
            result = (lo + hi) / 2
        }
        crossingsLock.lock()
        crossings[key] = .some(result)
        crossingsLock.unlock()
        return result
    }

    private static func bend(_ f: Double, _ from: Double, _ to: Double) -> Double {
        f <= from ? (f * to) / from : to + ((f - from) * (1 - to)) / (1 - from)
    }

    private static func blend(_ a: SkyColours, _ b: SkyColours, _ f: Double) -> SkyColours {
        let top = crossing(a.top, b.top)
        let mid = crossing(a.mid, b.mid)
        let horizon = crossing(a.horizon, b.horizon)

        var midF = f
        var midAt = mid
        if let top, let mid {
            midF = bend(f, top, mid)
            midAt = top
        }
        var horizonF = f
        if let midAt, let horizon {
            horizonF = bend(f, midAt, horizon)
        }

        return SkyColours(
            top: mixOklab(a.top, b.top, f),
            mid: mixOklab(a.mid, b.mid, midF),
            horizon: mixOklab(a.horizon, b.horizon, horizonF)
        )
    }

    /** The number of gradient samples toneForSky in sky.ts checks. */
    private static let textSamples = 32

    /**
     * toneForSky in src/lib/sky.ts: the text colour that reads best across
     * the painted sky, not just its stops. A gradient interpolates in sRGB,
     * which is gamma-encoded, so a point between two stops can be darker
     * than either - judging the stops left black text on the dusky sky.
     * SkyBackground puts the middle stop at 60% of the widget.
     */
    private static func lightText(_ sky: SkyColours) -> Bool {
        func worst(_ text: String) -> Double {
            var min = Double.infinity
            for i in 0...textSamples {
                let f = Double(i) / Double(textSamples)
                let mixed = f <= 0.6
                    ? mixSrgb(sky.top, sky.mid, f / 0.6)
                    : mixSrgb(sky.mid, sky.horizon, (f - 0.6) / 0.4)
                min = Swift.min(min, contrastRatio(text, mixed))
            }
            return min
        }
        return worst("#ffffff") >= worst("#000000")
    }

    /** A CSS gradient's sRGB interpolation, with each channel rounded to a byte. */
    private static func mixSrgb(_ a: String, _ b: String, _ f: Double) -> String {
        let x: [Int] = channels(a)
        let y: [Int] = channels(b)
        var mixed: [Double] = []
        for i in 0..<3 {
            let from = Double(x[i])
            let to = Double(y[i])
            mixed.append(from + (to - from) * f)
        }
        return toHex(mixed)
    }

    // MARK: Colour arithmetic, as in sky.ts

    private static func clamp(_ x: Double, _ lo: Double, _ hi: Double) -> Double { max(lo, min(hi, x)) }

    static func channels(_ hex: String) -> [Int] {
        let n = Int(hex.dropFirst(), radix: 16) ?? 0
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
    }

    private static func toHex(_ rgb: [Double]) -> String {
        // JavaScript's Math.round: halves go up. rounded() takes them away
        // from zero, which is the same for these, all positive.
        "#" + rgb.map { String(format: "%02x", Int(clamp($0, 0, 255).rounded())) }.joined()
    }

    private static func toLinear(_ c: Int) -> Double {
        let v = Double(c) / 255
        return v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4)
    }

    private static func fromLinear(_ v: Double) -> Double {
        255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * pow(v, 1 / 2.4) - 0.055)
    }

    private static func toOklab(_ hex: String) -> [Double] {
        let c = channels(hex).map(toLinear)
        let (r, g, b) = (c[0], c[1], c[2])
        let l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
        let m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
        let s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
        return [
            0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
        ]
    }

    private static func fromOklab(_ lab: [Double]) -> String {
        let (L, a, b) = (lab[0], lab[1], lab[2])
        let l = pow(L + 0.3963377774 * a + 0.2158037573 * b, 3)
        let m = pow(L - 0.1055613458 * a - 0.0638541728 * b, 3)
        let s = pow(L - 0.0894841775 * a - 1.291485548 * b, 3)
        return toHex([
            4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
            -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
            -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
        ].map { fromLinear(clamp($0, 0, 1)) })
    }

    static func mixOklab(_ a: String, _ b: String, _ f: Double) -> String {
        let x = toOklab(a)
        let y = toOklab(b)
        return fromOklab((0..<3).map { x[$0] + (y[$0] - x[$0]) * f })
    }

    private static func luminance(_ hex: String) -> Double {
        let c = channels(hex).map(toLinear)
        return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    }

    private static func contrastRatio(_ a: String, _ b: String) -> Double {
        let x = luminance(a)
        let y = luminance(b)
        return (max(x, y) + 0.05) / (min(x, y) + 0.05)
    }
}
