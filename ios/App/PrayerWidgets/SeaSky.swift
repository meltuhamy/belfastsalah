import Foundation
import simd
import UIKit
import WidgetKit

/**
 * Sea (Sky V2) on the widgets, as the day card draws it: the model from
 * src/lib/realSky.ts, ported line by line (RealSky), and a CPU copy of the
 * atmosphere and sea in src/lib/realSkyShader.ts (SeaPainter).
 *
 * The card draws this with three.js. A widget cannot run WebGL, so the same
 * single-scattering atmosphere, dawn, red twilight, sun bloom and sea glint
 * are worked out here at a small resolution and scaled up. Everything the
 * painter is told comes from RealSky, which the fixtures under
 * fixtures/real-sky hold in step with the app (RealSkyTests).
 *
 * Angles are degrees and instants epoch milliseconds throughout, as in the
 * port on Android (RealSky.kt, SeaPainter.kt).
 */

/** Where a timetable's sky is seen from: realSky.ts's SKY_PLACES. */
struct Place: Codable, Equatable {
    let lat: Double
    let lon: Double
}

/** The times around a day the sky is fitted to: SkyTimes in realSky.ts. */
struct SkyTimes: Equatable {
    let prevIsha: Int64
    let fajr: Int64
    let shuruq: Int64
    let duhr: Int64
    let asr: Int64
    let maghrib: Int64
    let isha: Int64
    let nextFajr: Int64

    var anchors: [Int64] { [prevIsha, fajr, shuruq, maghrib, isha, nextFajr] }
}

/** The sun as drawn. */
struct ShownSun: Equatable {
    let el: Double
    let discEl: Double
    let az: Double
    let trueEl: Double
}

/** A direction in the sky. */
struct SkyPosition: Equatable {
    let el: Double
    let az: Double
}

/** Everything the atmosphere is told about the moment. */
struct SkyMoment: Equatable {
    let sun: ShownSun
    let bearing: Double
    let exposure: Double
    let fajrAge: Double
    let dusk: Double
    let stars: Double
    /**
     * The disc's angular radius: `RealSky.sunRadius` unless the sun size
     * prototype (MEL-405, WidgetSunSize) says otherwise. Not in realSky.ts's
     * moment: the card works it out each frame.
     */
    var sunRadius: Double = RealSky.sunRadius
    /**
     * How far `RealSky.underCeiling` moved the disc for the box it is drawn
     * in (MEL-405): the sky's glow is centred on the disc where it is drawn,
     * `sun.el + squeeze`, as the card's `uGlow`, while its colours keep the
     * real sun. 0 until a box is known.
     */
    var squeeze: Double = 0
}

/** The moment Sea draws, and where it is seen from. */
struct SeaScene: Equatable {
    let at: Int64
    let moment: SkyMoment
    let times: SkyTimes
    let place: Place
}

enum RealSky {

    static let sunRadius = 1.6
    static let fieldOfView = 130.0
    static let haze = 1.1
    static let bloom = 0.35
    static let wind = 2.0
    static let fajrAngle = -18.0
    static let ishaAngle = -17.0

    private static let rad = Double.pi / 180
    private static let minute = 60_000.0
    private static let day = 86_400_000.0

    /** The sky's plan, from a payload's ten point times. */
    static func skyTimesFor(_ days: [[Int64]], index: Int) -> SkyTimes? {
        guard days.indices.contains(index), days[index].count >= 9 else { return nil }
        let day = days[index]
        let previous = days.indices.contains(index - 1) ? days[index - 1] : nil
        let next = days.indices.contains(index + 1) ? days[index + 1] : nil
        let fajr = day[1]
        let isha = day[8]
        return SkyTimes(
            prevIsha: previous.flatMap { $0.count > 8 ? $0[8] : nil } ?? (isha - Int64(self.day)),
            fajr: fajr,
            shuruq: day[2],
            duhr: day[4],
            asr: day[5],
            maghrib: day[7],
            isha: isha,
            nextFajr: next.flatMap { $0.count > 1 ? $0[1] : nil } ?? (fajr + Int64(self.day))
        )
    }

    /** The real sun's height and bearing, without refraction. */
    static func sunPosition(_ at: Double, _ place: Place) -> SkyPosition {
        let d = at / day + 2440587.5 - 2451545.0
        let g = (357.529 + 0.98560028 * d) * rad
        let q = 280.459 + 0.98564736 * d
        let l = (q + 1.915 * sin(g) + 0.02 * sin(2 * g)) * rad
        let e = (23.439 - 0.00000036 * d) * rad
        let ra = atan2(cos(e) * sin(l), cos(l))
        let dec = asin(sin(e) * sin(l))
        let gmst = ((18.697374558 + 24.06570982441908 * d).truncatingRemainder(dividingBy: 24) + 24)
            .truncatingRemainder(dividingBy: 24)
        let h = (gmst * 15 + place.lon) * rad - ra
        let lat = place.lat * rad
        let el = asin(sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(h))
        let az = atan2(
            -sin(h) * cos(dec),
            sin(dec) * cos(lat) - cos(dec) * sin(lat) * cos(h)
        )
        return SkyPosition(el: el / rad, az: (az / rad + 360).truncatingRemainder(dividingBy: 360))
    }

    /** The sun as drawn, kept to the timetable's anchors. */
    static func shownSun(
        _ now: Double,
        _ times: SkyTimes,
        _ place: Place,
        radius: Double = sunRadius
    ) -> ShownSun {
        let real = sunPosition(now, place)
        func trueAt(_ t: Int64) -> Double { sunPosition(Double(t), place).el }
        let anchors = times.anchors
        let targets = [ishaAngle, fajrAngle, -radius, -radius, ishaAngle, fajrAngle]
        let offsets = anchors.enumerated().map { targets[$0.offset] - trueAt($0.element) }
        let el = real.el + between(now, anchors, offsets)
        return ShownSun(
            el: el,
            discEl: el + shuruqLift((now - Double(times.shuruq)) / minute, radius: radius),
            az: real.az,
            trueEl: real.el
        )
    }

    /**
     * Where a disc of `radius` is drawn (MEL-405, realSky.ts `discElFor`):
     * its upper edge breaks the horizon at Shuruq and has gone under it at
     * Maghrib whatever its size. The sky stays lit from `el`, the usual sun's.
     * With a sink (`WidgetSunSink`) it rises slowly after Shuruq and is held
     * clear of the sea until it sinks before Maghrib, as on the card.
     */
    static func discElFor(
        _ now: Double, _ times: SkyTimes, el: Double, radius: Double, sink: WidgetSunSink? = nil
    ) -> Double {
        let rise = sink.map { shuruqRise(now, times, radius: radius, sink: $0) }
            ?? shuruqLift((now - Double(times.shuruq)) / minute, radius: radius)
        let lift = sink.map { maghribLift(now, times, radius: radius, sink: $0) } ?? 0
        return el + sunRadius - radius + rise + lift
    }

    /**
     * How far the disc is lifted after Shuruq when the sun sets slowly too
     * (realSky.ts `shuruqRise`): Shuruq's lift eased in over as long as the
     * sink takes, held until Duhr and given back over the hour after it.
     */
    static func shuruqRise(_ now: Double, _ times: SkyTimes, radius: Double, sink: WidgetSunSink) -> Double {
        let minutes = (now - Double(times.shuruq)) / minute
        if !(minutes > 0) { return 0 }
        let lift = 2 * radius + 1
        let rise = sink.seconds / 60
        if minutes < rise {
            let x = minutes / rise
            return lift * (x * x * (3 - 2 * x) + x * (2 - x)) / 2
        }
        let afterDuhr = (now - Double(times.duhr)) / minute
        return lift * min(1, max(0, 1 - afterDuhr / 60))
    }

    /**
     * How far the disc is lifted before Maghrib (realSky.ts `maghribLift`):
     * growing as the square of the time from Duhr to keep it wholly above
     * the sea, then eased away over the sink to nothing at Maghrib.
     */
    static func maghribLift(_ now: Double, _ times: SkyTimes, radius: Double, sink: WidgetSunSink) -> Double {
        let maghrib = Double(times.maghrib), duhr = Double(times.duhr)
        if !(sink.seconds > 0) || now >= maghrib || now <= duhr { return 0 }
        let lift = 2 * radius + 1
        let start = maghrib - sink.seconds * 1000
        if now >= start { return lift * sink.eased((maghrib - now) / (sink.seconds * 1000)) }
        let u = max(0, (now - duhr) / max(1, start - duhr))
        return lift * u * u
    }

