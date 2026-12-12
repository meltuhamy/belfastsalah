import SwiftUI
import WidgetKit

/**
 * The widget as WidgetKit draws it: reads the family and the phone's
 * appearance from the environment and passes them on explicitly.
 *
 * Everything below takes them as parameters instead, because tests cannot set
 * either - the environment values are read-only outside WidgetKit - and a
 * view that only reads them can only be tested in one size and one mode.
 */
struct PrayerWidgetEntryView: View {
    @Environment(\.widgetFamily) private var family
    @Environment(\.colorScheme) private var scheme

    @Environment(\.widgetContentMargins) private var margins

    let entry: PrayerEntry

    var body: some View {
        // Sea's words take their colour from the picture behind them, which
        // fills the whole widget: the content's own size plus its margins.
        GeometryReader { geometry in
            let whole = CGSize(
                width: geometry.size.width + margins.leading + margins.trailing,
                height: geometry.size.height + margins.top + margins.bottom
            )
            let sky = SeaPainter.settledSky(entry.sky, size: whole, family: family)
            let colors = WidgetColors(settings: entry.settings, systemScheme: scheme, sky: sky)
            PrayerWidgetContent(entry: entry, family: family, colors: colors)
                .frame(width: geometry.size.width, height: geometry.size.height)
                .containerBackground(for: .widget) {
                    switch family {
                    case .accessoryCircular: AccessoryWidgetBackground()
                    case .accessoryRectangular, .accessoryInline: Color.clear
                    default: WidgetBackground(colors: colors, family: family)
                    }
                }
        }
    }
}

/** The widget's background: the sky for the Sky palette, else a plain colour. */
struct WidgetBackground: View {
    let colors: WidgetColors
    let family: WidgetFamily

    var body: some View {
        if let sky = colors.sky {
            if let sea = sky.sea {
                SeaBackground(scene: sea, family: family)
            } else {
                SkyBackground(sky: sky, sunArc: family == .systemMedium ? .medium : .raw)
            }
        } else {
            colors.background
        }
    }
}

/**
 * Sea's real sky and its sea, drawn once for the moment and the widget's
 * size (SeaPainter). The picture is a still, as on Android: a widget cannot
 * animate the water, and its timeline gives it a new sky every quarter hour.
 */
struct SeaBackground: View {
    let scene: SeaScene
    let family: WidgetFamily

    var body: some View {
        GeometryReader { geometry in
            let size = geometry.size
            if let picture = SeaPainter.picture(for: scene, size: size, family: family) {
                ZStack {
                    Image(uiImage: picture.image)
                        .resizable()
                        .frame(width: size.width, height: size.height)
                    // The card's lens flare, still, about the sun the
                    // painter drew.
                    if picture.sunOn > 0 {
                        SeaLensFlare(sun: picture.sun, size: size, on: picture.sunOn,
                                     radius: picture.sunRadius, horizon: picture.horizon,
                                     elevation: picture.sunElevation)
                    }
                }
                .frame(width: size.width, height: size.height)
                .clipped()
            } else {
                Color.black
            }
        }
    }
}

/**
 * Where the sun sits, as fractions of the widget's height: `noonY` at the top
 * of the sky arc and `horizonY` at its ends. The arc itself runs from 0.24 to
 * 0.9; `map` squeezes it into this range. Android's `SkyPainter.SunArc`.
 */
struct SunArc {
    let noonY: Double
    let horizonY: Double

    /** The sky's own arc, drawn as it is. */
    static let raw = SunArc(noonY: 0.24, horizonY: 0.9)
    /** Medium widgets: a touch lower at noon, and above the prayer row at sunset. */
    static let medium = SunArc(noonY: 0.28, horizonY: 0.61)

    func map(_ rawY: Double) -> Double {
        noonY + (rawY - Self.raw.noonY) * (horizonY - noonY) / (Self.raw.horizonY - Self.raw.noonY)
    }
}

/**
 * The sky as the app's countdown card draws it: a gradient from its top down
 * to the horizon, the sun on its arc, and stars after Isha.
 */
struct SkyBackground: View {
    let sky: SkyState
    var sunArc: SunArc = .raw

    /** Fractions across and down, a radius in points and a strength. */
    private static let stars: [(x: Double, y: Double, r: Double, o: Double)] = [
        (0.06, 0.14, 1.0, 0.9), (0.14, 0.38, 0.75, 0.6), (0.22, 0.09, 0.75, 0.7),
        (0.31, 0.26, 1.0, 0.8), (0.40, 0.12, 0.75, 0.5), (0.48, 0.34, 0.75, 0.6),
        (0.57, 0.08, 1.0, 0.9), (0.64, 0.22, 0.75, 0.6), (0.72, 0.40, 0.75, 0.5),
        (0.79, 0.13, 1.0, 0.8), (0.87, 0.30, 0.75, 0.6), (0.94, 0.10, 0.75, 0.7),
        (0.36, 0.46, 0.75, 0.4), (0.84, 0.52, 0.75, 0.4),
    ]

