/**
 * Sky V2: the real sky on the day card (MEL-376, designed in the "Real sky"
 * prototype, MEL-375).
 *
 * The card is drawn by a physical atmosphere (realSkyShader.ts) lit by the
 * real sun over the timetable's own place. Everything the shader is told -
 * where the sun is, how it is kept to the timetable, which way the card
 * looks, how far through dawn or dusk it is, how bright to expose it - is
 * decided here, in plain TypeScript, so it can be tested against every
 * location and zone, and so the widgets can port it line by line. The shader
 * only draws what this module says.
 *
 * Angles are in degrees and instants in epoch milliseconds throughout, as the
 * ports will have them. Azimuths run clockwise from north, 0 to 360.
 */

import { SunSink, sinkEase } from "./sunSink";
import { Prayer, PrayerDayTimes, PrayerLocation } from "./PrayerTimes";
import { authorityPlace, isTimetableLocation, type TimetableLocation } from "./PrayerTimeData";
import { fromOklab, toOklab } from "./sky";

const RAD = Math.PI / 180;
const MINUTE = 60_000;

export type Place = { lat: number; lon: number };

/**
 * Where each timetable's sky is seen from: the timetables' own reference
 * points (londonCalculation.ts, istanbulCalculation.ts), and Belfast's city
 * hall. An authority's place is seen from the point its authority computes
 * it at.
 */
const TIMETABLE_SKY_PLACES: Record<TimetableLocation, Place> = {
  [PrayerLocation.London]: { lat: 51.5073, lon: -0.12755 },
  [PrayerLocation.Belfast]: { lat: 54.5965, lon: -5.9301 },
  [PrayerLocation.Istanbul]: { lat: 41.014, lon: 28.972 },
};

export function skyPlaceFor(location: PrayerLocation): Place {
  if (isTimetableLocation(location)) return TIMETABLE_SKY_PLACES[location];
  const place = authorityPlace(location);
  return place ? { lat: place.latitude, lon: place.longitude } : TIMETABLE_SKY_PLACES[PrayerLocation.London];
}

/**
 * The look of the sky, as tuned in the prototype. Shared by the card and,
 * later, the widgets.
 */
export const SKY_LOOK = {
  /** The drawn sun's angular radius. The real one, 0.27, is under a pixel. */
  sunRadius: 1.6,
  /** How much of the sky the card spans, across. */
  fieldOfView: 130,
  /** Mie aerosol density; 1 is a clean day. */
  haze: 1.1,
  /** Glare a camera adds around the disc. */
  bloom: 0.35,
  /** Wind over the sea, m/s: how rough its small waves are (Cox and Munk). */
  wind: 2,
  /**
   * The most the sky behind a word is pulled toward what its colour needs.
   * Each word's patch of the mask says how much of this it takes - only as
   * much as it needs (giveNeeded).
   */
  give: 1,
} as const;

/** The drawn sun's height at Fajr and at Isha (Diyanet's angles). */
export const FAJR_ANGLE = -18;
export const ISHA_ANGLE = -17;

// ---------------------------------------------------------------------------
// Where the sun is.

/**
 * The real sun's height above the horizon and its bearing, from a
 * low-precision solar ephemeris (good to about 0.01 degrees), without
 * refraction.
 */
export function sunPosition(at: number, place: Place): { el: number; az: number } {
  const d = at / 86_400_000 + 2440587.5 - 2451545.0;
  const g = (357.529 + 0.98560028 * d) * RAD;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 0.00000036 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (((18.697374558 + 24.06570982441908 * d) % 24) + 24) % 24;
  const H = (gmst * 15 + place.lon) * RAD - ra;
  const lat = place.lat * RAD;
  const el = Math.asin(
    Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H)
  );
  const az = Math.atan2(
    -Math.sin(H) * Math.cos(dec),
    Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.sin(lat) * Math.cos(H)
  );
  return { el: el / RAD, az: (az / RAD + 360) % 360 };
}

// ---------------------------------------------------------------------------
// The day's times, as the sky needs them.

/**
 * The times around a day that the sky is fitted to: the day's own, and the
 * night either side of it - the Isha before its Fajr and the Fajr after its
 * Isha, from the neighbouring days, so the night's sun is fitted to the real
 * times on both ends.
 */
export type SkyTimes = {
  prevIsha: number;
  fajr: number;
  shuruq: number;
  duhr: number;
  asr: number;
  maghrib: number;
  isha: number;
  nextFajr: number;
};

export function skyTimesFor(
  yesterday: PrayerDayTimes,
  today: PrayerDayTimes,
  tomorrow: PrayerDayTimes
): SkyTimes {
  const t = (day: PrayerDayTimes, p: Prayer) => day[p].time.getTime();
  return {
    prevIsha: t(yesterday, Prayer.Isha),
    fajr: t(today, Prayer.Fajr),
    shuruq: t(today, Prayer.Shuruq),
    duhr: t(today, Prayer.Duhr),
    asr: t(today, Prayer.Asr),
    maghrib: t(today, Prayer.Maghrib),
    isha: t(today, Prayer.Isha),
    nextFajr: t(tomorrow, Prayer.Fajr),
  };
}