    /**
     * The share of the sky, from the horizon to the top, that the disc may
     * reach (MEL-405, realSky.ts `SUN_CEILING`): a ceiling in degrees.
     */
    static let sunCeiling = 0.75

    static func ceilingFor(_ skyHeight: Double, share: Double = sunCeiling) -> Double {
        skyHeight * share
    }

    /**
     * The disc's arc squeezed under its ceiling (realSky.ts `underCeiling`):
     * where it always was up to a couple of degrees over its radius, so
     * Shuruq and Maghrib do not move, and above that compressed towards a
     * degree under the ceiling, never reaching it. A widget's sky is
     * shallower than the card's, so without it the midday sun left the
     * widget altogether.
     */
    static func underCeiling(_ discEl: Double, radius: Double, ceiling: Double?) -> Double {
        guard let ceiling, ceiling.isFinite else { return discEl }
        let limit = max(ceiling - 1 - radius, radius + 1.5)
        let knee = min(radius + 2, limit - 0.5)
        if discEl <= knee { return discEl }
        let room = limit - knee
        return knee + room * (1 - exp(-(discEl - knee) / room))
    }

    /**
     * The moment as drawn in a box whose sky, horizon to top, is `width` x
     * `skyHeight` (any unit, the same both ways): the disc under that sky's
     * ceiling, and the glow following it. RealSky.kt's inBox.
     */
    static func inBox(_ moment: SkyMoment, width: Double, skyHeight: Double) -> SkyMoment {
        let degrees = skyHeight * degreesPerPixel(width, skyHeight)
        let shown = underCeiling(moment.sun.discEl, radius: moment.sunRadius, ceiling: ceilingFor(degrees))
        var boxed = SkyMoment(
            sun: ShownSun(el: moment.sun.el, discEl: shown, az: moment.sun.az, trueEl: moment.sun.trueEl),
            bearing: moment.bearing,
            exposure: moment.exposure,
            fajrAge: moment.fajrAge,
            dusk: moment.dusk,
            stars: moment.stars
        )
        boxed.sunRadius = moment.sunRadius
        boxed.squeeze = moment.squeeze + shown - moment.sun.discEl
        return boxed
    }

    static func shuruqLift(_ minutes: Double, radius: Double = sunRadius) -> Double {
        let lift = 2 * radius + 1
        if !(minutes > 0) { return 0 }
        if minutes < 1 { return lift * minutes * minutes * (3 - 2 * minutes) }
        return lift * max(0, 1 - (minutes - 1) / 60)
    }

    static func prayerInstants(_ times: SkyTimes) -> [Double] {
        [
            Double(times.fajr), Double(times.shuruq), Double(times.duhr),
            Double(times.asr), Double(times.maghrib), Double(times.isha),
        ]
    }

    /** The bearing at the middle of the widget. */
    static func viewBearing(
        _ now: Double,
        _ times: SkyTimes,
        _ place: Place,
        _ columns: [Double],
        span: Double = fieldOfView
    ) -> Double {
        let prayers = prayerInstants(times)
        func az(_ t: Double) -> Double { sunPosition(t, place).az }
        func facing(_ t: Double, _ column: Double) -> Double {
            az(t) - (column - 0.5) * span
        }
        if now >= Double(times.fajr) && now <= Double(times.isha) {
            for i in 0..<5 where now <= prayers[i + 1] {
                let f = (now - prayers[i]) / (prayers[i + 1] - prayers[i])
                let x = lerp(columns[i], columns[i + 1], f)
                return az(now) - (x - 0.5) * span
            }
        }
        let isha: Double
        let fajr: Double
        if now < Double(times.fajr) {
            isha = Double(times.prevIsha)
            fajr = Double(times.fajr)
        } else {
            isha = Double(times.isha)
            fajr = Double(times.nextFajr)
        }
        return lerp(
            facing(isha, columns[5]),
            facing(fajr, columns[0]),
            clamp((now - isha) / (fajr - isha), 0, 1)
        )
    }

    /** The six dots' places across the widget, as shares of its width. */
    static func layoutColumns(inset: Double = 0.04) -> [Double] {
        (0..<6).map { inset + (Double($0) + 0.5) / 6 * (1 - 2 * inset) }
    }

    /** Where a direction in the sky is in the widget, in points from its top left. */
    static func onCard(
        _ el: Double,
        _ az: Double,
        _ bearing: Double,
        _ width: Double,
        _ height: Double,
        _ horizon: Double,
        span: Double = fieldOfView
    ) -> (x: Double, y: Double) {
        let perPx = span / width
        let da = ((((az - bearing + 540).truncatingRemainder(dividingBy: 360)) + 360)
            .truncatingRemainder(dividingBy: 360)) - 180
        return (width / 2 + da / perPx, height - horizon - el / perPx)
    }

    static func discShowing(_ discEl: Double, radius: Double = sunRadius) -> Double {
        clamp((discEl + radius) / (2 * radius), 0, 1)
    }

    static func exposure(_ el: Double) -> Double {
        let stops = min(5.2, max(0, (4 - el) / 2.6))
        return 0.55 * pow(2, stops)
    }

    static func starsShowing(_ el: Double) -> Double {
        smoothstep(-5, -13, el)
    }

    static func fajrAge(_ now: Double, _ times: SkyTimes) -> Double {
        let fajr = now > Double(times.isha) ? times.nextFajr : times.fajr
        return (now - Double(fajr)) / minute
    }

    static func duskProgress(_ now: Double, _ times: SkyTimes) -> Double {
        (now - Double(times.maghrib)) / Double(times.isha - times.maghrib)
    }

    static func skyClock(_ now: Double, _ times: SkyTimes) -> Int64 {
        let age = fajrAge(now, times)
        let step: Int64 = age > -1 && age < 6 ? 5_000 : 60_000
        return Int64((now / Double(step)).rounded(.down)) * step
    }

    static func skyMoment(
        _ now: Double,
        _ times: SkyTimes,
        _ place: Place,
        _ columns: [Double]
    ) -> SkyMoment {
        let sun = shownSun(now, times, place)
        return SkyMoment(
            sun: sun,
            bearing: viewBearing(now, times, place, columns),
            exposure: exposure(sun.el),
            fajrAge: fajrAge(now, times),
            dusk: duskProgress(now, times),
            stars: starsShowing(sun.el)
        )
    }

    // -----------------------------------------------------------------------

    /**
     * The sky's scale on a widget, in degrees a point, the same both ways as
     * the card's shader has it: the card's field of view across, unless that
     * would look past `maxLookUp` above the horizon, as a tall, narrow sky
     * would - over the zenith and down the other side. RealSky.kt's
     * degreesPerPixel; not in realSky.ts, as the card is always wide.
     */
    static func degreesPerPixel(_ width: Double, _ skyHeight: Double) -> Double {
        min(fieldOfView / width, maxLookUp / max(skyHeight, 1))
    }

    static let maxLookUp = 55.0

    /**
     * The sea's own scale, down the picture: the sky's, unless that would
     * look past `maxLookDown` below the horizon, as a tall widget's sea did -
     * almost straight down, to near-black water by day. RealSky.kt's
     * seaDegreesPerPixel.
     */
    static func seaDegreesPerPixel(_ width: Double, _ skyHeight: Double, _ seaHeight: Double) -> Double {
        min(degreesPerPixel(width, skyHeight), maxLookDown / max(seaHeight, 1))
    }

    static let maxLookDown = 25.0

    static func clamp(_ x: Double, _ lo: Double, _ hi: Double) -> Double {
        min(hi, max(lo, x))
    }

    static func smoothstep(_ a: Double, _ b: Double, _ x: Double) -> Double {
        let t = clamp((x - a) / (b - a), 0, 1)
        return t * t * (3 - 2 * t)
    }

    static func lerp(_ a: Double, _ b: Double, _ f: Double) -> Double {
        a + (b - a) * f
    }

    private static func between(_ t: Double, _ at: [Int64], _ values: [Double]) -> Double {
        if t <= Double(at[0]) { return values[0] }
        for i in 0..<(at.count - 1) where t <= Double(at[i + 1]) {
            return lerp(
                values[i], values[i + 1],
                (t - Double(at[i])) / Double(at[i + 1] - at[i])
            )
        }
        return values[values.count - 1]
    }
}

// MARK: - Painting