    private static func rgb(_ r: Double, _ g: Double, _ b: Double, _ alpha: Double) -> Color {
        Color(red: r / 255, green: g / 255, blue: b / 255).opacity(min(1, max(0, alpha)))
    }

    var body: some View {
        GeometryReader { geometry in
            let size = geometry.size
            ZStack {
                LinearGradient(
                    stops: [
                        .init(color: Color(hex: sky.top), location: 0),
                        .init(color: Color(hex: sky.mid), location: 0.6),
                        .init(color: Color(hex: sky.horizon), location: 1),
                    ],
                    startPoint: .top,
                    endPoint: .bottom
                )
                if sky.night > 0 {
                    ForEach(Array(Self.stars.enumerated()), id: \.offset) { _, star in
                        Circle()
                            .fill(Color.white.opacity(star.o * sky.night))
                            .frame(width: star.r * 2, height: star.r * 2)
                            .position(x: star.x * size.width, y: star.y * size.height)
                    }
                }
                // Before sunrise, a warm glow on the horizon at the left,
                // where the sun will come up, as the app's card draws it.
                if sky.light.dawn > 0 {
                    let d = sky.light.dawn
                    Ellipse()
                        .fill(EllipticalGradient(stops: [
                            .init(color: Self.rgb(255, 196, 120, 0.9 * d), location: 0),
                            .init(color: Self.rgb(255, 160, 90, 0.6 * d), location: 0.3),
                            .init(color: Self.rgb(255, 130, 90, 0.22 * d), location: 0.65),
                            .init(color: Self.rgb(255, 120, 90, 0), location: 1),
                        ]))
                        .frame(width: size.width * 1.3, height: size.height * 0.7)
                        .position(x: 0, y: size.height * 0.6)
                }
                // Fajr's white thread in a haze. The sizes are the card's,
                // 252 points tall; a shorter widget gets a shallower haze,
                // never less than about half. Still, where the card's line
                // breathes: nothing on a widget can move.
                let thread = sky.light.thread
                if thread.haze > 0 || thread.line > 0 {
                    let c = thread.rgb.split(separator: ",").map {
                        Double($0.trimmingCharacters(in: .whitespaces)) ?? 255
                    }
                    let depth = min(1, max(0.55, size.height / 252))
                    let centre = CGPoint(x: thread.x * size.width, y: size.height * 0.5)
                    if thread.haze > 0 {
                        Ellipse()
                            .fill(EllipticalGradient(stops: [
                                .init(color: Self.rgb(c[0], c[1], c[2], thread.haze), location: 0),
                                .init(color: Self.rgb(c[0], c[1], c[2], thread.haze * 0.62), location: 0.35),
                                .init(color: Self.rgb(c[0], c[1], c[2], thread.haze * 0.25), location: 0.65),
                                .init(color: Self.rgb(c[0], c[1], c[2], 0), location: 1),
                            ]))
                            .frame(width: thread.hazeWidth * size.width, height: thread.hazeHeight * depth)
                            .position(centre)
                    }
                    if thread.line > 0 {
                        Ellipse()
                            .fill(EllipticalGradient(stops: [
                                .init(color: Self.rgb(c[0], c[1], c[2], thread.line), location: 0),
                                .init(color: Self.rgb(c[0], c[1], c[2], thread.line * 0.5), location: 0.45),
                                .init(color: Self.rgb(c[0], c[1], c[2], 0), location: 1),
                            ]))
                            .frame(width: thread.lineWidth * size.width, height: 4)
                            .position(centre)
                    }
                }
                // The sun at the card's strength: none before Shuruq, fading
                // after Maghrib, though the arc keeps it 45 minutes either side.
                // A bloom, as the card draws it, then the card's lens flare
                // held still. Both screen-blended, so they only brighten.
                if let sun = sky.sun, sky.light.sunOn > 0 {
                    let centre = CGPoint(x: sun.x * size.width, y: sunArc.map(sun.y) * size.height)
                    let on = sky.light.sunOn
                    SunBloom(colour: sun.colour, diameter: Self.sunDiameter(size), on: on)
                        .position(centre)
                    LensFlare(
                        sun: centre,
                        middle: CGPoint(x: size.width / 2, y: size.height / 2),
                        scale: min(1, max(0.35, min(size.width, size.height) / 200)),
                        on: on
                    )
                }
            }
        }
    }

    /**
     * The sun's diameter: 12% of the widget's shorter side, from 26 points up
     * to the card's 40, so it is not lost on the large widget. Android's
     * `WidgetRenderer.sunDiameterDp`.
     */
    static func sunDiameter(_ size: CGSize) -> Double {
        min(40, max(26, (0.12 * min(size.width, size.height)).rounded()))
    }
}

/**
 * The sun as a bloom with no hard edge (PrayerDayCard.css): a wide, faint
 * wash and a white-hot core fading through the sun's colour, sized for the
 * card's 40-point sun and scaled to this one's. Android's `SkyPainter`.
 */
