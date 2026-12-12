import { SUN_SIZE_PRESETS, SunSizePreset, presetById } from "./sunSize";
import { SUN_SINK_EASES, SunSink, SunSinkEase } from "./sunSink";

/**
 * The sunset quiz (MEL-405, SunsetQuizPage): every way Sea's sun could set
 * over five minutes, played one at a time on the real day card, in a shuffled
 * order and without its name, each answered yes or no. The yeses are a
 * shortlist, which can be quizzed again until one is left.
 *
 * An option is a sun size and a way of sinking. Only the size at Maghrib
 * shows in the clip, so the presets that are the same there - "Big at the
 * horizon", "Big at Maghrib only" - are left to "Big rising and setting".
 */

export const QUIZ_SINK_SECONDS = 300;

/** The sizes offered, smallest first: each a different size at Maghrib. */
export const QUIZ_SIZES: ReadonlyArray<string> = ["normal", "large", "larger", "rising-setting", "huge"];

export type QuizOption = {
  id: string;
  size: SunSizePreset;
  ease: SunSinkEase;
  sink: SunSink;
  label: string;
};

const easeLabel = (ease: SunSinkEase) => SUN_SINK_EASES.find((e) => e.id === ease)?.label ?? ease;

export function quizOption(id: string): QuizOption | null {
  const at = id.lastIndexOf("-");
  if (at < 0) return null;
  const size = presetById(id.slice(0, at));
  const ease = SUN_SINK_EASES.find((e) => e.id === id.slice(at + 1))?.id;
  if (size == null || ease == null || !QUIZ_SIZES.includes(size.id)) return null;
  return {
    id,
    size,
    ease,
    sink: { seconds: QUIZ_SINK_SECONDS, ease },
    label: `${size.label} sun, ${easeLabel(ease).toLowerCase()} sink (×${size.size.maghrib} at Maghrib)`,
  };
}

/** Every option, for the chosen sizes and eases. */
export function quizOptions(
  sizes: ReadonlyArray<string> = QUIZ_SIZES,
  eases: ReadonlyArray<SunSinkEase> = SUN_SINK_EASES.map((e) => e.id)
): string[] {
  return QUIZ_SIZES.filter((s) => sizes.includes(s)).flatMap((s) =>
    SUN_SINK_EASES.filter((e) => eases.includes(e.id)).map((e) => `${s}-${e.id}`)
  );
}

export const quizSizeLabel = (id: string) => SUN_SIZE_PRESETS.find((p) => p.id === id)?.label ?? id;