/**
 * The Sea picture, and the tone its words are read against.
 *
 * A small copy of realSkyShader.ts: single scattering with Rayleigh, Mie and
 * ozone, Fajr's dawn and the red twilight, then the sea reflecting the sky
 * with the sun's glint. Drawn at a small size and scaled up; a widget is
 * still, so nothing here moves and the sea's clock is fixed.
 */
enum SeaPainter {

    /**
     * The atmosphere is worked out on a small grid of directions, this many
     * across and `skyRows` up, and looked up between them for every pixel:
     * the sky is smooth, but the sea's ripples are not, and a whole picture
     * worked out this small and scaled up came out in visible blocks.
     */
    private static let skyColumns = 96
    private static let skyRows = 64
    /** Pixels a point the picture is drawn at, at most this many in all. */
    private static let maxPixels = 260_000

    private static let rg = 6360.0
    private static let rt = 6460.0
    private static let samples = 16
    private static let sunSamples = 4
    private static let ra = [5.802e-3, 13.558e-3, 33.1e-3]
    private static let mie = 3.996e-3
    private static let mieExt = 4.40e-3
    private static let ozone = [0.650e-3, 1.881e-3, 0.085e-3]
    private static let sunI = 22.0

    /**
     * The stars, as Android's SeaPainter draws them: radii in points, as
     * Android's are in dp. They were half that here, under a point across,
     * and the night sky looked empty.
     */
    private static let stars: [(x: Double, y: Double, r: Double, o: Double)] = [
        (0.06, 0.14, 1.0, 0.9), (0.14, 0.38, 0.75, 0.6), (0.22, 0.09, 0.75, 0.7),
        (0.31, 0.26, 1.0, 0.8), (0.40, 0.12, 0.75, 0.5), (0.48, 0.34, 0.75, 0.6),
        (0.57, 0.08, 1.0, 0.9), (0.64, 0.22, 0.75, 0.6), (0.72, 0.40, 0.75, 0.5),
        (0.79, 0.13, 1.0, 0.8), (0.87, 0.30, 0.75, 0.6), (0.94, 0.10, 0.75, 0.7),
    ]

    private static let queue = DispatchQueue(label: "SeaPainter")

    /**
     * The sky's colours for the widget's text and highlight. A handful of
     * directions is enough: the card judges every word, a widget has one
     * colour for all of them.
     */
    static func toneState(_ scene: SeaScene) -> SkyState {
        let moment = scene.moment
        let columns = RealSky.layoutColumns()
        let sunDir = dirOf(moment.sun.el, moment.sun.az)
        func colour(el: Double) -> (String, Double) {
            let rd = dirOf(el, moment.bearing)
            var c = atmosphere(rd, sunDir, sunDir, moment.exposure)
            add(&c, dawn(el * Double.pi / 180, moment.bearing * Double.pi / 180, sunDir, moment.fajrAge))
            add(&c, shafaq(el * Double.pi / 180, moment.bearing * Double.pi / 180, sunDir, moment.dusk))
            let lit = tonemap(c)
            let hex = String(format: "#%02x%02x%02x",
                             Int(clamp(lit[0], 0, 1) * 255),
                             Int(clamp(lit[1], 0, 1) * 255),
                             Int(clamp(lit[2], 0, 1) * 255))
            let lc = luminance(lit)
            return (hex, lc)
        }
        let top = colour(el: 35)
        let mid = colour(el: 14)
        let horizon = colour(el: 1)
        let colours = [top.0, mid.0, horizon.0]
        let lums = [top.1, mid.1, horizon.1]
        func worst(_ text: Double) -> Double {
            lums.map { apca(text, $0) }.min() ?? 0
        }
        let lightText = worst(1) >= worst(0)
        _ = columns
        return SkyState(
            top: colours[0],
            mid: colours[1],
            horizon: colours[2],
            lightText: lightText,
            sun: nil,
            night: moment.stars,
            light: SkyLight(sunOn: 0, dawn: 0, thread: .none),
            sea: scene
        )
    }

    /**
     * The picture for a moment and a size, and the colour its words are
     * judged to read in on it (SeaText), drawn once and kept: the background
     * and the text ask for the same one.
     */
    final class Picture {
        let image: UIImage
        let judgement: SeaText.Judgement
        let sun: CGPoint
        let sunOn: Double
        /** The disc's radius, in points. */
        var sunRadius: Double = 0
        /** The horizon, in points from the top. */
        var horizon: Double = 0
        /** The sun's real height in the sky, in degrees. */
        var sunElevation: Double = 90

        var lightText: Bool { judgement.tone == .white }

        init(image: UIImage, judgement: SeaText.Judgement, sun: CGPoint, sunOn: Double) {
            self.image = image
            self.judgement = judgement
            self.sun = sun
            self.sunOn = sunOn
        }
    }

    /**
     * A few, not every one: WidgetKit asks for a whole timeline at once, and
     * the background and the words of an entry ask one after the other.
     * Keeping all of them held a large widget's timeline in memory, well
     * past what a widget extension is given.
     */
    private static var pictures: NSCache<NSString, Picture> = {
        let cache = NSCache<NSString, Picture>()
        cache.countLimit = 4
        return cache
    }()

    static func picture(for scene: SeaScene, size: CGSize, family: WidgetFamily) -> Picture? {
        guard size.width > 0, size.height > 0 else { return nil }
        // The moment's disc and view too, not the instant alone: a payload
        // with another sun size, sink or place draws another picture at the
        // same instant, and the process outlives a timeline reload.
        let m = scene.moment
        let key = "\(scene.at)-\(m.sun.el)-\(m.sun.discEl)-\(m.sunRadius)-\(m.bearing)-\(Int(size.width.rounded()))x\(Int(size.height.rounded()))-\(familyKey(family))" as NSString
        if let cached = pictures.object(forKey: key) { return cached }
        guard let picture = render(scene, size: size, family: family) else { return nil }
        pictures.setObject(picture, forKey: key)
        return picture
    }

    /**
     * The biggest archive a Sea timeline may make, in bytes. WidgetKit
     * archives every entry's view, pictures and all, and refuses a timeline
     * whose archive is too large: on the simulator 10.2MB went through and
     * 11.0MB did not. Apple publishes no limit and another phone's could be
     * lower, so this stays well under it: a refused timeline may leave the
     * widget as it was, where a shorter one only costs a few more reloads.
     */
    static let archiveBudget = 7_000_000.0

    /**
     * What a picture adds to the archive, for each of its pixels, at midday
     * when the ripples are brightest, and what an entry adds besides.
     * Measured at 3x: 780KB and 13KB on a large widget, 0.58 a pixel, and
     * 450KB on a medium one, 0.75, more of which is sea. Entries that show
     * the same picture share one copy of it.
     */
    static let archivePerPixel = 0.75
    static let archivePerEntry = 13_000.0

    /**
     * How many of `entries`, from the first, WidgetKit will take at `size`:
     * all of them, unless they are Sea's and their pictures are too much.
     */
    static func entriesThatFit(
        _ entries: [PrayerEntry], size: CGSize, scale: CGFloat = UIScreen.main.scale
    ) -> Int {
        let scale = min(3, max(1, scale))
        let perPicture = Double(size.width * scale) * Double(size.height * scale) * archivePerPixel
        var pictures = Set<Int64>()
        var bytes = 0.0
        for (index, entry) in entries.enumerated() {
            guard let sea = entry.sky?.sea else { continue }
            bytes += archivePerEntry
            if pictures.insert(sea.at).inserted { bytes += perPicture }
            if bytes > archiveBudget { return max(1, index) }
        }
        return entries.count
    }

    /** The sky as the widget's words are read on it: toneState's, with the colour judged on the picture. */
    static func settledSky(_ sky: SkyState?, size: CGSize, family: WidgetFamily) -> SkyState? {
        guard let sky, let sea = sky.sea,
              let picture = picture(for: sea, size: size, family: family) else { return sky }
        var settled = SkyState(
            top: sky.top, mid: sky.mid, horizon: sky.horizon,
            lightText: picture.lightText,
            sun: sky.sun, night: sky.night, light: sky.light, sea: sea
        )
        settled.stripFade = picture.judgement.dim
        return settled
    }

    private static func familyKey(_ family: WidgetFamily) -> String {
        switch family {
        case .systemSmall: return "small"
        case .systemMedium: return "medium"
        case .systemLarge: return "large"
        default: return "other"
        }
    }

