/**
 * How the sun sets on Sea's card (MEL-405, a prototype): Maghrib is when a
 * lot of people will have the app open, in Ramadan above all, so the sun
 * stays wholly above the sea through the afternoon and sinks under it in the
 * last moments before Maghrib, gone the second it comes in.
 *
 * - `seconds`: how long the sink takes, from the disc's lower edge just
 *   clear of the sea to its upper edge gone under it. 0 is the plain
 *   timetable path (`discElFor` alone), where the disc is only a sliver above
 *   the sea in the last few minutes.
 * - `ease`: how the sink moves - smooth (starts and ends gently, as Shuruq's
 *   rise does), steady (one speed throughout), plunge (slow at first, then
 *   faster, as though it drops into the sea), linger (quick at first, then
 *   slowing as the last of it goes).
 *
 * Before the sink the disc is lifted by just enough to keep it clear of the
 * sea (`maghribLift` in realSky.ts), the lift growing slowly from Duhr so
 * the sun's own movement across the afternoon looks no different.
 */

export type SunSinkEase = "smooth" | "steady" | "plunge" | "linger";

export type SunSink = { seconds: number; ease: SunSinkEase };

export const SUN_SINK_EASES: ReadonlyArray<{ id: SunSinkEase; label: string }> = [
  { id: "smooth", label: "Smooth" },
  { id: "steady", label: "Steady" },
  { id: "plunge", label: "Plunge" },
  { id: "linger", label: "Linger" },
];

/** The sink's lengths offered, in seconds; 0 is off. */
export const SUN_SINK_SECONDS: ReadonlyArray<{ seconds: number; label: string }> = [
  { seconds: 0, label: "Off" },
  { seconds: 10, label: "10s" },
  { seconds: 20, label: "20s" },
  { seconds: 30, label: "30s" },
  { seconds: 60, label: "1 min" },
  { seconds: 120, label: "2 min" },
  { seconds: 300, label: "5 min" },
];

/**
 * Sea's default (MEL-405): kept above the sea until five minutes before
 * Maghrib, then plunging under it.
 */
export const DEFAULT_SUN_SINK: SunSink = { seconds: 300, ease: "plunge" };

const MAX_SECONDS = 600;

/** A stored or linked sink made safe. */
export function sanitizeSunSink(raw: unknown): SunSink {
  const from = (raw ?? {}) as Partial<Record<keyof SunSink, unknown>>;
  const seconds =
    typeof from.seconds === "number" && Number.isFinite(from.seconds)
      ? Math.min(MAX_SECONDS, Math.max(0, from.seconds))
      : DEFAULT_SUN_SINK.seconds;
  const ease = SUN_SINK_EASES.some((e) => e.id === from.ease)
    ? (from.ease as SunSinkEase)
    : DEFAULT_SUN_SINK.ease;
  return { seconds, ease };
}

/** A link's `?sink=60&ease=plunge`, or null when it names none. */
export function sinkFromParams(params: URLSearchParams): SunSink | null {
  const sink = params.get("sink");
  const ease = params.get("ease");
  if (sink == null && ease == null) return null;
  return sanitizeSunSink({
    seconds: sink === "off" ? 0 : sink == null ? undefined : Number(sink),
    ease: ease ?? undefined,
  });
}

/**
 * How much of the lift is left `u` of the way back from Maghrib through
 * the sink: 1 as it starts (u = 1), 0 at Maghrib (u = 0).
 */
export function sinkEase(u: number, ease: SunSinkEase): number {
  const x = Math.min(1, Math.max(0, u));
  switch (ease) {
    case "steady":
      return x;
    // Slow to leave the top, quickest as it goes under.
    case "plunge":
      return 1 - (1 - x) * (1 - x);
    // Quick to start down, slowing for the last of it.
    case "linger":
      return x * x;
    default:
      return x * x * (3 - 2 * x);
  }
}