/** The six prayers' instants, in the strip's order. */
export function prayerInstants(times: SkyTimes): number[] {
  return [times.fajr, times.shuruq, times.duhr, times.asr, times.maghrib, times.isha];
}

function lerp(a: number, b: number, f: number): number {
  return a + (b - a) * f;
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

export function smoothstep(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Piecewise-straight between anchors: `at` is in order, `values` one per
 * anchor. Held at the ends outside them.
 */
function between(t: number, at: number[], values: number[]): number {
  if (t <= at[0]) return values[0];
  for (let i = 0; i < at.length - 1; i++) {
    if (t <= at[i + 1]) {
      return lerp(values[i], values[i + 1], (t - at[i]) / (at[i + 1] - at[i]));
    }
  }
  return values[values.length - 1];
}

// ---------------------------------------------------------------------------
// The sun, kept to the timetable.

/**
 * The sun as drawn.
 *
 * - `el`: the height the sky is lit from: the real one plus an offset that
 *   runs straight between anchors, so the sky's light agrees with the
 *   timetable: -18 at Fajr, the disc's upper edge on the horizon at Shuruq
 *   and at Maghrib, -17 at Isha. The timetables' Shuruq and Maghrib carry a
 *   safety margin, so the offset is a degree or two, and changes by a
 *   fraction of a degree an hour, which leaves the sky's colours true.
 * - `discEl`: where the disc and its reflection are drawn: `el`, lifted just
 *   clear of the line for the hour after Shuruq (shuruqLift).
 * - `az`: the real bearing.
 * - `trueEl`: the real height, unadjusted.
 */
export type ShownSun = { el: number; discEl: number; az: number; trueEl: number };

export function shownSun(
  now: number,
  times: SkyTimes,
  place: Place,
  radius: number = SKY_LOOK.sunRadius
): ShownSun {
  const real = sunPosition(now, place);
  const trueAt = (t: number) => sunPosition(t, place).el;
  const anchors = [times.prevIsha, times.fajr, times.shuruq, times.maghrib, times.isha, times.nextFajr];
  const targets = [ISHA_ANGLE, FAJR_ANGLE, -radius, -radius, ISHA_ANGLE, FAJR_ANGLE];
  const offsets = anchors.map((t, i) => targets[i] - trueAt(t));
  const el = real.el + between(now, anchors, offsets);
  return {
    el,
    discEl: el + shuruqLift((now - times.shuruq) / MINUTE, radius),
    az: real.az,
    trueEl: real.el,
  };
}

/**
 * How far the disc is lifted, `minutes` after Shuruq: in the first minute
 * after its upper edge meets the horizon it rises to sit just clear of the
 * line, past the timeline's dot, then rejoins its real path over the next
 * hour, never going backwards. Only the disc moves; the sky stays lit from
 * the unlifted sun.
 */
export function shuruqLift(minutes: number, radius: number = SKY_LOOK.sunRadius): number {
  const lift = 2 * radius + 1;
  if (!(minutes > 0)) return 0;
  if (minutes < 1) return lift * minutes * minutes * (3 - 2 * minutes);
  return lift * Math.max(0, 1 - (minutes - 1) / 60);
}

/** The disc's angular radius at a sun size scale (sunSize.ts, MEL-405). */
export function sunRadiusFor(scale: number): number {
  return SKY_LOOK.sunRadius * scale;
}

/**
 * Where a disc of `radius` is drawn (MEL-405): as `discEl` places the usual
 * one, its upper edge breaks the horizon the second Shuruq comes in and has
 * gone under it the second Maghrib does, whatever its size - so a larger disc
 * sits that much lower all day. The sky stays lit from `el`, the usual sun's,
 * so a size changes nothing but the disc, its glare and its glint.
 */
export function discElFor(
  now: number,
  times: SkyTimes,
  el: number,
  radius: number,
  sink?: SunSink
): number {
  return (
    el +
    SKY_LOOK.sunRadius -
    radius +
    (sink != null && sink.seconds > 0
      ? shuruqRise(now, times, radius, sink)
      : shuruqLift((now - times.shuruq) / MINUTE, radius)) +
    (sink == null ? 0 : maghribLift(now, times, radius, sink))
  );
}

/**
 * How far the disc is lifted after Shuruq when the sun sets slowly too
 * (sunSink.ts, MEL-405): Shuruq's own lift, `2r + 1`, eased in over as long
 * as the sink takes - under way at once but gently, so the disc breaks the
 * horizon on time and stays low a while rather than leaping up in the first
 * minute - then
 * held until Duhr and given back over the hour after it, as the sun starts
 * down. Given back any sooner, it went faster than the sun climbs near noon,
 * and on a winter morning a big disc crept back towards the sea.
 */
export function shuruqRise(now: number, times: SkyTimes, radius: number, sink: SunSink): number {
  const minutes = (now - times.shuruq) / MINUTE;
  if (!(minutes > 0)) return 0;
  const lift = 2 * radius + 1;
  const rise = sink.seconds / 60;
  if (minutes < rise) {
    // Half a smoothstep, half an ease-out: under way from the first second,
    // a quarter of the way up a minute in, and settling gently at the top.
    const x = minutes / rise;
    return lift * (x * x * (3 - 2 * x) + x * (2 - x)) / 2;
  }
  const afterDuhr = (now - times.duhr) / MINUTE;
  return lift * Math.min(1, Math.max(0, 1 - afterDuhr / 60));
}

/**
 * How high the disc may reach (MEL-405): this share of the card's sky, from
 * the horizon to the card's top, in degrees. The card's shape alone decides
 * it, never its words, so the sun's path is a function of the time and the
 * card's size. Measured from the words, it jumped whenever they changed and
 * held the sun too low.
 */
export const SUN_CEILING = 0.75;

export function ceilingFor(skyHeight: number, share: number = SUN_CEILING): number {
  return skyHeight * share;
}

/** `?ceiling=0.75` on a link: the share of the card's sky the disc may reach, to compare. */
export function ceilingShareFromParams(params: URLSearchParams): number | null {
  const share = Number(params.get("ceiling"));
  return params.has("ceiling") && share > 0 && share <= 1 ? share : null;
}

/**
 * The disc's arc squeezed under its ceiling (MEL-405, `ceilingFor`), as the
 * Sky theme squeezes its sun into the open band: up to a couple of degrees
 * over a radius it is where it always was, so Shuruq and Maghrib do not move,
 * and above that the higher it climbs the more it is compressed, approaching
 * - never reaching - a degree under the ceiling. So it keeps a sun's arc,
 * slowing towards noon, and stays on the card. Where the band is too narrow
 * for the disc, it keeps its lower edge clear of the sea.
 */
export function underCeiling(discEl: number, radius: number, ceiling: number | null): number {
  if (ceiling == null || !Number.isFinite(ceiling)) return discEl;
  const limit = Math.max(ceiling - 1 - radius, radius + 1.5);
  const knee = Math.min(radius + 2, limit - 0.5);
  if (discEl <= knee) return discEl;
  const room = limit - knee;
  return knee + room * (1 - Math.exp(-(discEl - knee) / room));
}

/**
 * How far the disc is lifted before Maghrib (sunSink.ts, MEL-405): enough to
 * keep it wholly above the sea - its lower edge a degree clear, as Shuruq's
 * lift leaves it - until the sink starts, `sink.seconds` before Maghrib, then
 * eased away to nothing at Maghrib itself, where the disc has just gone.
 * Before the sink the lift grows from nothing at Duhr, as the square of the
 * time gone, so it is slowest by noon, where the sun itself hardly moves,
 * and never quicker than the sun is sinking: the disc never goes back up. Nothing after
 * Maghrib, and nothing with the sink off.
 */
export function maghribLift(now: number, times: SkyTimes, radius: number, sink: SunSink): number {
  if (!(sink.seconds > 0) || now >= times.maghrib || now <= times.duhr) return 0;
  const lift = 2 * radius + 1;
  const start = times.maghrib - sink.seconds * 1000;
  if (now >= start) return lift * sinkEase((times.maghrib - now) / (sink.seconds * 1000), sink.ease);
  const u = Math.max(0, (now - times.duhr) / Math.max(1, start - times.duhr));
  return lift * u * u;
}

// ---------------------------------------------------------------------------
// Which way the card looks.

/**
 * The bearing at the middle of the card. It turns with the sun so that at
 * each prayer the sun stands straight over that prayer's dot - breaking the
 * horizon over Shuruq's, over Duhr's at Duhr - and between two prayers it
 * moves across in step with the clock. Overnight the view swings back from
 * Isha's bearing to the next Fajr's, where the dawn will gather. Only the
 * direction of the view changes, never its scale.
 *
 * `columns` are the six dots' places across the card, as shares of its width.
 */
export function viewBearing(
  now: number,
  times: SkyTimes,
  place: Place,
  columns: ReadonlyArray<number>,
  span: number = SKY_LOOK.fieldOfView
): number {
  const prayers = prayerInstants(times);
  const az = (t: number) => sunPosition(t, place).az;
  const facing = (t: number, column: number) => az(t) - (column - 0.5) * span;
  if (now >= times.fajr && now <= times.isha) {
    for (let i = 0; i < 5; i++) {
      if (now <= prayers[i + 1]) {
        const x = lerp(columns[i], columns[i + 1], (now - prayers[i]) / (prayers[i + 1] - prayers[i]));
        return az(now) - (x - 0.5) * span;
      }
    }
  }
  // Overnight: from the evening's Isha to the next Fajr, whichever night now is in.
  const [isha, fajr] = now < times.fajr ? [times.prevIsha, times.fajr] : [times.isha, times.nextFajr];
  return lerp(facing(isha, columns[5]), facing(fajr, columns[0]), clamp((now - isha) / (fajr - isha), 0, 1));
}

/**
 * The six dots' places across the card, as shares of its width, from the
 * strip's fixed grid - six columns with 2px between them, as the highlight's
 * pane is placed (PrayerDayCard.css) - never from the dots themselves, which
 * slide with their row. `left` is the strip's left edge from the card's.
 */
export function stripColumns(left: number, stripWidth: number, cardWidth: number): number[] {
  return [0, 1, 2, 3, 4, 5].map(
    (i) => (left + (i * (stripWidth + 2)) / 6 + (stripWidth - 10) / 12) / cardWidth
  );
}

/** Where a direction in the sky is on the card, in px from its top left. */
export function onCard(
  el: number,
  az: number,
  bearing: number,
  box: { width: number; height: number; horizon: number },
  span: number = SKY_LOOK.fieldOfView
): { x: number; y: number } {
  const perPx = span / box.width;
  const da = ((((az - bearing + 540) % 360) + 360) % 360) - 180;
  return { x: box.width / 2 + da / perPx, y: box.height - box.horizon - el / perPx };
}

/** How much of the disc shows above the horizon, 0 to 1: the lens flare's strength. */
export function discShowing(discEl: number, radius: number = SKY_LOOK.sunRadius): number {
  return clamp((discEl + radius) / (2 * radius), 0, 1);
}

// ---------------------------------------------------------------------------
// Light.

/**
 * Exposure: an eye's adaptation, one stop per 2.6 degrees the sun drops below
 * 4, capped so the model's own last light is gone by Isha's -17 - from there
 * the red twilight is the drawn shafaq alone, and it ends on time.
 */
export function exposure(el: number): number {
  const stops = Math.min(5.2, Math.max(0, (4 - el) / 2.6));
  return 0.55 * Math.pow(2, stops);
}

/** The stars: out once the sun is past civil twilight, full by -13. */
export function starsShowing(el: number): number {
  return smoothstep(-5, -13, el);
}

/**
 * Minutes since the Fajr the sky is waiting for or has just had: today's,
 * or after Isha the next. Negative before it. Drives the white thread's one
 * brightening as Fajr comes in; the dawn itself is timed by the sun's angle.
 */
export function fajrAge(now: number, times: SkyTimes): number {
  const fajr = now > times.isha ? times.nextFajr : times.fajr;
  return (now - fajr) / MINUTE;
}

/**
 * How far from Maghrib to Isha now is, 0 to 1, and outside that, below 0 or
 * past 1: the red twilight narrows and deepens over it, and is gone exactly
 * at Isha.
 */
export function duskProgress(now: number, times: SkyTimes): number {
  return (now - times.maghrib) / (times.isha - times.maghrib);
}

/**
 * The instant the atmosphere is drawn for: the minute, which is as fast as
 * the sky changes - except around Fajr, where the white thread brightens
 * once over a few minutes, and is drawn every five seconds. The atmosphere
 * is the expensive pass, so this is what keeps it to about once a minute.
 */
export function skyClock(now: number, times: SkyTimes): number {
  const age = fajrAge(now, times);
  const step = age > -1 && age < 6 ? 5_000 : MINUTE;
  return Math.floor(now / step) * step;
}

// ---------------------------------------------------------------------------
// Full screen (MEL-444): the same sky in a box of any shape.

/** The highest the full screen card looks: in portrait, its 60 degrees across. */
export const FULL_SCREEN_TOP = 97.5;
/** The furthest down its sea looks, as the widgets' does (RealSky.seaDegreesPerPixel). */
export const SEA_DEPTH = 25;

/**
 * How many degrees the full screen card spans, across. The card's own 130
 * where the sky is wide; less where it is tall, or it would look past
 * straight up and down the other side to a second horizon. 60 on a phone
 * held upright, 130 on its side.
 */
export function fullScreenField(width: number, skyHeight: number): number {
  return Math.min(SKY_LOOK.fieldOfView, (FULL_SCREEN_TOP * width) / Math.max(1, skyHeight));
}

/** Degrees a px of sea is worth, full screen: the sky's, but never more than SEA_DEPTH in all. */
export function fullScreenSea(degreesPerPx: number, horizon: number): number {
  return Math.min(degreesPerPx, SEA_DEPTH / Math.max(1, horizon));
}

/** The navy laid over the full screen sea by day, "r, g, b": pale names were lost on it near the horizon. */
export const SEA_TINT = [10, 34, 60] as const;
/** What is left of it at the foot of the screen, as a share. */
const SEA_TINT_FOOT = 0.12;

/** The tint's strength at the horizon: none while the sun is low, when the sea is dark and coloured. */
export function seaTint(sunEl: number, landscape: boolean): number {
  return (landscape ? 0.3 : 0.38) * smoothstep(3, 12, sunEl);
}

/** The tint at a share of the way down the sea: level for a third, then thinning. */
export function seaTintAt(strength: number, down: number): number {
  const foot = Math.min(strength, SEA_TINT_FOOT);
  return strength + (foot - strength) * clamp((down - 0.35) / 0.65, 0, 1);
}

/** The tint as CSS, painted over the canvas. */
export function seaTintBackground(strength: number): string {
  const at = (down: number) => `rgba(${SEA_TINT.join(", ")}, ${seaTintAt(strength, down).toFixed(3)})`;
  return `linear-gradient(180deg, ${at(0)} 0%, ${at(0.35)} 35%, ${at(1)} 100%)`;
}

/** The same tint on pixels read back from the canvas, which the words are judged on. */
export function tintSea(pixels: Pixels, horizon: number, strength: number): Pixels {
  if (strength <= 0) return pixels;
  const top = Math.max(0, Math.round(pixels.height - horizon));
  for (let y = top; y < pixels.height; y++) {
    const a = seaTintAt(strength, (y - top) / Math.max(1, horizon));
    for (let k = y * pixels.width * 4; k < (y + 1) * pixels.width * 4; k += 4) {
      for (let c = 0; c < 3; c++) {
        pixels.data[k + c] += (SEA_TINT[c] - pixels.data[k + c]) * a;
      }
    }
  }
  return pixels;
}

/** Everything the shader is told about the moment, apart from the layout. */
export type SkyMoment = {
  sun: ShownSun;
  bearing: number;
  exposure: number;
  fajrAge: number;
  dusk: number;
  stars: number;
};

export function skyMoment(
  now: number,
  times: SkyTimes,
  place: Place,
  columns: ReadonlyArray<number>,
  span: number = SKY_LOOK.fieldOfView
): SkyMoment {
  const sun = shownSun(now, times, place);
  return {
    sun,
    bearing: viewBearing(now, times, place, columns, span),
    exposure: exposure(sun.el),
    fajrAge: fajrAge(now, times),
    dusk: duskProgress(now, times),
    stars: starsShowing(sun.el),
  };
}

// ---------------------------------------------------------------------------
// Text.

export type Tone = "black" | "white";

/**
 * The highlight's frosted pane: how far it is mixed toward white over the
 * sky, for each text colour. The text under it is judged on the sky with the
 * pane composited in.
 */
export const PANE: Record<Tone, number> = { black: 0.38, white: 0.16 };

/**
 * The contrast the words need, as APCA's lightness contrast (Lc), the
 * perceptual measure being drafted for WCAG 3: 60 is its level for text of
 * this size and weight. WCAG 2's ratio was used first, and it is known to be
 * wrong on mid tones - it said only near-black read on a midday sky that
 * white reads on far better - so the text came out black.
 */
export const TARGET_CONTRAST = 60;

/**
 * APCA's lightness contrast of text of luminance `text` on a background of
 * luminance `bg` (APCA-W3 0.0.98G), as a magnitude from 0 to about 106,
 * whichever way round. The luminances are APCA's own (apcaLuminance,
 * luminancesUnder), not WCAG 2's.
 */
export function apca(text: number, bg: number): number {
  const soft = (y: number) => (y < 0.022 ? y + Math.pow(0.022 - y, 1.414) : y);
  const t = soft(Math.max(0, text));
  const b = soft(Math.max(0, bg));
  if (b > t) {
    const s = (Math.pow(b, 0.56) - Math.pow(t, 0.57)) * 1.14;
    return s < 0.1 ? 0 : (s - 0.027) * 100;
  }
  const s = (Math.pow(b, 0.65) - Math.pow(t, 0.62)) * 1.14;
  return s > -0.1 ? 0 : -(s + 0.027) * 100;
}

/** sRGB channel, 0 to 255, to linear light. */
export function linear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

const LINEAR = Array.from({ length: 256 }, (_, i) => linear(i));

/** A channel, 0 to 255, as APCA linearises it: a plain 2.4 power. */
const APCA_LINEAR = Array.from({ length: 256 }, (_, i) => Math.pow(i / 255, 2.4));

/** APCA's luminance of a #rrggbb colour. */
export function apcaLuminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (
    0.2126729 * APCA_LINEAR[(n >> 16) & 255] +
    0.7151522 * APCA_LINEAR[(n >> 8) & 255] +
    0.072175 * APCA_LINEAR[n & 255]
  );
}

/** A sorted list of the relative luminance of every other pixel in a box. */
export type Pixels = {
  /** RGBA, rows top-down. */
  data: Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
};

/**
 * How far the full screen card's glass darkens what is behind it under pale
 * text, before its white is mixed in: over the sun's reflection the plain
 * pane was too pale to read on. The same number is in FullScreenCard.css.
 */
export const GLASS_BRIGHTNESS = 0.68;

/**
 * The luminances under a box (in the pixels' own coordinates), every second
 * pixel each way, sorted, with the pane mixed in when there is one, over
 * pixels first dimmed to `brightness` (without a pane, neither applies).
 */
export function luminancesUnder(
  pixels: Pixels,
  box: { left: number; top: number; right: number; bottom: number },
  pane = 0,
  brightness = 1
): number[] {
  const x0 = Math.max(0, Math.floor(box.left));
  const x1 = Math.min(pixels.width, Math.ceil(box.right));
  const y0 = Math.max(0, Math.floor(box.top));
  const y1 = Math.min(pixels.height, Math.ceil(box.bottom));
  const out: number[] = [];
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const k = (y * pixels.width + x) * 4;
      let r = pixels.data[k];
      let g = pixels.data[k + 1];
      let b = pixels.data[k + 2];
      if (pane) {
        r *= brightness;
        g *= brightness;
        b *= brightness;
        r += (255 - r) * pane;
        g += (255 - g) * pane;
        b += (255 - b) * pane;
      }
      out.push(
        0.2126729 * APCA_LINEAR[r | 0] + 0.7151522 * APCA_LINEAR[g | 0] + 0.072175 * APCA_LINEAR[b | 0]
      );
    }
  }
  return out.sort((a, b) => a - b);
}