struct SunBloom: View {
    let colour: String
    let diameter: Double
    let on: Double

    var body: some View {
        let k = diameter / 40
        let c = Color(hex: colour)
        let warm = Color(red: 1, green: 252 / 255, blue: 240 / 255)
        ZStack {
            Circle()
                .fill(RadialGradient(
                    stops: [
                        .init(color: warm.opacity(0.22 * on), location: 0),
                        .init(color: warm.opacity(0), location: 1),
                    ],
                    center: .center, startRadius: 0, endRadius: 130 * k
                ))
                .frame(width: 260 * k, height: 260 * k)
                .blendMode(.screen)
            Circle()
                .fill(RadialGradient(
                    stops: [
                        .init(color: Color.white.opacity(on), location: 0),
                        .init(color: Color.white.opacity(0.96 * on), location: 0.07),
                        .init(color: c.opacity(0.92 * on), location: 0.13),
                        .init(color: c.opacity(0.5 * on), location: 0.22),
                        .init(color: c.opacity(0.22 * on), location: 0.36),
                        .init(color: c.opacity(0.08 * on), location: 0.58),
                        .init(color: c.opacity(0), location: 1),
                    ],
                    center: .center, startRadius: 0, endRadius: 75 * k
                ))
                .frame(width: 150 * k, height: 150 * k)
                .blendMode(.screen)
        }
    }
}

/**
 * The card's lens flare (LensFlare.tsx), held still since a widget cannot
 * move: a faint veil about the sun, and five ghosts on the line from the sun
 * through the widget's middle, a touch stronger than the card's. `scale` is
 * the card's sizes to this widget's. Android's `SkyPainter.flare`.
 */
struct LensFlare: View {
    let sun: CGPoint
    let middle: CGPoint
    let scale: Double
    let on: Double

    private struct Ghost {
        let at: Double
        let size: Double
        let strength: Double
        let tint: (Double, Double, Double)
        var iris = false
    }

    private static let ghosts: [Ghost] = [
        Ghost(at: 0.42, size: 9, strength: 0.2, tint: (255, 236, 196)),
        Ghost(at: 0.78, size: 18, strength: 0.09, tint: (196, 255, 222), iris: true),
        Ghost(at: 1.22, size: 36, strength: 0.07, tint: (176, 214, 255)),
        Ghost(at: 1.58, size: 15, strength: 0.13, tint: (255, 208, 168)),
        Ghost(at: 1.96, size: 26, strength: 0.06, tint: (214, 192, 255), iris: true),
    ]

    /** Stronger than the card's: there is no movement to catch the eye. */
    private static let boost = 1.3

    var body: some View {
        let veil = Color(red: 1, green: 248 / 255, blue: 228 / 255)
        ZStack {
            Circle()
                .fill(RadialGradient(
                    stops: [
                        .init(color: veil.opacity(0.12 * on), location: 0),
                        .init(color: veil.opacity(0), location: 1),
                    ],
                    center: .center, startRadius: 0, endRadius: 110 * scale
                ))
                .frame(width: 220 * scale, height: 220 * scale)
                .position(sun)
                .blendMode(.screen)
            ForEach(Array(Self.ghosts.enumerated()), id: \.offset) { _, ghost in
                let d = max(5, ghost.size * scale)
                let s = ghost.strength * Self.boost * on
                let tint = Color(red: ghost.tint.0 / 255, green: ghost.tint.1 / 255, blue: ghost.tint.2 / 255)
                let fill = RadialGradient(
                    stops: [
                        .init(color: tint.opacity(s * 0.55), location: 0),
                        .init(color: tint.opacity(s * 0.7), location: 0.62),
                        .init(color: tint.opacity(s), location: 0.82),
                        .init(color: tint.opacity(0), location: 1),
                    ],
                    center: .center, startRadius: 0, endRadius: d / 2
                )
                Group {
                    if ghost.iris {
                        Rectangle().fill(fill).clipShape(Iris())
                    } else {
                        Circle().fill(fill)
                    }
                }
                .frame(width: d, height: d)
                .position(
                    x: sun.x + (middle.x - sun.x) * ghost.at,
                    y: sun.y + (middle.y - sun.y) * ghost.at
                )
                .blendMode(.screen)
            }
        }
    }
}

/**
 * Sea's lens flare (MEL-405), softer than Sky's `LensFlare`: a glow about the
 * sun, then a few ghosts on the line from the sun through the widget's
 * middle and on past it, as a lens throws them. Each is blurred, sized from
 * the widget rather than in points, and they differ - a bright speck, rings
 * with a coloured edge, a faint wide halo - so they read as light in the
 * glass, not a row of discs.
 */
struct SeaLensFlare: View {
    let sun: CGPoint
    let size: CGSize
    let on: Double
    /** The disc's radius and the horizon, in points; a 0 radius draws no core. */
    var radius: Double = 0
    var horizon: Double = 0
    /** The sun's real height in the sky, in degrees: it reddens low down. */
    var elevation: Double = 90