    private static func render(_ unboxed: SeaScene, size: CGSize, family: WidgetFamily) -> Picture? {
        let horizonY = horizon(for: family)
        // The disc kept under this box's ceiling, as the card keeps it under
        // its own (MEL-405, RealSky.inBox).
        let scene = SeaScene(
            at: unboxed.at,
            moment: RealSky.inBox(
                unboxed.moment,
                width: Double(size.width),
                skyHeight: Double(size.height) * (1 - horizonY)
            ),
            times: unboxed.times,
            place: unboxed.place
        )
        let colourSpace = CGColorSpaceCreateDeviceRGB()
        let info = CGImageAlphaInfo.premultipliedLast.rawValue

        // The GPU draws the card's own shader at the screen's scale, disc
        // and glare included (SeaMetal); without it the CPU paints the sky
        // at 2x and the bloom stands in for the disc.
        let screenScale = min(3, max(1, UIScreen.main.scale))
        let gpuW = max(1, Int((size.width * screenScale).rounded()))
        let gpuH = max(1, Int((size.height * screenScale).rounded()))
        let gpu = SeaMetal.draw(
            width: gpuW, height: gpuH,
            uniforms: shaderUniforms(scene.moment, width: gpuW, height: gpuH, horizonY: horizonY)
        )
        let scale: CGFloat = gpu == nil ? 2 : screenScale
        let width = gpu == nil ? max(1, Int((size.width * scale).rounded())) : gpuW
        let height = gpu == nil ? max(1, Int((size.height * scale).rounded())) : gpuH

        var lowImage: CGImage?
        if gpu == nil {
            // Drawn at the full 2x where that is small enough, the sea's
            // ripples a pixel apart; a large widget at a little less.
            let shrink = min(1, (Double(maxPixels) / Double(width * height)).squareRoot())
            let lowW = max(2, Int((Double(width) * shrink).rounded()))
            let lowH = max(2, Int((Double(height) * shrink).rounded()))
            var low = [UInt8](repeating: 0, count: lowW * lowH * 4)
            fill(scene, &low, lowW, lowH, (1 - horizonY) * Double(lowH))
            lowImage = low.withUnsafeMutableBytes { buffer -> CGImage? in
                CGContext(
                    data: buffer.baseAddress, width: lowW, height: lowH, bitsPerComponent: 8,
                    bytesPerRow: lowW * 4, space: colourSpace, bitmapInfo: info
                )?.makeImage()
            }
            guard lowImage != nil else { return nil }
        }

        // The horizon, in points from the top, and the sun on it, mapped as
        // the shader maps the sky.
        let horizonTop = Double(size.height) * (1 - horizonY)
        let moment = scene.moment
        let sun = moment.sun
        let degPt = RealSky.degreesPerPixel(Double(size.width), horizonTop)
        var da = (sun.az - moment.bearing).truncatingRemainder(dividingBy: 360)
        if da > 180 { da -= 360 }
        if da < -180 { da += 360 }
        let sunPoint = CGPoint(
            x: Double(size.width) / 2 + da / degPt,
            y: horizonTop - sun.discEl / degPt
        )
        let showing = RealSky.discShowing(sun.discEl, radius: moment.sunRadius)

        var pixels = gpu ?? [UInt8](repeating: 0, count: width * height * 4)
        let drawn = pixels.withUnsafeMutableBytes { buffer -> Bool in
            guard let cg = CGContext(
                data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8,
                bytesPerRow: width * 4, space: colourSpace, bitmapInfo: info
            ) else { return false }
            if let lowImage {
                cg.interpolationQuality = .high
                cg.draw(lowImage, in: CGRect(x: 0, y: 0, width: width, height: height))
            }
            // From here on, points from the top-left, as the widget is laid out.
            cg.translateBy(x: 0, y: CGFloat(height))
            cg.scaleBy(x: scale, y: -scale)

            if moment.stars > 0 {
                cg.setFillColor(UIColor.white.cgColor)
                for star in stars {
                    let x = star.x * size.width
                    let y = star.y * size.height
                    if Double(y) >= horizonTop { continue }
                    cg.setAlpha(CGFloat(star.o * moment.stars))
                    let r = CGFloat(star.r)
                    cg.fillEllipse(in: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2))
                }
                cg.setAlpha(1)
            }
            // The shader draws its own disc and glare.
            if gpu == nil, showing > 0 {
                let sunDp = min(max(0.12 * Double(min(size.width, size.height)), 26), 40)
                bloom(cg, x: Double(sunPoint.x), y: Double(sunPoint.y),
                      k: sunDp / 40 * moment.sunRadius / RealSky.sunRadius,
                      el: sun.el, strength: showing)
            }
            return true
        }
        guard drawn else { return nil }