/** A shuffle with its own seed, so a reload keeps the order (mulberry32). */
export function shuffled<T>(items: ReadonlyArray<T>, seed: number): T[] {
  let a = seed >>> 0;
  const random = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export type QuizRun = {
  phase: "playing" | "results";
  round: number;
  queue: string[];
  index: number;
  answers: Record<string, boolean>;
  /**
   * Side by side: how many play at once, from `index`; missing is one at a
   * time. A card left unanswered when its screen is done is a no.
   */
  per?: number;
};

export type QuizState = { phase: "setup" } | QuizRun;

export function startQuiz(ids: ReadonlyArray<string>, round: number, seed: number): QuizState {
  if (ids.length === 0) return { phase: "setup" };
  return { phase: "playing", round, queue: shuffled(ids, seed), index: 0, answers: {} };
}

/** At most this many skies side by side: each is a WebGL context of its own. */
export const MAX_SIDE_BY_SIDE = 8;

/** As many screens as `max` needs, shared out evenly: 20 is 7, 7 and 6. */
export function perScreen(count: number, max = MAX_SIDE_BY_SIDE): number {
  return Math.ceil(count / Math.max(1, Math.ceil(count / max)));
}

/** Every option side by side, a screen of them at a time. */
export function startSideBySide(ids: ReadonlyArray<string>, round: number, seed: number): QuizState {
  const quiz = startQuiz(ids, round, seed);
  return quiz.phase === "setup" ? quiz : { ...quiz, per: perScreen(ids.length) };
}

/** The options on screen: one, or a screen of them side by side. */
export function onScreen(state: QuizState): string[] {
  if (state.phase !== "playing") return [];
  return state.queue.slice(state.index, state.index + (state.per ?? 1));
}

/** Side by side: keep one or drop it, before moving on. */
export function mark(state: QuizState, id: string, yes: boolean): QuizState {
  if (state.phase !== "playing" || !onScreen(state).includes(id)) return state;
  return { ...state, answers: { ...state.answers, [id]: yes } };
}

/** Side by side: the next screen, the unanswered on this one a no. */
export function nextScreen(state: QuizState): QuizState {
  if (state.phase !== "playing") return state;
  const answers = { ...state.answers };
  for (const id of onScreen(state)) answers[id] = answers[id] === true;
  const index = Math.min(state.queue.length, state.index + (state.per ?? 1));
  return { ...state, answers, index, phase: index >= state.queue.length ? "results" : "playing" };
}

export function answer(state: QuizState, yes: boolean): QuizState {
  if (state.phase !== "playing") return state;
  const id = state.queue[state.index];
  const answers = { ...state.answers, [id]: yes };
  const index = state.index + 1;
  return { ...state, answers, index, phase: index >= state.queue.length ? "results" : "playing" };
}

/** Back to the option before, its answer kept until it is answered again. */
export function back(state: QuizState): QuizState {
  if (state.phase === "setup" || state.index === 0) return state;
  // To the start of the screen before: the last screen can be short, so
  // `index` after it need not be a multiple of `per`.
  const per = state.per ?? 1;
  return { ...state, phase: "playing", index: Math.max(0, Math.floor((state.index - 1) / per) * per) };
}

/** The yeses, in the order they were shown. */
export function shortlist(state: QuizState): string[] {
  if (state.phase === "setup") return [];
  return state.queue.filter((id) => state.answers[id] === true);
}

/** How many of each size and each ease got a yes, out of how many shown. */
export function tally(state: QuizState): {
  sizes: Array<{ id: string; yes: number; of: number }>;
  eases: Array<{ id: SunSinkEase; yes: number; of: number }>;
} {
  const answered = state.phase === "setup" ? [] : state.queue.filter((id) => id in state.answers);
  const count = (match: (o: QuizOption) => boolean) => {
    const shown = answered.map(quizOption).filter((o): o is QuizOption => o != null && match(o));
    return { yes: shown.filter((o) => state.phase !== "setup" && state.answers[o.id]).length, of: shown.length };
  };
  return {
    sizes: QUIZ_SIZES.map((id) => ({ id, ...count((o) => o.size.id === id) })).filter((r) => r.of > 0),
    eases: SUN_SINK_EASES.map((e) => ({ id: e.id, ...count((o) => o.ease === e.id) })).filter((r) => r.of > 0),
  };
}

/** A stored quiz made safe: anything broken is a fresh start. */
export function sanitizeQuiz(raw: unknown): QuizState {
  const s = raw as Partial<QuizRun> | null;
  if (
    s == null ||
    (s.phase !== "playing" && s.phase !== "results") ||
    !Array.isArray(s.queue) ||
    s.queue.length === 0 ||
    !s.queue.every((id) => typeof id === "string" && quizOption(id) != null) ||
    typeof s.index !== "number" ||
    s.index < 0 ||
    s.index > s.queue.length ||
    typeof s.answers !== "object" ||
    s.answers == null
  ) {
    return { phase: "setup" };
  }
  const phase = s.index >= s.queue.length ? "results" : s.phase;
  const per = typeof s.per === "number" && s.per >= 1 ? Math.min(MAX_SIDE_BY_SIDE, Math.floor(s.per)) : undefined;
  return {
    phase,
    round: typeof s.round === "number" ? s.round : 1,
    queue: s.queue,
    index: s.index,
    answers: s.answers,
    ...(per == null ? {} : { per }),
  };
}

/** Where a clip starts and ends about Maghrib: ten seconds before the sink, twenty after. */
export const CLIP_LEAD_MS = (QUIZ_SINK_SECONDS + 10) * 1000;
export const CLIP_TAIL_MS = 20_000;