    private enum Kind { case speck, ring, haze, iris }

    private struct Ghost {
        let at: Double
        /** Diameter, as a share of the widget's shorter side. */
        let size: Double
        let strength: Double
        let kind: Kind
    }

    private static let ghosts: [Ghost] = [
        Ghost(at: 0.38, size: 0.035, strength: 0.30, kind: .speck),
        Ghost(at: 0.72, size: 0.16, strength: 0.10, kind: .ring),
        Ghost(at: 1.12, size: 0.07, strength: 0.10, kind: .iris),
        Ghost(at: 1.38, size: 0.30, strength: 0.05, kind: .haze),
        Ghost(at: 1.75, size: 0.045, strength: 0.18, kind: .speck),
        Ghost(at: 2.1, size: 0.34, strength: 0.05, kind: .ring),
    ]

    var body: some View {
        let short = min(size.width, size.height)
        let middle = CGPoint(x: size.width / 2, y: size.height / 2)
        ZStack {
            // No glow about the sun: it looked fake.
            // The disc's core, solid white with a short soft edge that
            // warms a little low down, above the horizon only.
            if radius > 0 {
                let high = min(1, max(0, elevation / 8))
                let mix = { (a: (Double, Double, Double), b: (Double, Double, Double)) in
                    Color(red: a.0 + (b.0 - a.0) * high, green: a.1 + (b.1 - a.1) * high,
                          blue: a.2 + (b.2 - a.2) * high)
                }
                let rim = mix((1, 0.8, 0.6), (1, 0.93, 0.82))
                Circle()
                    .fill(RadialGradient(
                        // Solid across the disc: part see-through, the
                        // give-way's grey showed through and it looked beige.
                        // A crisp edge looked cut out, so it softens just
                        // past the disc.
                        stops: [
                            .init(color: .white, location: 0),
                            .init(color: .white, location: 0.72),
                            .init(color: rim.opacity(0.6), location: 0.83),
                            .init(color: rim.opacity(0), location: 1),
                        ],
                        center: .center, startRadius: 0, endRadius: radius * 1.2
                    ))
                    .frame(width: radius * 2.4, height: radius * 2.4)
                    .position(sun)
                    .opacity(on)
                    .mask(alignment: .top) {
                        Rectangle().frame(height: max(0, horizon))
                    }
            }
            ForEach(Array(Self.ghosts.enumerated()), id: \.offset) { _, ghost in
                let d = max(4, ghost.size * short)
                ghostView(ghost, s: ghost.strength * on)
                    .frame(width: d, height: d)
                    .blur(radius: ghost.kind == .speck ? d * 0.15 : d * 0.06)
                    .position(
                        x: sun.x + (middle.x - sun.x) * ghost.at,
                        y: sun.y + (middle.y - sun.y) * ghost.at
                    )
                    .blendMode(.screen)
            }
        }
        .allowsHitTesting(false)
    }

    @ViewBuilder private func ghostView(_ ghost: Ghost, s: Double) -> some View {
        let blue = Color(red: 0.62, green: 0.82, blue: 1)
        let rose = Color(red: 1, green: 0.74, blue: 0.62)
        let green = Color(red: 0.72, green: 1, blue: 0.84)
        switch ghost.kind {
        case .speck:
            Circle().fill(RadialGradient(
                stops: [
                    .init(color: Color.white.opacity(s), location: 0),
                    .init(color: rose.opacity(s * 0.4), location: 0.5),
                    .init(color: rose.opacity(0), location: 1),
                ],
                center: .center, startRadius: 0, endRadius: ghost.size * min(size.width, size.height) / 2
            ))
        case .ring:
            // A faint inside and a rim that runs blue to rose, as glass
            // splits it.
            Circle().fill(RadialGradient(
                stops: [
                    .init(color: blue.opacity(s * 0.15), location: 0),
                    .init(color: blue.opacity(s * 0.25), location: 0.7),
                    .init(color: blue.opacity(s), location: 0.84),
                    .init(color: rose.opacity(s), location: 0.92),
                    .init(color: rose.opacity(0), location: 1),
                ],
                center: .center, startRadius: 0, endRadius: ghost.size * min(size.width, size.height) / 2
            ))
        case .haze:
            Circle().fill(RadialGradient(
                stops: [
                    .init(color: green.opacity(s), location: 0),
                    .init(color: green.opacity(s * 0.6), location: 0.6),
                    .init(color: green.opacity(0), location: 1),
                ],
                center: .center, startRadius: 0, endRadius: ghost.size * min(size.width, size.height) / 2
            ))
        case .iris:
            Rectangle().fill(RadialGradient(
                stops: [
                    .init(color: rose.opacity(s * 0.35), location: 0),
                    .init(color: rose.opacity(s * 0.7), location: 1),
                ],
                center: .center, startRadius: 0, endRadius: ghost.size * min(size.width, size.height) / 2
            )).clipShape(Iris())
        }
    }
}

