import AppIntents
import WidgetKit

/*
 * What Edit Widget offers. iOS builds the sheet from these, stores the answers
 * per placed widget - two copies of one widget can differ, as on Android -
 * and hands them to the timeline provider. Each intent's only job is to
 * produce a WidgetSettings.
 */

enum CountdownOption: String, AppEnum {
    case seconds, minutes, time, none

    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Countdown"
    static let caseDisplayRepresentations: [CountdownOption: DisplayRepresentation] = [
        .seconds: "Hours, minutes and seconds",
        .minutes: "Hours and minutes",
        .time: "The prayer's time instead",
        .none: "None",
    ]

    var countdown: WidgetSettings.Countdown { WidgetSettings.Countdown(rawValue: rawValue)! }
}

enum HighlightOption: String, AppEnum {
    case blue, green, amber, violet, none

    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Highlight"
    static let caseDisplayRepresentations: [HighlightOption: DisplayRepresentation] = [
        .blue: "Blue", .green: "Green", .amber: "Amber", .violet: "Violet", .none: "None",
    ]

    var accent: WidgetSettings.Accent? { WidgetSettings.Accent(rawValue: rawValue) }
}

enum BackgroundOption: String, AppEnum {
    case app, system, light, dark, sky

    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Background"
    static let caseDisplayRepresentations: [BackgroundOption: DisplayRepresentation] = [
        .app: "Match the app", .system: "Match the phone", .light: "Light", .dark: "Dark", .sky: "Sky",
    ]

    var palette: WidgetSettings.Palette { WidgetSettings.Palette(rawValue: rawValue)! }
}

enum CalendarOption: String, AppEnum {
    case app, gregorian, hijri, both

    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Calendar"
    // Plain titles: App Intents reads these at build time, so "Match the
    // app" cannot say what the app's Show dates is today, as Android's
    // appearance screen does.
    static let caseDisplayRepresentations: [CalendarOption: DisplayRepresentation] = [
        .app: "Match the app", .gregorian: "Gregorian", .hijri: "Hijri", .both: "Both",
    ]

    var calendar: WidgetSettings.DateCalendar { WidgetSettings.DateCalendar(rawValue: rawValue)! }
}

/** An intent the shared timeline provider can turn into settings. */
protocol SettingsIntent: WidgetConfigurationIntent {
    var settings: WidgetSettings { get }
}

/** For the home screen widgets: everything. */
struct HomeScreenWidgetIntent: SettingsIntent {
    static let title: LocalizedStringResource = "Prayer times"
    static let description = IntentDescription("Choose the countdown and colours.")

    @Parameter(title: "Countdown", default: .seconds)
    var countdown: CountdownOption

    @Parameter(title: "Highlight", default: .blue)
    var highlight: HighlightOption

    @Parameter(title: "Background", default: .app)
    var background: BackgroundOption

    @Parameter(title: "Show city", default: true)
    var showLocation: Bool

    @Parameter(title: "Show date", default: true)
    var showDate: Bool

    @Parameter(title: "Calendar", default: .hijri)
    var calendar: CalendarOption

    @Parameter(title: "Show day of the week", default: false)
    var showDay: Bool

    @Parameter(title: "Show year", default: false)
    var showYear: Bool

    init() {}

    var settings: WidgetSettings {
        WidgetSettings(
            palette: background.palette,
            accent: highlight.accent,
            countdown: countdown.countdown,
            showLocation: showLocation,
            showDate: showDate,
            calendar: calendar.calendar,
            showDay: showDay,
            showYear: showYear
        )
    }
}

/**
 * For the lock screen: no colours, because iOS tints lock screen widgets
 * itself, and no Gregorian date - there is no room for one beside the clock.
 * The Hijri date, though, short as it is, when the Calendar shows one
 * (MEL-394): "Fajr 6:32 · 22 Jumada II".
 */
struct LockScreenWidgetIntent: SettingsIntent {
    static let title: LocalizedStringResource = "Next prayer"
    static let description = IntentDescription("Choose the countdown.")

    @Parameter(title: "Countdown", default: .seconds)
    var countdown: CountdownOption

    @Parameter(title: "Show city", default: true)
    var showLocation: Bool

    @Parameter(title: "Calendar", default: .hijri)
    var calendar: CalendarOption

    init() {}

    var settings: WidgetSettings {
        WidgetSettings(
            accent: nil,
            countdown: countdown.countdown,
            showLocation: showLocation,
            showDate: false,
            calendar: calendar.calendar
        )
    }
}