function percentile(sorted: number[], q: number): number {
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] : 0;
}

/**
 * What each colour gets against a word's background: black judged against
 * the darkest 5% of the pixels under it, white against the brightest 5%, so
 * one bright glint under "Fajr" counts.
 */
export function contrastOn(
  forBlack: number[],
  forWhite: number[] = forBlack,
  give = 0
): Record<Tone, number> {
  return {
    black: apca(0, givenWay("black", percentile(forBlack, 0.05), give)),
    white: apca(1, givenWay("white", percentile(forWhite, 0.95), give)),
  };
}

/**
 * A background's luminance once the sky has given way behind words of that
 * tone at strength `give`, as the shader does it: pulled down toward 0.15
 * behind pale words, lifted toward 0.24 behind dark ones, only where it is
 * past that. Judged this way, each colour is weighed against the sky it will
 * actually be read on: judged on the raw sky, the sun's bloom beside the
 * countdown ruled pale text out, though the sky darkens behind it.
 */
export function givenWay(tone: Tone, bg: number, give: number): number {
  if (give <= 0) return bg;
  return tone === "white"
    ? bg > 0.15 ? bg - give * (bg - 0.15) : bg
    : bg < 0.24 ? bg + give * (0.24 - bg) : bg;
}

/** A word as judged: what each colour gets, and how much it counts (its size). */
export type JudgedWord = { contrast: Record<Tone, number>; weight: number };