        let judgement = SeaText.settle(&pixels, width: width, height: height, horizonY: horizonY)
        let image = pixels.withUnsafeMutableBytes { buffer -> CGImage? in
            CGContext(
                data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8,
                bytesPerRow: width * 4, space: colourSpace, bitmapInfo: info
            )?.makeImage()
        }
        guard let image else { return nil }
        let picture = Picture(
            image: UIImage(cgImage: image, scale: scale, orientation: .up),
            judgement: judgement,
            sun: sunPoint,
            sunOn: showing
        )
        // The view draws the disc's core again over the picture (SeaLensFlare):
        // the words' give-way darkens the whole sky, the disc with it, and
        // left so it was a flat grey coin.
        if gpu != nil {
            picture.sunRadius = moment.sunRadius / degPt
            picture.horizon = horizonTop
            picture.sunElevation = sun.el
        }
        return picture
    }

    /**
     * The horizon's height above the widget's foot, as a share of its
     * height: the top of the prayers' row, or each family's equivalent, as
     * on Android (WidgetRenderer.seaHorizon).
     */
    static func horizon(for family: WidgetFamily) -> Double {
        switch family {
        // The six times along the foot.
        case .systemMedium: return 0.34
        // Under the countdown, behind the next time and the place.
        case .systemSmall: return 0.42
        // The strip of two rows of three along the foot, as on the day
        // card (SeaLargeContent).
        case .systemLarge: return 0.34
        default: return 0.34
        }
    }

    /**
     * The shader's uniforms for a picture `width` x `height` px, as SeaGl
     * sets them on Android: the moment, the view, and the fades settled.
     */
    static func shaderUniforms(_ moment: SkyMoment, width: Int, height: Int, horizonY: Double) -> [String: [Float]] {
        func direction(_ el: Double, _ az: Double) -> [Float] {
            dirOf(el, az).map { Float($0) }
        }
        let horizonPx = horizonY * Double(height)
        let skyPx = Double(height) - horizonPx
        let f = { (x: Double) in [Float(x)] }
        return [
            "uSun": direction(moment.sun.el, moment.sun.az),
            // The glow follows the disc kept under the box's ceiling
            // (SkyMoment.squeeze); the light is the real sun's.
            "uGlow": direction(moment.sun.el + moment.squeeze, moment.sun.az),
            "uDisc": direction(moment.sun.discEl, moment.sun.az),
            "uAzC": f(moment.bearing),
            "uDegPx": f(RealSky.degreesPerPixel(Double(width), skyPx)),
            "uSeaDegPx": f(RealSky.seaDegreesPerPixel(Double(width), skyPx, horizonPx)),
            // From the foot, as GL counts rows.
            "uHorizon": f(horizonPx),
            "uExposure": f(moment.exposure),
            "uSunR": f(moment.sunRadius),
            "uHaze": f(RealSky.haze),
            "uBloom": f(RealSky.bloom),
            "uGive": f(0),
            "uWind": f(RealSky.wind),
            // Still: a widget cannot animate the water.
            "uTime": f(0),
            "uFajrAge": f(moment.fajrAge),
            "uDusk": f(moment.dusk),
            "uMaskFade": f(1),
            "uSkyFade": f(1),
            "uAzSky": f(moment.bearing),
            "uAzSkyPrev": f(moment.bearing),
        ]
    }

    // MARK: The atmosphere

    private static func fill(
        _ scene: SeaScene,
        _ out: inout [UInt8],
        _ width: Int,
        _ height: Int,
        _ horizonPx: Double
    ) {
        let moment = scene.moment
        let sunDir = dirOf(moment.sun.el, moment.sun.az)
        // Where the glow is centred: on the disc as drawn (SkyMoment.squeeze).
        let glowDir = dirOf(moment.sun.el + moment.squeeze, moment.sun.az)
        // Degrees straight by pixels, as the shader draws the card and
        // Android's widgets (RealSky.degreesPerPixel).
        let degPerPx = RealSky.degreesPerPixel(Double(width), horizonPx)
        // Down the sea, its own scale (RealSky.seaDegreesPerPixel).
        let seaDegPerPx = RealSky.seaDegreesPerPixel(Double(width), horizonPx, Double(height) - horizonPx)
        let table = SkyTable(
            moment: moment, sunDir: sunDir, glowDir: glowDir,
            spread: Double(width) * degPerPx / 2 + 20
        )
        let light = SeaLight(moment)
        let dawnLit = dawnOn(sunDir)
        let duskLit = moment.dusk > 0 && moment.dusk < 1
        for y in 0..<height {
            let below = Double(y) + 0.5 > horizonPx
            let el = (horizonPx - (Double(y) + 0.5)) * (below ? seaDegPerPx : degPerPx)
            let rayEl = min(el, 89.5)
            let e = rayEl * Double.pi / 180
            let cosEl = cos(e)
            let f = nightFloor(1 - (Double(y) + 0.5) / Double(height), el < 0)
            let floor = SIMD3(f[0], f[1], f[2])
            for x in 0..<width {
                let az = moment.bearing + (Double(x) + 0.5 - Double(width) / 2) * degPerPx
                let a = az * Double.pi / 180
                let rd = SIMD3(cosEl * sin(a), sin(e), -cosEl * cos(a))
                var colour: SIMD3<Double>
                if el >= 0 {
                    colour = table.look(rd)
                    if dawnLit {
                        let d = dawn(e, a, sunDir, moment.fajrAge)
                        colour += SIMD3(d[0], d[1], d[2])
                    }
                    if duskLit {
                        let d = shafaq(e, a, sunDir, moment.dusk)
                        colour += SIMD3(d[0], d[1], d[2])
                    }
                } else {
                    colour = sea(rd, degPerPx, seaDegPerPx, light, table)
                }
                let lit = simd_clamp(simd_max(tonemap(colour), floor), SIMD3(repeating: 0), SIMD3(repeating: 1))
                let k = (y * width + x) * 4
                out[k] = UInt8(lit.x * 255)
                out[k + 1] = UInt8(lit.y * 255)
                out[k + 2] = UInt8(lit.z * 255)
                out[k + 3] = 255
            }
        }
    }

    private static let eye = [0.0, rg + 0.03, 0.0]

    /**
     * The atmosphere on a grid of directions about the view: `skyColumns`
     * across `spread` degrees either side of the bearing, `skyRows` from the
     * horizon to the zenith, closer together low down, where the colour
     * changes fastest. Read between its points, bilinearly.
     */
    private struct SkyTable {
        let bearing: Double
        let spread: Double
        var colours: [Double]

        init(moment: SkyMoment, sunDir: [Double], glowDir: [Double], spread: Double) {
            bearing = moment.bearing
            self.spread = spread
            colours = [Double](repeating: 0, count: skyColumns * skyRows * 3)
            for j in 0..<skyRows {
                let t = Double(j) / Double(skyRows - 1)
                let el = 89.5 * t * t
                for i in 0..<skyColumns {
                    let az = bearing - spread + 2 * spread * Double(i) / Double(skyColumns - 1)
                    let c = SeaPainter.atmosphere(SeaPainter.dirOf(el, az), sunDir, glowDir, moment.exposure)
                    let k = (j * skyColumns + i) * 3
                    colours[k] = c[0]
                    colours[k + 1] = c[1]
                    colours[k + 2] = c[2]
                }
            }
        }

        func look(_ rd: SIMD3<Double>) -> SIMD3<Double> {
            let el = asin(RealSky.clamp(rd.y, 0, 1)) * 180 / Double.pi
            var da = (atan2(rd.x, -rd.z) * 180 / Double.pi - bearing)
                .truncatingRemainder(dividingBy: 360)
            if da > 180 { da -= 360 }
            if da < -180 { da += 360 }
            let fx = RealSky.clamp((da + spread) / (2 * spread), 0, 1) * Double(skyColumns - 1)
            let fy = RealSky.clamp(min(el, 89.5) / 89.5, 0, 1).squareRoot() * Double(skyRows - 1)
            let x0 = min(Int(fx), skyColumns - 2)
            let y0 = min(Int(fy), skyRows - 2)
            let tx = fx - Double(x0)
            let ty = fy - Double(y0)
            func at(_ x: Int, _ y: Int) -> SIMD3<Double> {
                let k = (y * skyColumns + x) * 3
                return SIMD3(colours[k], colours[k + 1], colours[k + 2])
            }
            let top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx
            let bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx
            return top + (bottom - top) * ty
        }
    }

    /**
     * The sky along `rd`, lit by the sun at `sun`, its glow - the scattering's
     * phase - centred on `glow` (realSkyShader.ts's `uGlow`).
     */
    fileprivate static func atmosphere(
        _ rd: [Double], _ sun: [Double], _ glow: [Double], _ exposure: Double
    ) -> [Double] {
        let tMax = hit(eye, rd, rt)[1]
        var od = [0.0, 0.0, 0.0]
        var sR = [0.0, 0.0, 0.0]
        var sM = [0.0, 0.0, 0.0]

        for i in 0..<samples {
            let a = Double(i) / Double(samples)
            let b = Double(i + 1) / Double(samples)
            let t0 = tMax * a * a
            let t1 = tMax * b * b
            let dt = t1 - t0
            let p = [eye[0] + rd[0] * (t0 + dt / 2),
                     eye[1] + rd[1] * (t0 + dt / 2),
                     eye[2] + rd[2] * (t0 + dt / 2)]
            let density = densityOf(length(p) - rg)
            od[0] += density[0] * dt
            od[1] += density[1] * dt
            od[2] += density[2] * dt
            if hit(p, sun, rg)[0] > 0 { continue }

            let lt = hit(p, sun, rt)[1]
            let ls = lt / Double(sunSamples)
            var lod = [0.0, 0.0, 0.0]
            for j in 0..<sunSamples {
                let q = [p[0] + sun[0] * ls * (Double(j) + 0.5),
                         p[1] + sun[1] * ls * (Double(j) + 0.5),
                         p[2] + sun[2] * ls * (Double(j) + 0.5)]
                let d = densityOf(length(q) - rg)
                lod[0] += d[0] * ls
                lod[1] += d[1] * ls
                lod[2] += d[2] * ls
            }
            let at = expTau(od[0] + lod[0], od[1] + lod[1], od[2] + lod[2])
            for c in 0..<3 {
                sR[c] += density[0] * dt * at[c]
                sM[c] += density[1] * dt * at[c]
            }
        }

        let mu = dot(rd, glow)
        let pR = 3 / (16 * Double.pi) * (1 + mu * mu)
        let g = 0.8
        let pM = 3 / (8 * Double.pi) * ((1 - g * g) * (1 + mu * mu)) /
            ((2 + g * g) * pow(1 + g * g - 2 * g * mu, 1.5))
        return (0..<3).map {
            sunI * (sR[$0] * ra[$0] * pR + sM[$0] * mie * RealSky.haze * pM) * exposure
        }
    }

    private static func sunTransmission(_ disc: [Double]) -> [Double] {
        var d = disc
        if d[1] < 0.002 {
            let horizontal = (d[0] * d[0] + d[2] * d[2]).squareRoot()
            d = normalize([d[0], 0.002 * horizontal, d[2]])
        }
        let lt = hit(eye, d, rt)[1]
        let ls = lt / Double(sunSamples)
        var od = [0.0, 0.0, 0.0]
        for j in 0..<sunSamples {
            let q = [eye[0] + d[0] * ls * (Double(j) + 0.5),
                     eye[1] + d[1] * ls * (Double(j) + 0.5),
                     eye[2] + d[2] * ls * (Double(j) + 0.5)]
            let density = densityOf(length(q) - rg)
            od[0] += density[0] * ls
            od[1] += density[1] * ls
            od[2] += density[2] * ls
        }
        return expTau(od[0], od[1], od[2])
    }

    /** Whether the dawn has anything to add, anywhere: false most of the day. */
    private static func dawnOn(_ sun: [Double]) -> Bool {
        let se = asin(clamp(sun[1], -1, 1)) * 180 / Double.pi
        return sun[0] > -0.05 && se > -32 && se < -9
    }

    private static func dawn(_ el: Double, _ az: Double, _ sun: [Double], _ age: Double) -> [Double] {
        let se = asin(clamp(sun[1], -1, 1)) * 180 / Double.pi
        let saz = atan2(sun[0], -sun[2])
        let a = (mod(az - saz + Double.pi, 2 * Double.pi) - Double.pi) * 180 / Double.pi
        let e = el * 180 / Double.pi
        let morning = RealSky.smoothstep(-0.05, 0.05, sun[0])
        let td = morning * RealSky.smoothstep(-19.6, -17.7, se) *
            (1 - RealSky.smoothstep(-12.5, -9.0, se))
        let zd = morning * RealSky.smoothstep(-32.0, -26.0, se) *
            (1 - RealSky.smoothstep(-20.5, -18.3, se))
        let pulse = exp(-pow((age - 1.2) / 1.8, 2))
        let reach = 40 + 40 * RealSky.smoothstep(-18.5, -13.0, se)
        let spread = exp(-pow(a / reach, 2))
        let band = 0.22 * exp(-e / (1.6 + 2.5 * RealSky.smoothstep(-18.0, -12.0, se)))
        let line = 0.5 * exp(-pow((e - 0.3) / 0.4, 2)) * (1 + 0.9 * pulse)
        let warm = RealSky.smoothstep(-16.0, -11.0, se)
        let tint = [RealSky.lerp(0.80, 1.00, warm),
                    RealSky.lerp(0.87, 0.84, warm),
                    RealSky.lerp(1.00, 0.70, warm)]
        let scale = spread * td * (band + line)
        var out = tint.map { $0 * scale }

        let ax = 1.12
        let vx = a
        let vy = e - se
        let sAx = vx * cos(ax) + vy * sin(ax)
        let pp = -vx * sin(ax) + vy * cos(ax)
        let w = 4 + 0.32 * max(sAx, 0)
        let zl = (sAx > 0 ? exp(-sAx / 34) : 0) *
            exp(-pp * pp / (w * w)) * 0.16 * zd *
            RealSky.smoothstep(-0.5, 4.0, e)
        add(&out, [0.86 * zl, 0.87 * zl, 0.92 * zl])
        return out
    }

    private static func shafaq(_ el: Double, _ az: Double, _ sun: [Double], _ dusk: Double) -> [Double] {
        if dusk <= 0 || dusk >= 1 { return [0, 0, 0] }
        let saz = atan2(sun[0], -sun[2])
        let a = (mod(az - saz + Double.pi, 2 * Double.pi) - Double.pi) * 180 / Double.pi
        let e = el * 180 / Double.pi
        let width = RealSky.lerp(55, 9, dusk)
        let height = RealSky.lerp(5.5, 0.9, dusk)
        let glow = exp(-pow(a / width, 2)) * exp(-e / height)
        let warm = RealSky.smoothstep(0, 0.5, dusk)
        let deep = RealSky.smoothstep(0.5, 1, dusk)
        let tint = [RealSky.lerp(RealSky.lerp(1.0, 0.95, warm), 0.75, deep),
                    RealSky.lerp(RealSky.lerp(0.62, 0.30, warm), 0.10, deep),
                    RealSky.lerp(RealSky.lerp(0.28, 0.14, warm), 0.07, deep)]
        let strength = 0.55 * RealSky.smoothstep(0, 0.3, dusk) * pow(1 - dusk, 0.45)
        return tint.map { $0 * glow * strength }
    }

    /** What the sea's light needs that is the same for every pixel of a picture. */
    private struct SeaLight {
        let disc: SIMD3<Double>
        let trans: SIMD3<Double>
        let sunRadius: Double
        let exposure: Double
        let amp: Double

        init(_ moment: SkyMoment) {
            let d = SeaPainter.dirOf(moment.sun.discEl, moment.sun.az)
            disc = SIMD3(d[0], d[1], d[2])
            let transIn = SeaPainter.sunTransmission(d)
            // The shader's asin(uDisc.y) is the disc's height itself.
            let seed = RealSky.clamp(moment.sun.discEl, -90, 90)
            let covering = RealSky.clamp(
                (seed + moment.sunRadius) / (2 * moment.sunRadius), 0, 1
            )
            trans = SIMD3(transIn[0], transIn[1], transIn[2]) * covering
            sunRadius = moment.sunRadius * Double.pi / 180
            exposure = moment.exposure
            let sig2 = (0.003 + 0.00512 * RealSky.wind) * 0.5
            amp = (2 * sig2 / 5).squareRoot()
        }
    }

    /** The five trains of ripples: wavenumber, direction, and across it. */
    private static let ripples: [(k: Double, d: SIMD2<Double>, p: SIMD2<Double>)] = (0..<5).map { i in
        let k = 0.31 * pow(2.13, Double(i))
        let th = 0.35 + 0.6 * sin(Double(i) * 2.39996)
        return (k, SIMD2(cos(th), sin(th)), SIMD2(-sin(th), cos(th)))
    }

    /** The three trains of swell: wavenumber and direction. */
    private static let swells: [(k: Double, d: SIMD2<Double>)] = (0..<3).map { i in
        let k = 2 * Double.pi / (50 / pow(1.65, Double(i)))
        let th = -1.25 + 0.55 * Double(i)
        return (k, SIMD2(sin(th), -cos(th)))
    }

    private static func sea(
        _ rd: SIMD3<Double>,
        _ degPerPx: Double,
        _ seaDegPerPx: Double,
        _ light: SeaLight,
        _ table: SkyTable
    ) -> SIMD3<Double> {
        let dist = 30 / max(-rd.y, 1e-4)
        let pos = SIMD2(rd.x * dist, rd.z * dist)
        let fl = (rd.x * rd.x + rd.z * rd.z).squareRoot()
        let forward = fl > 0 ? SIMD2(rd.x / fl, rd.z / fl) : SIMD2(0.0, 0.0)
        let right = SIMD2(-forward.y, forward.x)
        let across = dist * degPerPx * Double.pi / 180
        let along = dist * seaDegPerPx * Double.pi / 180 / max(-rd.y, 1e-3)
        let amp = light.amp
        var slope = SIMD2(0.0, 0.0)
        var cxx = 1e-6
        var czz = 1e-6
        var cxz = 0.0

        for (i, w) in ripples.enumerated() {
            let fp = hypot(across * (w.d * right).sum(), along * (w.d * forward).sum())
            let g = 1 - RealSky.smoothstep(0.04, 0.16, fp * w.k / (2 * Double.pi))
            if g > 0.001 {
                let qx = (pos * w.d).sum() * (w.k / (2 * Double.pi)) + Double(i) * 17.3
                let qz = ((pos * w.p).sum() * 0.6) * (w.k / (2 * Double.pi)) + Double(i) * 5.1
                let gr = noiseGrad(qx, qz)
                slope += g * amp * 0.5 * (gr.x * w.d + 0.6 * gr.y * w.p)
            }
            let v = (1 - g * 0.25) * amp * amp * 0.5
            cxx += v * w.d.x * w.d.x
            czz += v * w.d.y * w.d.y
            cxz += v * w.d.x * w.d.y
        }

        for (i, w) in swells.enumerated() {
            let fp = hypot(across * (w.d * right).sum(), along * (w.d * forward).sum())
            let g = 1 - RealSky.smoothstep(0.2, 0.45, fp * w.k / (2 * Double.pi))
            let wander = noiseGrad(
                pos.x * (0.012 / (1 + Double(i))) + Double(i) * 7.1,
                pos.y * (0.012 / (1 + Double(i))) + Double(i) * 3.7
            ).x * 1.4
            let phase = (pos * w.d).sum() * w.k + Double(i) * 2.1 + wander
            slope += g * 0.02 * cos(phase) * w.d
        }

        let n = simd_normalize(SIMD3(-slope.x, 1, -slope.y))
        var r = rd - 2 * simd_dot(rd, n) * n
        r.y = max(r.y, 0) + 0.04
        r = simd_normalize(r)
        let refl = simd_max(table.look(r), SIMD3(0.014, 0.018, 0.07))
        let f = 0.02 + 0.56 * pow(1 - RealSky.clamp(simd_dot(-rd, n), 0, 1), 5)
        var col = refl * SIMD3(0.03, 0.075, 0.095) * (1 - f) + refl * f

        if light.trans.sum() > 0 {
            let h = simd_normalize(light.disc - rd)
            let dvx = -h.x / h.y - slope.x
            let dvz = -h.z / h.y - slope.y
            let sd = light.sunRadius * 0.5
            let a = cxx + sd * sd
            let c = czz + sd * sd
            let b = cxz
            let det = max(a * c - b * b, 1e-12)
            let q = (c * dvx * dvx - 2 * b * dvx * dvz + a * dvz * dvz) / det
            let pr = exp(-0.5 * q) / (2 * Double.pi * det.squareRoot())
            let fs = 0.02 + 0.98 * pow(1 - RealSky.clamp(simd_dot(h, light.disc), 0, 1), 5)
            let energy = sunI * 2 * Double.pi * light.sunRadius * light.sunRadius
            let glint = light.exposure * energy * fs * pr
                / (4 * max(-rd.y, 0.01) * pow(h.y, 4))
            col += light.trans * glint
        }
        return col
    }

    // MARK: Finishing

    private static func tonemap(_ c: SIMD3<Double>) -> SIMD3<Double> {
        SIMD3(tonemap1(c.x), tonemap1(c.y), tonemap1(c.z))
    }

    private static func tonemap1(_ x: Double) -> Double {
        guard x.isFinite else { return 0 }
        let aces = RealSky.clamp(
            (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0, 1
        )
        return pow(aces, 1 / 2.2)
    }

    private static func tonemap(_ colour: [Double]) -> [Double] {
        colour.map { x in
            guard x.isFinite else { return 0 }
            let aces = RealSky.clamp(
                (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0, 1
            )
            return pow(aces, 1 / 2.2)
        }
    }

    private static func nightFloor(_ v: Double, _ belowHorizon: Bool) -> [Double] {
        let t = RealSky.clamp(v, 0, 1)
        var out = [RealSky.lerp(0.075, 0.022, t),
                   RealSky.lerp(0.085, 0.030, t),
                   RealSky.lerp(0.160, 0.075, t)]
        if belowHorizon { out = out.map { $0 * 0.6 } }
        return out
    }

    private static func bloom(
        _ cg: CGContext,
        x: Double,
        y: Double,
        k: Double,
        el: Double,
        strength: Double
    ) {
        let warm = min(max(el / 20, 0), 1)
        let r = CGFloat(min(max(0.65 + 0.35 * warm, 0), 1))
        let g = CGFloat(min(max((166 + 89 * warm) / 255, 0), 1))
        let b = CGFloat(min(max((74 + 146 * warm) / 255, 0), 1))
        let colourSpace = CGColorSpaceCreateDeviceRGB()
        let centre = CGPoint(x: x, y: y)
        cg.saveGState()
        cg.setBlendMode(.screen)
        func radial(_ radius: Double, _ colours: [CGColor], _ stops: [CGFloat]) {
            guard radius > 0,
                  let gradient = CGGradient(
                    colorsSpace: colourSpace,
                    colors: colours as CFArray,
                    locations: stops
                  )
            else { return }
            cg.drawRadialGradient(
                gradient, startCenter: centre, startRadius: 0,
                endCenter: centre, endRadius: CGFloat(radius), options: []
            )
        }
        func alpha(_ a: Double) -> CGFloat { CGFloat(min(max(a * strength, 0), 1)) }
        radial(
            60 * k,
            [UIColor(red: 1, green: 0.98, blue: 0.91, alpha: alpha(0.16)).cgColor,
             UIColor(red: 1, green: 0.98, blue: 0.91, alpha: 0).cgColor],
            [0, 1]
        )
        radial(
            30 * k,
            [UIColor.white.withAlphaComponent(alpha(1)).cgColor,
             UIColor.white.withAlphaComponent(alpha(0.94)).cgColor,
             UIColor(red: r, green: g, blue: b, alpha: alpha(0.86)).cgColor,
             UIColor(red: r, green: g, blue: b, alpha: alpha(0.45)).cgColor,
             UIColor(red: r, green: g, blue: b, alpha: alpha(0.18)).cgColor,
             UIColor(red: r, green: g, blue: b, alpha: alpha(0.06)).cgColor,
             UIColor(red: r, green: g, blue: b, alpha: 0).cgColor],
            [0, 0.1, 0.2, 0.35, 0.55, 0.78, 1]
        )
        cg.restoreGState()
    }

    // MARK: Small maths

    fileprivate static func dirOf(_ el: Double, _ az: Double) -> [Double] {
        let e = el * Double.pi / 180
        let a = az * Double.pi / 180
        return [cos(e) * sin(a), sin(e), -cos(e) * cos(a)]
    }

    private static func densityOf(_ height: Double) -> [Double] {
        [exp(-height / 8), exp(-height / 1.2), max(0, 1 - abs(height - 25) / 15)]
    }

    private static func expTau(_ odR: Double, _ odG: Double, _ odB: Double) -> [Double] {
        (0..<3).map {
            exp(-(ra[$0] * odR + mieExt * RealSky.haze * odG + ozone[$0] * odB))
        }
    }

    private static func hit(_ o: [Double], _ d: [Double], _ r: Double) -> [Double] {
        let b = dot(o, d)
        let lo = length(o)
        let c = (lo - r) * (lo + r)
        let h2 = b * b - c
        if h2 < 0 { return [-1, -1] }
        let h = h2.squareRoot()
        return [-b - h, -b + h]
    }

    private static func length(_ v: [Double]) -> Double {
        (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).squareRoot()
    }

    private static func dot(_ a: [Double], _ b: [Double]) -> Double {
        a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
    }

    private static func normalize(_ v: [Double]) -> [Double] {
        let l = length(v)
        return l == 0 ? v : v.map { $0 / l }
    }

    private static func normalize2(_ x: Double, _ y: Double) -> [Double] {
        let l = (x * x + y * y).squareRoot()
        return l == 0 ? [1, 0] : [x / l, y / l]
    }

    private static func add(_ into: inout [Double], _ add: [Double]) {
        for i in 0..<min(into.count, add.count) { into[i] += add[i] }
    }

    private static func clamp(_ x: Double, _ lo: Double, _ hi: Double) -> Double {
        min(hi, max(lo, x))
    }

    private static func mod(_ x: Double, _ y: Double) -> Double {
        x - y * (x / y).rounded(.down)
    }

    private static func fract(_ x: Double) -> Double {
        x - x.rounded(.down)
    }

    private static func hash2(_ x0: Double, _ y0: Double) -> SIMD2<Double> {
        let ax = mod(x0, 289)
        let ay = mod(y0, 289)
        let p0 = fract(ax * 0.1031)
        let p1 = fract(ay * 0.1030)
        let p2 = fract(ax * 0.0973)
        let d = p0 * (p1 + 33.33) + p1 * (p2 + 33.33) + p2 * (p0 + 33.33)
        let x = p0 + d
        let y = p1 + d
        let z = p2 + d
        return SIMD2(
            -1 + 2 * fract((x + y) * z),
            -1 + 2 * fract((x + z) * y)
        )
    }

    private static func noiseGrad(_ x: Double, _ y: Double) -> SIMD2<Double> {
        let ix = (x).rounded(.down)
        let iy = (y).rounded(.down)
        let fx = x - ix
        let fy = y - iy
        let ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
        let uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
        let dux = 30 * fx * fx * (fx * (fx - 2) + 1)
        let duy = 30 * fy * fy * (fy * (fy - 2) + 1)
        let ga = hash2(ix, iy)
        let gb = hash2(ix + 1, iy)
        let gc = hash2(ix, iy + 1)
        let gd = hash2(ix + 1, iy + 1)
        let va = ga[0] * fx + ga[1] * fy
        let vb = gb[0] * (fx - 1) + gb[1] * fy
        let vc = gc[0] * fx + gc[1] * (fy - 1)
        let vd = gd[0] * (fx - 1) + gd[1] * (fy - 1)
        let sum = va - vb - vc + vd
        return SIMD2(
            ga[0] + ux * (gb[0] - ga[0]) + uy * (gc[0] - ga[0])
                + ux * uy * (ga[0] - gb[0] - gc[0] + gd[0])
                + dux * (uy * sum + vb - va),
            ga[1] + ux * (gb[1] - ga[1]) + uy * (gc[1] - ga[1])
                + ux * uy * (ga[1] - gb[1] - gc[1] + gd[1])
                + duy * (ux * sum + vc - va)
        )
    }

    // MARK: Tone

    /** APCA's luminance of a linear-light sRGB triple. */
    private static func luminance(_ rgb: [Double]) -> Double {
        func soft(_ y: Double) -> Double {
            y < 0.022 ? y + pow(0.022 - y, 1.414) : y
        }
        return 0.2126729 * soft(max(0, rgb[0])) +
            0.7151522 * soft(max(0, rgb[1])) +
            0.072175 * soft(max(0, rgb[2]))
    }

    /** APCA's lightness contrast, as realSky.ts's apca. */
    private static func apca(_ text: Double, _ bg: Double) -> Double {
        let soft = { (y: Double) in y < 0.022 ? y + pow(0.022 - y, 1.414) : y }
        let t = soft(max(0, text))
        let b = soft(max(0, bg))
        if b > t {
            let s = (pow(b, 0.56) - pow(t, 0.57)) * 1.14
            return s < 0.1 ? 0 : (s - 0.027) * 100
        }
        let s = (pow(b, 0.65) - pow(t, 0.62)) * 1.14
        return s > -0.1 ? 0 : -(s + 0.027) * 100
    }
}

// MARK: - The text rule

/**
 * The Sea sky's text rule, ported from the "Text" part of src/lib/realSky.ts
 * line for line, as SeaText.kt ports it for Android: APCA, the give-way, the
 * colour, and the give each group of words needs. A widget cannot measure
 * its words, so it judges them in two groups - on the sky above the horizon
 * and on the sea below it - in one colour, and the sky gives way behind each
 * only as far as that group needs (`settle`).
 *
 * SeaTests holds it to fixtures/real-sky/text.json.
 */
enum SeaText {
    enum Tone { case black, white }

    static let targetContrast = 60.0
    static let giveCap = 0.55
    /** The give-way the colour is chosen at: half what a group may take. */
    static let chooseGive = giveCap / 2
    /** How far the give-way fades across the horizon, as a share of the height. */
    private static let feather = 0.06

    private static let apcaLinear: [Double] = (0..<256).map { pow(Double($0) / 255, 2.4) }

    static func apca(_ text: Double, _ bg: Double) -> Double {
        func soft(_ y: Double) -> Double { y < 0.022 ? y + pow(0.022 - y, 1.414) : y }
        let t = soft(max(0, text))
        let b = soft(max(0, bg))
        if b > t {
            let s = (pow(b, 0.56) - pow(t, 0.57)) * 1.14
            return s < 0.1 ? 0 : (s - 0.027) * 100
        }
        let s = (pow(b, 0.65) - pow(t, 0.62)) * 1.14
        return s > -0.1 ? 0 : -(s + 0.027) * 100
    }

    static func apcaLuminance(_ r: UInt8, _ g: UInt8, _ b: UInt8) -> Double {
        0.2126729 * apcaLinear[Int(r)] + 0.7151522 * apcaLinear[Int(g)] + 0.072175 * apcaLinear[Int(b)]
    }

    static func apcaLuminance(hex: String) -> Double {
        let n = Int(hex.dropFirst(), radix: 16) ?? 0
        return apcaLuminance(UInt8((n >> 16) & 255), UInt8((n >> 8) & 255), UInt8(n & 255))
    }

    static func givenWay(_ tone: Tone, _ bg: Double, _ give: Double) -> Double {
        if give <= 0 { return bg }
        switch tone {
        case .white: return bg > 0.15 ? bg - give * (bg - 0.15) : bg
        case .black: return bg < 0.24 ? bg + give * (0.24 - bg) : bg
        }
    }

    private static func percentile(_ sorted: [Double], _ q: Double) -> Double {
        sorted.isEmpty ? 0 : sorted[min(sorted.count - 1, Int(floor(Double(sorted.count) * q)))]
    }

    static func contrastOn(_ sorted: [Double], give: Double = 0) -> [Tone: Double] {
        [
            .black: apca(0, givenWay(.black, percentile(sorted, 0.05), give)),
            .white: apca(1, givenWay(.white, percentile(sorted, 0.95), give)),
        ]
    }

    struct JudgedWord {
        let contrast: [Tone: Double]
        let weight: Double
    }

    static func chooseTone(_ words: [JudgedWord], current: Tone?) -> Tone {
        var black = 0.0
        var white = 0.0
        for word in words {
            black += word.weight * max(0, targetContrast - (word.contrast[.black] ?? 0))
            white += word.weight * max(0, targetContrast - (word.contrast[.white] ?? 0))
        }
        let best: Tone = black <= white ? .black : .white
        guard let current else { return best }
        let short: [Tone: Double] = [.black: black, .white: white]
        let other: Tone = current == .black ? .white : .black
        return short[other]! < short[current]! * 0.7 - 8 ? other : current
    }

    static func giveNeeded(target: Double = targetContrast, _ got: (Double) -> Double) -> Double {
        if got(0) >= target { return 0 }
        if got(giveCap) < target { return giveCap }
        var lo = 0.0
        var hi = giveCap
        for _ in 0..<8 {
            let mid = (lo + hi) / 2
            if got(mid) >= target { hi = mid } else { lo = mid }
        }
        return hi
    }

    /** The sorted luminances of every second pixel each way in rows [top, bottom), RGBA. */
    static func luminancesIn(_ px: [UInt8], width: Int, top: Int, bottom: Int) -> [Double] {
        var out: [Double] = []
        let rows = px.count / (width * 4)
        var y = max(0, top)
        while y < min(bottom, rows) {
            var x = 0
            while x < width {
                let k = (y * width + x) * 4
                out.append(apcaLuminance(px[k], px[k + 1], px[k + 2]))
                x += 2
            }
            y += 2
        }
        return out.sorted()
    }

    /** realSky.ts's dimFor: how far the prayers that are not next are faded. */
    static func dimFor(_ lowest: Double) -> Double {
        lowest >= 90 ? 0.72 : lowest >= 75 ? 0.85 : 1
    }

    struct Judgement {
        let tone: Tone
        let skyGive: Double
        let seaGive: Double
        /** The weaker group's contrast, once its sky has given way. */
        let lowest: Double
        /** The strip's fade, as the card's --real-sky-dim. */
        var dim: Double { dimFor(lowest) }
    }

    /**
     * Judges the words on `px` (RGBA, opaque, rows top-down) and gives way
     * behind them, in place. `horizonY` is the sea line as a share of the
     * height from the bottom.
     */
    static func settle(_ px: inout [UInt8], width: Int, height: Int, horizonY: Double) -> Judgement {
        let line = min(max(Int((1 - horizonY) * Double(height)), 1), height - 1)
        let sky = luminancesIn(px, width: width, top: 0, bottom: line)
        let sea = luminancesIn(px, width: width, top: line, bottom: height)
        let tone = chooseTone([
            JudgedWord(contrast: contrastOn(sky, give: chooseGive), weight: Double(line).squareRoot()),
            JudgedWord(contrast: contrastOn(sea, give: chooseGive), weight: Double(height - line).squareRoot()),
        ], current: nil)
        let skyGive = giveNeeded { contrastOn(sky, give: $0)[tone]! }
        let seaGive = giveNeeded { contrastOn(sea, give: $0)[tone]! }
        giveWay(&px, width: width, height: height, line: line, tone: tone, skyGive: skyGive, seaGive: seaGive)
        let lowest = min(contrastOn(sky, give: skyGive)[tone]!, contrastOn(sea, give: seaGive)[tone]!)
        return Judgement(tone: tone, skyGive: skyGive, seaGive: seaGive, lowest: lowest)
    }

    /** The shader's give-way, as SeaText.kt's: toward 0.15 behind white words, 0.24 behind black. */
    private static func giveWay(
        _ px: inout [UInt8], width: Int, height: Int, line: Int,
        tone: Tone, skyGive: Double, seaGive: Double
    ) {
        if skyGive <= 0 && seaGive <= 0 { return }
        let band = max(1, feather * Double(height))
        for y in 0..<height {
            let f = RealSky.smoothstep(Double(line) - band / 2, Double(line) + band / 2, Double(y) + 0.5)
            let give = skyGive + (seaGive - skyGive) * f
            if give <= 0.001 { continue }
            for x in 0..<width {
                let k = (y * width + x) * 4
                var r = pow(Double(px[k]) / 255, 2.2)
                var g = pow(Double(px[k + 1]) / 255, 2.2)
                var b = pow(Double(px[k + 2]) / 255, 2.2)
                let l = 0.2126 * r + 0.7152 * g + 0.0722 * b
                switch tone {
                case .white:
                    if l <= 0.15 { continue }
                    let m = 1 + give * (0.15 / l - 1)
                    r *= m; g *= m; b *= m
                case .black:
                    if l >= 0.24 { continue }
                    let a = give * (0.24 - l) / (1 - l)
                    r += (1 - r) * a; g += (1 - g) * a; b += (1 - b) * a
                }
                func back(_ c: Double) -> UInt8 { UInt8(min(max(pow(min(max(c, 0), 1), 1 / 2.2) * 255, 0), 255)) }
                px[k] = back(r); px[k + 1] = back(g); px[k + 2] = back(b)
            }
        }
    }
}
