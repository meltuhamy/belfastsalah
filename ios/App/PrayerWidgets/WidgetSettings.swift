import SwiftUI

/**
 * How one placed widget should look - what the user chose in Edit Widget,
 * as a plain value the views and the timeline take. The App Intent types
 * (PrayerWidgetIntents.swift) only exist to produce one of these, so tests
 * and previews never need an intent.
 *
 * Android's opacity and text tone have no counterpart: iOS does not allow a
 * see-through widget, and in its tinted and clear modes it picks the colours
 * itself.
 */
struct WidgetSettings: Equatable {
    var palette: Palette = .system
    var accent: Accent? = .blue
    var countdown: Countdown = .seconds
    /**
     * Whether to name the city and date the times belong to. On by default,
     * and the first thing to go on a home screen that already answers both.
     */
    var showLocation = true
    var showDate = true
    /** Which calendars the date is in (MEL-394). */
    var calendar: DateCalendar = .hijri
    /** The weekday before the date, and each calendar's year after it. */
    var showDay = false
    var showYear = false

    /**
     * Not Settings' three: the Hijri date alone has no app equivalent, and
     * Both takes its order from the app - Gregorian first unless the app is
     * Hijri first.
     */
    enum DateCalendar: String, CaseIterable {
        /** Settings' Show dates, whatever it is at the time. */
        case app
        case gregorian, hijri, both

        /** This choice made concrete, given Settings' Show dates. */
        func order(app: DateOrder) -> DateOrder {
            switch self {
            case .app: return app
            case .gregorian: return .gregorian
            case .hijri: return .hijri
            case .both: return app == .hijriFirst ? .hijriFirst : .gregorianFirst
            }
        }
    }

    enum Palette: String, CaseIterable {
        case system, light, dark
        /**
         * The sky for the moment, as the app's Sky theme draws it. Its colours
         * change all day, so each entry carries its own (PrayerEntry.sky).
         */
        case sky
        /**
         * Whatever the app's theme says (MEL-377): the sky when the app is
         * on Sea, its default, and the phone's colours otherwise - so a new
         * install's widgets match the app, and no one else's change.
         * PrayerTimeline resolves it from the payload (`resolved(for:)`).
         */
        case app
    }

    /** `.app` made concrete for a payload; every other palette as it is. */
    func resolved(for payload: WidgetPayload?) -> WidgetSettings {
        guard palette == .app else { return self }
        var settings = self
        settings.palette = payload?.skyStyle == .sea ? .sky : .system
        return settings
    }

    enum Countdown: String, CaseIterable {
        /** "1:23:45", ticked by the system at no cost to us. */
        case seconds
        /**
         * "1h 23m". iOS has no live text style without seconds, so this is
         * one timeline entry a minute - see PrayerTimeline.
         */
        case minutes
        /** The prayer's clock time instead of a countdown. */
        case time
        case none
    }

    enum Accent: String, CaseIterable {
        case blue, green, amber, violet

        /** The same colours as the Android widgets' highlights. */
        var color: Color {
            switch self {
            case .blue: return Color(red: 0x38 / 255, green: 0x80 / 255, blue: 0xFF / 255)
            case .green: return Color(red: 0x2D / 255, green: 0xD3 / 255, blue: 0x6F / 255)
            case .amber: return Color(red: 0xFF / 255, green: 0xC4 / 255, blue: 0x09 / 255)
            case .violet: return Color(red: 0x52 / 255, green: 0x60 / 255, blue: 0xFF / 255)
            }
        }

        var onAccent: Color {
            switch self {
            case .blue, .violet: return .white
            case .green, .amber: return .black
            }
        }
    }
}

/** Colours resolved for one drawing: "system" only means something at draw time. */
struct WidgetColors {
    let background: Color
    let primary: Color
    let secondary: Color
    let accent: Color?
    let onAccent: Color
    /** The sky to draw behind the widget, for the Sky palette; nil otherwise. */
    let sky: SkyState?
    /** How strong the strip's cells but the next are drawn (stripCellOpacity). */
    let stripFade: Double

    init(settings: WidgetSettings, systemScheme: ColorScheme, sky: SkyState? = nil) {
        if settings.palette == .sky, let sky {
            // Black or white at full strength, as sky.ts chose it: the
            // contrast it guarantees is for those two exactly.
            let text: Color = sky.lightText ? .white : .black
            self.sky = sky
            stripFade = sky.stripFade
            background = Color(hex: sky.top)
            primary = text
            secondary = text
            // Frosted glass rather than a colour, which would fight the sky.
            accent = settings.accent == nil ? nil : Color.white.opacity(sky.lightText ? 0.18 : 0.55)
            onAccent = text
            return
        }

        let dark: Bool
        switch settings.palette {
        case .system, .app: dark = systemScheme == .dark
        case .light: dark = false
        // A Sky widget with no sky has no times either, and is asking to be
        // opened: the night is the sky's resting state.
        case .dark, .sky: dark = true
        }
        self.sky = nil
        stripFade = SkyState.stripFade
        background = dark ? Color(white: 0x1E / 255) : .white
        primary = dark ? .white : Color(white: 0x1B / 255)
        secondary = dark ? Color(white: 0xB3 / 255) : Color(red: 0x5F / 255, green: 0x63 / 255, blue: 0x68 / 255)
        accent = settings.accent?.color
        onAccent = settings.accent?.onAccent ?? primary
    }
}

extension Color {
    /** A "#rrggbb" colour, as the payload writes them. */
    init(hex: String) {
        let c = WidgetSky.channels(hex)
        self.init(red: Double(c[0]) / 255, green: Double(c[1]) / 255, blue: Double(c[2]) / 255)
    }
}