/**
 * One colour for every word in a group. The colour that leaves the smaller
 * total shortfall below TARGET_CONTRAST wins, each word counted by the square root of
 * its area. The colour already on the card is kept until the other is
 * clearly better, so it does not flip back and forth as the sky changes or
 * the sea glints.
 */
export function chooseTone(words: ReadonlyArray<JudgedWord>, current: Tone | null): Tone {
  const short = { black: 0, white: 0 };
  for (const word of words) {
    short.black += word.weight * Math.max(0, TARGET_CONTRAST - word.contrast.black);
    short.white += word.weight * Math.max(0, TARGET_CONTRAST - word.contrast.white);
  }
  const best: Tone = short.black <= short.white ? "black" : "white";
  if (current == null) return best;
  const other: Tone = current === "black" ? "white" : "black";
  return short[other] < short[current] * 0.7 - 8 ? other : current;
}

/** The mean colour under some boxes, every second pixel each way, as #rrggbb. */
export function averageUnder(
  pixels: Pixels,
  boxes: ReadonlyArray<{ left: number; top: number; right: number; bottom: number }>
): string {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (const box of boxes) {
    const x0 = Math.max(0, Math.floor(box.left));
    const x1 = Math.min(pixels.width, Math.ceil(box.right));
    const y0 = Math.max(0, Math.floor(box.top));
    const y1 = Math.min(pixels.height, Math.ceil(box.bottom));
    for (let y = y0; y < y1; y += 2) {
      for (let x = x0; x < x1; x += 2) {
        const k = (y * pixels.width + x) * 4;
        r += LINEAR[pixels.data[k]];
        g += LINEAR[pixels.data[k + 1]];
        b += LINEAR[pixels.data[k + 2]];
        n++;
      }
    }
  }
  if (n === 0) return "#808080";
  const enc = (v: number) => {
    const c = v / n;
    const s = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
    return Math.round(Math.max(0, Math.min(1, s)) * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${enc(r)}${enc(g)}${enc(b)}`;
}

/**
 * The contrast text of luminance `y` gets over a word's background: dark
 * text judged against the darkest 5% of the pixels under it, light text
 * against the brightest 5%, as contrastOn does for pure black and white.
 */
export function contrastFor(
  tone: Tone,
  y: number,
  forBlack: number[],
  forWhite: number[] = forBlack,
  give = 0
): number {
  return tone === "black"
    ? apca(y, givenWay("black", percentile(forBlack, 0.05), give))
    : apca(y, givenWay("white", percentile(forWhite, 0.95), give));
}

/** The most colour a tint takes from the sky behind it, as OKLab chroma. */
export const TINT_CHROMA: Record<Tone, number> = { black: 0.13, white: 0.05 };
/** The share of the background's own chroma a tint keeps, up to that. */
export const TINT_SHARE: Record<Tone, number> = { black: 1.6, white: 0.6 };
/**
 * The least colour a tint has, wherever the sky has a hue at all: deep text
 * on a pale, greyish sky has to be very dark to read, and with only the
 * sky's own little colour it looked black; with this it reads as navy.
 */
export const TINT_FLOOR: Record<Tone, number> = { black: 0.09, white: 0.02 };
/**
 * The contrast a tint aims for: a little over TARGET_CONTRAST, since the sky
 * moves under the words between judgings.
 */
export const TINT_CONTRAST = 64;

/**
 * The text colour for a group of words: the background's own hue, as light
 * as dark text can be, or as dark as light text can be, while the words still
 * read at TINT_CONTRAST against the worst of what is behind them. So on a
 * bright sky the text is a clear mid blue rather than near-black, on a dimmer
 * one it is deeper, and where only pure black or white will do, it is that.
 * `meets` says what the weakest word would get with a colour of luminance y.
 * Never worse than the pure colour: the goal is capped at what that gets.
 */
export function tintFor(tone: Tone, background: string, meets: (y: number) => number): string {
  const pure = tone === "black" ? "#000000" : "#ffffff";
  const [, a, b] = toOklab(background);
  const chroma = Math.hypot(a, b);
  const want = Math.min(
    Math.max(chroma * TINT_SHARE[tone], chroma > 0.012 ? TINT_FLOOR[tone] : 0),
    TINT_CHROMA[tone]
  );
  const keep = chroma > 1e-4 ? want / chroma : 0;
  const goal = Math.min(TINT_CONTRAST, meets(tone === "black" ? 0 : 1));
  // From the middle out to the extreme, the first lightness that reads. The
  // colour fades as it nears the end, so pure black or white is the last step.
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const L = tone === "black" ? 0.62 * (1 - f) : 0.82 + 0.18 * f;
    const c = keep * (1 - f * f * f);
    const colour = fromOklab([L, a * c, b * c]);
    if (meets(apcaLuminance(colour)) >= goal) return colour;
  }
  return pure;
}

/**
 * The halo a word gets once the sky has given way, as a strength from 0 (none)
 * to 1: only as strong as the shortfall that is still left. A last resort.
 */
export function haloFor(contrast: number, target = TARGET_CONTRAST): number {
  const need = Math.max(0, (target - contrast) / 30);
  return need <= 0 ? 0 : Math.min(HALO_CAP, 0.2 + need);
}

/** The strongest halo: past it the halo read as a smudge of its own. */
export const HALO_CAP = 0.6;

/** The CSS text-shadow for a halo of that strength behind text of that colour. */
export function haloShadow(tone: Tone, strength: number): string {
  if (strength <= 0) return "none";
  const c = tone === "white" ? "0, 0, 0" : "255, 255, 255";
  const a = (k: number) => (k * strength).toFixed(2);
  return `0 0 1px rgba(${c}, ${a(0.35)}), 0 0 6px rgba(${c}, ${a(0.45)}), 0 0 14px rgba(${c}, ${a(0.35)})`;
}

/**
 * How far the prayers that are not next are faded: the same on every one, and
 * only as far as the weakest word on the card can spare.
 */
export function dimFor(lowest: number): number {
  return lowest >= 90 ? 0.72 : lowest >= 75 ? 0.85 : 1;
}

// ---------------------------------------------------------------------------
// The sky giving way.

/** The give-way mask is drawn at this share of the card's size, then blurred. */
export const MASK_SCALE = 1 / 4;
/** Each word's patch reaches this far past its box, in card px. */
export const MASK_PAD = 6;
/** The box blur's radius, in mask px; run three times over, near a Gaussian. */
export const MASK_BLUR = 3;

/**
 * The mask the shader reads to make the sky give way behind the words: red
 * behind white words (darken), green behind black ones (lighten), each word's
 * box padded, then blurred three times over so each patch fades out like
 * haze rather than ending at a box. Boxes are in card px; the mask is RGBA,
 * rows top-down.
 */
export function giveWayMask(
  card: { width: number; height: number },
  words: ReadonlyArray<{
    box: { left: number; top: number; right: number; bottom: number };
    tone: Tone;
    /** How much of the give-way this patch takes, 0 to 1. */
    strength?: number;
  }>
): { data: Uint8Array; width: number; height: number } {
  const width = Math.max(2, Math.round(card.width * MASK_SCALE));
  const height = Math.max(2, Math.round(card.height * MASK_SCALE));
  let red: Float32Array = new Float32Array(width * height);
  let green: Float32Array = new Float32Array(width * height);
  for (const { box, tone, strength = 1 } of words) {
    const plane = tone === "white" ? red : green;
    const value = 255 * Math.max(0, Math.min(1, strength));
    const x0 = Math.max(0, Math.round((box.left - MASK_PAD) * MASK_SCALE));
    const x1 = Math.min(width, Math.round((box.right + MASK_PAD) * MASK_SCALE));
    const y0 = Math.max(0, Math.round((box.top - MASK_PAD) * MASK_SCALE));
    const y1 = Math.min(height, Math.round((box.bottom + MASK_PAD) * MASK_SCALE));
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) plane[y * width + x] = Math.max(plane[y * width + x], value);
  }
  for (let i = 0; i < 3; i++) {
    red = boxBlur(red, width, height, MASK_BLUR);
    green = boxBlur(green, width, height, MASK_BLUR);
  }
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = Math.min(255, Math.round(red[i]));
    data[i * 4 + 1] = Math.min(255, Math.round(green[i]));
    data[i * 4 + 3] = 255;
  }
  return { data, width, height };
}

/**
 * The contrast a word needs, by its size: APCA asks Lc 60 of text this
 * size, and Lc 45 of large text such as the countdown.
 */
export function targetFor(role: string): number {
  return role.startsWith("remaining") ? LARGE_TARGET_CONTRAST : TARGET_CONTRAST;
}

/** APCA's level for large text: the countdown. */
export const LARGE_TARGET_CONTRAST = 45;

/**
 * The most of the give-way any word takes. Beside the sun a word can need
 * all of it, and at full strength the sky darkened to a heavy smudge behind
 * the words; past this a word is left a little short, and gets a faint halo.
 */
export const GIVE_CAP = 0.55;

/**
 * How much give-way a word needs, 0 to GIVE_CAP: the least that brings it to
 * `target` (or as near as the cap allows), found by halving. `got(give)` is
 * what the word gets with the sky given way that far.
 */
export function giveNeeded(got: (give: number) => number, target = TARGET_CONTRAST): number {
  if (got(0) >= target) return 0;
  if (got(GIVE_CAP) < target) return GIVE_CAP;
  let lo = 0;
  let hi = GIVE_CAP;
  for (let i = 0; i < 8; i++) {
    const mid = (lo + hi) / 2;
    if (got(mid) >= target) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** The share of full give-way a tint is chosen to leave room for: the rest is kept for the words in the glare. */
export const TINT_GIVE = 0.5;

/**
 * How strongly the sky gives way under a box, from 0 to 1: the mask's red
 * plane (giveWayMask) read over the box, at the weaker end - its fifth
 * lowest in twenty - since a word's edges sit where the blurred patch is
 * fading and the worst pixels there are the ones that count.
 */
export function maskUnder(
  mask: { data: Uint8Array; width: number; height: number },
  box: { left: number; top: number; right: number; bottom: number }
): number {
  const x0 = Math.max(0, Math.floor(box.left * MASK_SCALE));
  const x1 = Math.min(mask.width, Math.ceil(box.right * MASK_SCALE));
  const y0 = Math.max(0, Math.floor(box.top * MASK_SCALE));
  const y1 = Math.min(mask.height, Math.ceil(box.bottom * MASK_SCALE));
  const values: number[] = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) values.push(mask.data[(y * mask.width + x) * 4]);
  if (values.length === 0) return 0;
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length * 0.25)] / 255;
}

/** One horizontal and one vertical pass of a box blur, edges counted as black. */
function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const across = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  const n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let acc = 0;
    for (let x = 0; x <= r && x < w; x++) acc += src[y * w + x];
    for (let x = 0; x < w; x++) {
      across[y * w + x] = acc / n;
      if (x + r + 1 < w) acc += src[y * w + x + r + 1];
      if (x - r >= 0) acc -= src[y * w + x - r];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = 0; y <= r && y < h; y++) acc += across[y * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = acc / n;
      if (y + r + 1 < h) acc += across[(y + r + 1) * w + x];
      if (y - r >= 0) acc -= across[(y - r) * w + x];
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// The water's pace.

/** How fast the water is drawn, and how the page's frames have been keeping time. */
export type WaterPace = {
  /** Water frames a second now; Infinity is every frame the screen draws. */
  fps: number;
  /** The fastest it may go: Infinity, or 15 where WebGL is drawn by the CPU. */
  top: number;
  /** Late frames, net of on-time ones. */
  slow: number;
  /** On-time frames in a row since the pace last changed. */
  calm: number;
};

/** Every frame the screen draws, to begin with. */
export const WATER_START: WaterPace = { fps: Infinity, top: Infinity, slow: 0, calm: 0 };

/** The steps the water slows through, fastest first. It never stops. */
const WATER_STEPS = [Infinity, 30, 15, 8];

/** A frame later than this is late, whatever the screen's own rate. */
const LATE_GAP_MS = 50;

/** Late frames, net of on-time ones, that make the water slow down a step. */
const LATE_FRAMES = 12;

/** On-time frames in a row, at a slower pace, that let it speed up a step. */
const CALM_FRAMES = 300;

/**
 * The pace after one more frame, `gap` ms after the last. The water is
 * every frame's work for the GPU, so if the page's frames come late - under
 * 20 a second, which no screen asks for, not even a 30 Hz one in battery
 * saving - it is drawn less often: 30, 15, then 8 times a second. A frame on
 * time takes one late one back, so a hitch now and then changes nothing, and
 * five seconds or so of frames on time speed it up a step again.
 *
 * Late is a fixed gap, not a multiple of the shortest seen: phones change
 * their screen's rate as they please, 120 Hz to 60 and back, and against a
 * 120 Hz frame every 60 Hz one looked late, which stilled the water for good.
 */
export function nextWaterPace(pace: WaterPace, gap: number): WaterPace {
  const step = (by: number) => {
    const at = Math.max(0, WATER_STEPS.indexOf(pace.fps));
    const fps = WATER_STEPS[Math.min(WATER_STEPS.length - 1, Math.max(0, at + by))];
    return { ...pace, fps: Math.min(fps, pace.top), slow: 0, calm: 0 };
  };
  if (gap > LATE_GAP_MS) {
    const slow = pace.slow + 1;
    return slow >= LATE_FRAMES ? step(1) : { ...pace, slow, calm: 0 };
  }
  const calm = pace.calm + 1;
  if (calm >= CALM_FRAMES && pace.fps < pace.top) return step(-1);
  return { ...pace, slow: Math.max(0, pace.slow - 1), calm };
}