/** The camera's iris, as the card clips it: a hexagon. */
private struct Iris: Shape {
    func path(in rect: CGRect) -> Path {
        let p = { (x: Double, y: Double) in CGPoint(x: rect.minX + x * rect.width, y: rect.minY + y * rect.height) }
        var path = Path()
        path.move(to: p(0.25, 0.03))
        path.addLine(to: p(0.75, 0.03))
        path.addLine(to: p(1, 0.5))
        path.addLine(to: p(0.75, 0.97))
        path.addLine(to: p(0.25, 0.97))
        path.addLine(to: p(0, 0.5))
        path.closeSubpath()
        return path
    }
}

/** What each family draws, given everything explicitly. */
struct PrayerWidgetContent: View {
    let entry: PrayerEntry
    let family: WidgetFamily
    let colors: WidgetColors

    var body: some View {
        Group { content }
            // Dynamic Type, as far as this family has room for (MEL-105).
            .dynamicTypeSize(...family.largestTypeSize)
    }

    @ViewBuilder private var content: some View {
        switch entry.content {
        case .empty:
            EmptyContent(family: family, colors: colors, note: entry.note)
        case .times(let times):
            switch family {
            case .systemSmall:
                SmallContent(times: times, settings: entry.settings, colors: colors)
            case .systemMedium:
                MediumContent(times: times, settings: entry.settings, colors: colors)
            case .systemLarge, .systemExtraLarge:
                if entry.sky?.sea != nil {
                    SeaLargeContent(times: times, settings: entry.settings, colors: colors)
                } else {
                    LargeContent(times: times, settings: entry.settings, colors: colors)
                }
            case .accessoryRectangular:
                RectangularContent(times: times, settings: entry.settings)
            case .accessoryCircular:
                CircularContent(times: times, settings: entry.settings)
            case .accessoryInline:
                InlineContent(times: times, settings: entry.settings)
                    .widgetURL(noticeURL(times))
            default:
                SmallContent(times: times, settings: entry.settings, colors: colors)
            }
        }
    }
}

extension WidgetFamily {
    /**
     * The largest Dynamic Type size a family's text follows (MEL-105).
     *
     * A widget does not grow with its text, so past a point a larger size
     * only cuts it off: at the largest accessibility size the medium widget's
     * times lost their minutes. Each cap is the largest size at which
     * WidgetFitTests finds nothing cut off, on the smallest phone and the
     * largest, at every size up to the largest accessibility one. One size
     * more and the SE's medium widget cuts its names and times, and its
     * small widget "Maghrib in".
     */
    var largestTypeSize: DynamicTypeSize {
        switch self {
        case .systemSmall: return .xxLarge
        case .systemMedium: return .xLarge
        case .systemLarge, .systemExtraLarge: return .xxxLarge
        case .accessoryRectangular: return .xxxLarge
        default: return .xxxLarge
        }
    }
}

// MARK: - Shared pieces

/** "Asr in", "Asr at" or just "Asr", to sit above whichever countdown is shown. */
private func label(_ times: PrayerEntry.Times, _ countdown: WidgetSettings.Countdown) -> String {
    switch countdown {
    case .seconds, .minutes: return "\(times.nextName) in"
    case .time: return "\(times.nextName) at"
    case .none: return times.nextName
    }
}

/** "1h 23m", "23 min" under the hour, and "<1 min" in the last one. */
func minutesText(_ minutes: Int) -> String {
    let hours = minutes / 60
    let rest = minutes % 60
    if hours > 0 { return "\(hours)h \(rest)m" }
    return rest > 0 ? "\(rest) min" : "<1 min"
}

/** The countdown in whichever form was chosen; for `.none`, the time. */
private struct Countdown: View {
    @Environment(\.countdownFrozenAt) private var frozenAt
    let times: PrayerEntry.Times
    let mode: WidgetSettings.Countdown
    /**
     * How far the big countdown may shrink. On the smallest phones a small
     * widget is narrower than "12:18:00" at full size - after Isha, with
     * tomorrow's Fajr hours away - and shrinking is better than "12:1…".
     */
    var minimumScale: CGFloat = 0.7

    var body: some View {
        switch mode {
        case .seconds:
            // Timer text takes all the width it is offered; the alignment is
            // what keeps it where the layout puts it.
            countdownText(to: times.nextAt, frozenAt: frozenAt)
                .multilineTextAlignment(.leading)
                .shrinkable("countdown", minimumScale: minimumScale)
        case .minutes:
            Text(minutesText(times.minutesLeft)).shrinkable("countdown", minimumScale: minimumScale)
        case .time, .none:
            Text(times.nextTime).shrinkable("countdown", minimumScale: minimumScale)
        }
    }
}

/** The next prayer's name in the highlight colour, or plain if there is none. */
private struct NextPill: View {
    let text: String
    let colors: WidgetColors

