/**
 * How big the sun is drawn (MEL-405): a prototype for trying larger suns on
 * the day card and the widgets, where a big one makes Shuruq and Maghrib
 * easier to see.
 *
 * A size is a scale at each of the four prayers the sun is up for - Shuruq,
 * Duhr, Asr and Maghrib - with 1 the size it has always been. Between two
 * prayers it eases from one to the other; before Shuruq it is Shuruq's and
 * after Maghrib Maghrib's, so the sun keeps the size it rose or set at.
 *
 * - It is Sea's alone: the Sky theme's sun, on the card and the widgets,
 *   keeps its usual size whatever is set.
 * - Sea scales the disc's angular radius (`sunRadiusFor`), and so its glare
 *   and its glint on the water, which the shader works out from the radius.
 *   Whatever its size, its upper edge breaks the horizon the second Shuruq
 *   comes in and has gone under it the second Maghrib does (`discElFor`),
 *   its glare with it; a big one takes longer to rise and set.
 * - The default is Huge at the horizon (`DEFAULT_SUN_SIZE`); Normal is the
 *   size it always was.
 * - The widgets get the four numbers in the payload (`sunSize`), written only
 *   when they are not all 1, and ease between the day's prayer times the
 *   same way (`WidgetSunSize` on both phones), for Sea's disc alone.
 */

export type SunSize = {
  shuruq: number;
  duhr: number;
  asr: number;
  maghrib: number;
};

export const SUN_SIZE_PRAYERS = ["shuruq", "duhr", "asr", "maghrib"] as const;
export type SunSizePrayer = (typeof SUN_SIZE_PRAYERS)[number];

/** The scale each prayer's slider runs over. */
export const SUN_SCALE_MIN = 0.5;
export const SUN_SCALE_MAX = 4;

/** The sun's usual size, as it always was: the Normal preset. */
export const NORMAL_SUN_SIZE: SunSize = { shuruq: 1, duhr: 1, asr: 1, maghrib: 1 };

/**
 * Sea's default (MEL-405): huge rising and setting, where it is hardest to
 * see, and twice its usual size through the day. The Huge at the horizon
 * preset.
 */
export const DEFAULT_SUN_SIZE: SunSize = { shuruq: 3, duhr: 2, asr: 2, maghrib: 3 };

export type SunSizePreset = { id: string; label: string; size: SunSize };

/** Prototypes to flick between. Anything else is "Custom". */
export const SUN_SIZE_PRESETS: ReadonlyArray<SunSizePreset> = [
  { id: "normal", label: "Normal", size: NORMAL_SUN_SIZE },
  { id: "large", label: "Large", size: { shuruq: 1.5, duhr: 1.5, asr: 1.5, maghrib: 1.5 } },
  { id: "larger", label: "Larger", size: { shuruq: 2, duhr: 2, asr: 2, maghrib: 2 } },
  { id: "huge", label: "Huge", size: { shuruq: 3, duhr: 3, asr: 3, maghrib: 3 } },
  // Big where it is hard to see, low on the horizon, as the moon looks
  // bigger there; its usual size overhead.
  { id: "horizon", label: "Big at the horizon", size: { shuruq: 2.5, duhr: 1, asr: 1.4, maghrib: 2.5 } },
  // Big rising and big setting, its usual size from Duhr to Asr.
  { id: "rising-setting", label: "Big rising and setting", size: { shuruq: 2.5, duhr: 1, asr: 1, maghrib: 2.5 } },
  // Huge rising and setting, as the sunset quiz's favourite, and a little
  // smaller through the day.
  { id: "horizon-huge", label: "Huge at the horizon", size: DEFAULT_SUN_SIZE },
  { id: "rising", label: "Big at Shuruq only", size: { shuruq: 2.5, duhr: 1, asr: 1, maghrib: 1 } },
  { id: "setting", label: "Big at Maghrib only", size: { shuruq: 1, duhr: 1, asr: 1, maghrib: 2.5 } },
];

const clampScale = (n: number) => Math.min(SUN_SCALE_MAX, Math.max(SUN_SCALE_MIN, n));

/**
 * A stored or linked size made safe: none at all is the default, and a
 * missing or broken number is 1.
 */
export function sanitizeSunSize(raw: unknown): SunSize {
  if (raw == null || typeof raw !== "object") return { ...DEFAULT_SUN_SIZE };
  const from = (raw ?? {}) as Partial<Record<SunSizePrayer, unknown>>;
  const one = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? clampScale(v) : 1);
  return {
    shuruq: one(from.shuruq),
    duhr: one(from.duhr),
    asr: one(from.asr),
    maghrib: one(from.maghrib),
  };
}

export function sameSunSize(a: SunSize, b: SunSize): boolean {
  return SUN_SIZE_PRAYERS.every((p) => Math.abs(a[p] - b[p]) < 1e-6);
}

/** Whether a size is the sun's usual one, which the widgets need not be told. */
export function isNormalSunSize(size: SunSize | undefined): boolean {
  return size == null || sameSunSize(size, NORMAL_SUN_SIZE);
}

/** The preset a size is, or null for a custom one. */
export function presetFor(size: SunSize): SunSizePreset | null {
  return SUN_SIZE_PRESETS.find((p) => sameSunSize(p.size, size)) ?? null;
}

/** A preset by id, for a link's `?sun=`. */
export function presetById(id: string | null): SunSizePreset | null {
  return SUN_SIZE_PRESETS.find((p) => p.id === id) ?? null;
}

/** The four prayers' instants, in epoch ms. */
export type SunSizeTimes = { shuruq: number; duhr: number; asr: number; maghrib: number };

/**
 * The sun's scale at `now`: each prayer's own at its time, eased (smoothstep)
 * between neighbours, and held before Shuruq and after Maghrib.
 */
export function sunScaleAt(now: number, times: SunSizeTimes, size: SunSize | undefined): number {
  if (size == null) return 1;
  const at = SUN_SIZE_PRAYERS.map((p) => times[p]);
  const scale = SUN_SIZE_PRAYERS.map((p) => size[p]);
  if (!(now > at[0])) return scale[0];
  for (let i = 0; i < 3; i++) {
    if (now <= at[i + 1]) {
      const span = at[i + 1] - at[i];
      const u = span > 0 ? (now - at[i]) / span : 1;
      const s = u * u * (3 - 2 * u);
      return scale[i] + (scale[i + 1] - scale[i]) * s;
    }
  }
  return scale[3];
}