    var body: some View {
        if let accent = colors.accent {
            Text(text)
                .fitProbe("label")
                .foregroundStyle(colors.onAccent)
                .padding(.horizontal, 8)
                .padding(.vertical, 2)
                .background(Capsule().fill(accent))
                .widgetAccentable()
        } else {
            Text(text).fitProbe("label").foregroundStyle(colors.primary)
        }
    }
}

/**
 * The app fades every strip cell but the next prayer, name and time together
 * (PrayerDayCard.css) - the passed ones and the ones still to come alike: to
 * 0.6, or on Sea only as far as its words can spare. The widgets have the
 * same rule; keeping it in one place makes the value testable and the two
 * home-screen strips agree.
 */
func stripCellOpacity(isNext: Bool, fade: Double = SkyState.stripFade) -> Double { isNext ? 1 : fade }

/**
 * The lock screen's line under the countdown: "London · 22 Jumada II", or
 * whichever half is wanted, or nothing. The Gregorian date is left to the
 * lock screen's own clock; the Hijri date is not there (MEL-394).
 */
private func placeLine(_ times: PrayerEntry.Times, _ settings: WidgetSettings) -> String? {
    let parts = [settings.showLocation ? times.location : nil, times.hijriLabel].compactMap { $0 }
    return parts.isEmpty ? nil : parts.joined(separator: " · ")
}

private struct EmptyContent: View {
    let family: WidgetFamily
    let colors: WidgetColors
    var note: String? = nil

    var body: some View {
        switch family {
        case .accessoryInline:
            Text("Open Prayer Times")
        case .accessoryCircular:
            Image(systemName: "clock")
        case .accessoryRectangular:
            VStack(alignment: .leading) {
                Text("No times").font(.headline)
                Text("Open the app").font(.caption)
            }
        default:
            VStack(spacing: 4) {
                Text("No times").font(.headline).foregroundStyle(colors.primary)
                Text("Open the app").font(.caption).foregroundStyle(colors.secondary)
                #if DEBUG
                if let note {
                    Text(note).font(.caption2).foregroundStyle(.red)
                        .multilineTextAlignment(.center)
                }
                #endif
            }
        }
    }
}

// MARK: - Home screen

/** Where a tap goes while the widget points at the app's question: Home. */
private func noticeURL(_ times: PrayerEntry.Times) -> URL? {
    times.askSlot == nil ? nil : URL(string: "belfastsalah://home")
}

/**
 * A date line, or the ask notice's pill when this slot is carrying it
 * (MEL-393). On Sky and Sea the pill is glass and the words are the sky's
 * own colour: white from Maghrib, and black on a pale daytime sky, since a
 * notice lasts until the next Maghrib.
 * A greeting is the crescent and the words, with no pill.
 */
private struct DateLine: View {
    let text: String
    let slot: String
    let times: PrayerEntry.Times
    let colors: WidgetColors
    let probe: String
    let minimumScale: Double

    var body: some View {
        let asking = times.askSlot == slot
        let line = Text(text)
            .font(.caption.weight(asking ? .semibold : .regular))
            .foregroundStyle(asking ? ink : colors.secondary)
            .lineLimit(1)
            .shrinkable(probe, minimumScale: minimumScale)
        if asking {
            line
                .padding(.horizontal, 8)
                .padding(.vertical, 1)
                .background(Capsule().fill(fill))
                .widgetURL(noticeURL(times))
        } else {
            line
        }
    }

    private var ink: Color { colors.sky == nil ? colors.onAccent : colors.primary }
    private var fill: Color {
        if let sky = colors.sky { return Color.white.opacity(sky.lightText ? 0.22 : 0.55) }
        return colors.accent ?? Color.white.opacity(0.22)
    }
}

private struct SmallContent: View {
    let times: PrayerEntry.Times
    let settings: WidgetSettings
    let colors: WidgetColors

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            NextPill(text: label(times, settings.countdown), colors: colors)
                .font(.subheadline.weight(.semibold))
            Countdown(times: times, mode: settings.countdown)
                .font(.system(size: 30, weight: .semibold, design: .rounded))
                .monospacedDigit()
                .foregroundStyle(colors.primary)
            Spacer(minLength: 0)
            if settings.countdown == .seconds || settings.countdown == .minutes {
                Text(times.nextTime)
                    .font(.headline)
                    .foregroundStyle(colors.primary)
                    .fitProbe("time")
            }
            if settings.showLocation {
                Text(times.location).font(.caption).foregroundStyle(colors.secondary).fitProbe("location")
            }
            if settings.showDate {
                // The weekday and years can make a date wider than there is
                // room for (MEL-394): it shrinks rather than being cut.
                DateLine(
                    text: times.dateLabel, slot: "main", times: times, colors: colors,
                    probe: "date", minimumScale: smallDateMinimumScale
                )
                if let other = times.otherDate {
                    DateLine(
                        text: other, slot: "other", times: times, colors: colors,
                        probe: "date.other", minimumScale: smallDateMinimumScale
                    )
                }
            }
        }
        .lineLimit(1)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

/** The countdown on the left, where and when on the right. */
private struct Header: View {
    let times: PrayerEntry.Times
    let settings: WidgetSettings
    let colors: WidgetColors

    var body: some View {
        HStack(alignment: .top) {
            VStack(alignment: .leading, spacing: 4) {
                NextPill(text: label(times, settings.countdown), colors: colors)
                    .font(.subheadline.weight(.semibold))
                Countdown(times: times, mode: settings.countdown)
                    .font(.system(size: 28, weight: .semibold, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(colors.primary)
            }
            // The countdown first: a long date gives way to it (MEL-394).
            .layoutPriority(1)
            Spacer(minLength: 8)
            VStack(alignment: .trailing, spacing: 2) {
                if settings.showLocation {
                    Text(times.location).font(.subheadline.weight(.medium))
                        .foregroundStyle(colors.primary).fitProbe("location")
                }
                if settings.showDate {
                    DateLine(
                        text: times.dateLabel, slot: "main", times: times, colors: colors,
                        probe: "date", minimumScale: dateMinimumScale
                    )
                    if let other = times.otherDate {
                        DateLine(
                            text: other, slot: "other", times: times, colors: colors,
                            probe: "date.other", minimumScale: dateMinimumScale
                        )
                    }
                }
            }
        }
        .lineLimit(1)
    }
}

private struct MediumContent: View {
    let times: PrayerEntry.Times
    let settings: WidgetSettings
    let colors: WidgetColors

    var body: some View {
        VStack(spacing: 0) {
            Header(times: times, settings: settings, colors: colors)
            Spacer(minLength: 6)
            HStack(spacing: 2) {
                ForEach(Array(times.prayers.enumerated()), id: \.offset) { index, prayer in
                    let next = index == times.nextIndex
                    VStack(spacing: 2) {
                        // Six to a row: "Maghrib" fills its column on a small
                        // phone at a larger text size, so names may shrink a
                        // little rather than be cut.
                        Text(prayer.name).font(.caption2)
                            .shrinkable("name.\(index)", minimumScale: 0.8)
                        Text(prayer.time).font(.footnote.weight(.semibold)).monospacedDigit()
                            .fitProbe("time.\(index)")
                    }
                    .lineLimit(1)
                    .foregroundStyle(next && colors.accent != nil ? colors.onAccent : colors.primary)
                    .opacity(stripCellOpacity(isNext: next, fade: colors.stripFade))
                    .padding(.vertical, 5)
                    .frame(maxWidth: .infinity)
                    .background {
                        if next, let accent = colors.accent {
                            RoundedRectangle(cornerRadius: 8).fill(accent).widgetAccentable()
                        }
                    }
                }
            }
        }
    }
}

private struct LargeContent: View {
    let times: PrayerEntry.Times
    let settings: WidgetSettings
    let colors: WidgetColors

    var body: some View {
        VStack(spacing: 0) {
            Header(times: times, settings: settings, colors: colors)
            Spacer(minLength: 10)
            VStack(spacing: 4) {
                ForEach(Array(times.prayers.enumerated()), id: \.offset) { index, prayer in
                    let next = index == times.nextIndex
                    HStack {
                        Text(prayer.name).font(.body.weight(next ? .semibold : .regular))
                            .fitProbe("name.\(index)")
                        Spacer()
                        Text(prayer.time).font(.body.weight(.semibold)).monospacedDigit()
                            .fitProbe("time.\(index)")
                    }
                    .lineLimit(1)
                    .foregroundStyle(next && colors.accent != nil ? colors.onAccent : colors.primary)
                    .opacity(stripCellOpacity(isNext: next, fade: colors.stripFade))
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .background {
                        if next, let accent = colors.accent {
                            RoundedRectangle(cornerRadius: 10).fill(accent).widgetAccentable()
                        }
                    }
                }
            }
        }
    }
}

/**
 * The large widget on Sea, laid out as the app's day card (MEL-405): the
 * countdown at the top, open sky in the middle for the sun to travel, and
 * the six as a strip of two rows of three on the horizon
 * (`SeaPainter.horizon(for: .systemLarge)`). As a list, the sea filled two
 * thirds of the widget and the sun's path on the water ran down through
 * every row.
 */
private struct SeaLargeContent: View {
    let times: PrayerEntry.Times
    let settings: WidgetSettings
    let colors: WidgetColors

    var body: some View {
        VStack(spacing: 0) {
            Header(times: times, settings: settings, colors: colors)
            Spacer(minLength: 10)
            VStack(spacing: 6) {
                ForEach([0, 3], id: \.self) { start in
                    HStack(spacing: 6) {
                        ForEach(start..<min(start + 3, times.prayers.count), id: \.self) { index in
                            cell(index)
                        }
                    }
                }
            }
        }
    }

    private func cell(_ index: Int) -> some View {
        let prayer = times.prayers[index]
        let next = index == times.nextIndex
        return VStack(spacing: 1) {
            Text(prayer.name).font(.subheadline.weight(next ? .semibold : .regular))
                .fitProbe("name.\(index)")
            Text(prayer.time).font(.title3.weight(.semibold)).monospacedDigit()
                .fitProbe("time.\(index)")
        }
        .lineLimit(1)
        .foregroundStyle(next && colors.accent != nil ? colors.onAccent : colors.primary)
        .opacity(stripCellOpacity(isNext: next, fade: colors.stripFade))
        .padding(.vertical, 6)
        .frame(maxWidth: .infinity)
        .background {
            if next, let accent = colors.accent {
                RoundedRectangle(cornerRadius: 14).fill(accent).widgetAccentable()
            }
        }
    }
}

// MARK: - Lock screen
//
// No colours here: iOS draws lock screen widgets in its own tint.

private struct RectangularContent: View {
    let times: PrayerEntry.Times
    let settings: WidgetSettings

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(label(times, settings.countdown)).font(.headline).fitProbe("label")
            Countdown(times: times, mode: settings.countdown)
                .font(.title3.weight(.semibold))
                .monospacedDigit()
            if let line = placeLine(times, settings) {
                // "London · Dhul Hijjah tomorrow? ›" is the widest this line
                // gets (MEL-393), past "London · 30 Dhu al-Qaʿdah". On an SE
                // at the largest sizes it needs the small widget's floor.
                Text(line).font(.caption).foregroundStyle(.secondary)
                    .shrinkable("location", minimumScale: smallDateMinimumScale)
            }
        }
        .lineLimit(1)
        .frame(maxWidth: .infinity, alignment: .leading)
        .widgetURL(noticeURL(times))
    }
}

private struct CircularContent: View {
    @Environment(\.countdownFrozenAt) private var frozenAt
    let times: PrayerEntry.Times
    let settings: WidgetSettings

    var body: some View {
        VStack(spacing: 0) {
            Text(times.nextName).font(.system(size: 12, weight: .semibold)).fitProbe("label")
            Group {
                switch settings.countdown {
                case .seconds:
                    countdownText(to: times.nextAt, frozenAt: frozenAt).multilineTextAlignment(.center)
                case .minutes:
                    Text(minutesText(times.minutesLeft))
                case .time, .none:
                    Text(times.nextTime)
                }
            }
            .font(.system(size: 12, weight: .medium))
            .monospacedDigit()
            .fitProbe("countdown")
        }
        .lineLimit(1)
        .minimumScaleFactor(0.6)
    }
}

private struct InlineContent: View {
    @Environment(\.countdownFrozenAt) private var frozenAt
    let times: PrayerEntry.Times
    let settings: WidgetSettings

    var body: some View {
        // "Fajr 6:32 · 22 Jumada II", when the Calendar shows the Hijri date.
        let hijri = times.hijriLabel.map { " · \($0)" } ?? ""
        switch settings.countdown {
        case .seconds:
            Text("\(times.nextName) in ") + countdownText(to: times.nextAt, frozenAt: frozenAt) + Text(hijri)
        case .minutes:
            Text("\(times.nextName) in \(minutesText(times.minutesLeft))\(hijri)")
        case .time, .none:
            Text("\(times.nextName) \(times.nextTime)\(hijri)")
        }
    }
}

/**
 * How far a date may shrink to fit beside the rest, as Android's
 * WidgetRenderer.fitDates lets it: only a weekday and years make one that
 * long (MEL-394).
 */
private let dateMinimumScale: CGFloat = 0.6
/**
 * The small widget's date, and the lock screen's "London · …" line. An SE
 * at its largest text needs half size once that line is
 * "Dhul Hijjah tomorrow? ›" (MEL-393).
 */
private let smallDateMinimumScale: CGFloat = 0.5

private struct CountdownFrozenAtKey: EnvironmentKey {
    static let defaultValue: Date? = nil
}

extension EnvironmentValues {
    /**
     * The moment the countdown is drawn as of, instead of the real clock.
     * Nil on a home screen, where it ticks. Tests set it to the entry's own
     * moment: a live timer reads the clock whenever it happens to be drawn,
     * so a snapshot of it came out a second apart depending on how long the
     * drawing took.
     */
    var countdownFrozenAt: Date? {
        get { self[CountdownFrozenAtKey.self] }
        set { self[CountdownFrozenAtKey.self] = newValue }
    }
}

/**
 * The ticking countdown to `target`, or, with `frozenAt`, the text it shows
 * at that moment: "1:02:00", "4:05", truncated as the timer is. Outside
 * WidgetKit a paused `Text(timerInterval:pauseTime:)` still follows the real
 * clock, so the frozen form is a plain string.
 */
func countdownText(to target: Date, frozenAt: Date?) -> Text {
    guard let frozenAt else { return Text(target, style: .timer) }
    let total = max(0, Int(target.timeIntervalSince(frozenAt).rounded(.down)))
    let (hours, minutes, seconds) = (total / 3600, total / 60 % 60, total % 60)
    return Text(hours > 0
        ? String(format: "%d:%02d:%02d", hours, minutes, seconds)
        : String(format: "%d:%02d", minutes, seconds))
}
