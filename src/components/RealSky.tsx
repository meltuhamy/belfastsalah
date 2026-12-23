import React, {
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import {
  GLASS_BRIGHTNESS,
  JudgedWord,
  PANE,
  Place,
  SKY_LOOK,
  SkyTimes,
  Tone,
  WATER_START,
  apcaLuminance,
  averageUnder,
  maskUnder,
  giveNeeded,
  targetFor,
  TARGET_CONTRAST,
  TINT_GIVE,
  chooseTone,
  contrastFor,
  contrastOn,
  dimFor,
  discElFor,
  underCeiling,
  ceilingFor,
  ceilingShareFromParams,
  discShowing,
  fullScreenField,
  fullScreenSea,
  giveWayMask,
  haloFor,
  haloShadow,
  luminancesUnder,
  nextWaterPace,
  onCard,
  seaTint,
  seaTintBackground,
  tintSea,
  shownSun,
  skyClock,
  skyMoment,
  stripColumns,
  sunRadiusFor,
  tintFor,
  viewBearing,
} from "../lib/realSky";
import { RealSkyRenderer } from "../lib/realSkyRenderer";
import StarField from "./StarField";
import LensFlare from "./LensFlare";
import { RAY_LAYERS } from "../lib/sunRays";
import { SunSize, sunScaleAt } from "../lib/sunSize";
import { SunSink, sanitizeSunSink } from "../lib/sunSink";
import "./RealSky.css";

type Box = { left: number; top: number; right: number; bottom: number };

/** A piece of text on the card that takes the sky's text colour. */
type Word = { role: string; el: HTMLElement; box: Box; onPane: boolean };

const TEXT = ":not(.PrayerDayCard__leaving *):not(.PrayerDayCard__fit-probe *)";

/** The card's words, with their glyph boxes in card px. */
type Group = "sky" | "strip";
const GROUPS: ReadonlyArray<Group> = ["sky", "strip"];
/** The strip's cells are one group, on the sea; everything else is on the sky. */
const groupOf = (word: Word): Group => (word.role.startsWith("cell-") ? "strip" : "sky");

/** Takes the halos off every word on the card, judged or not. */
function clearHalos(card: HTMLElement): void {
  card
    .querySelectorAll<HTMLElement>(
      ".PrayerDayCard__label, .PrayerDayCard__remaining, .PrayerDayCard__since, .PrayerDayCard__meta > p, [data-testid=strip-cell]"
    )
    .forEach((el) => el.style.removeProperty("text-shadow"));
}

function wordsOn(card: HTMLElement): Word[] {
  const origin = card.getBoundingClientRect();
  const boxOf = (el: Element): Box | null => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    const b = r.width > 0 ? r : el.getBoundingClientRect();
    if (b.width === 0 || b.height === 0) return null;
    return {
      left: b.left - origin.left,
      top: b.top - origin.top,
      right: b.right - origin.left,
      bottom: b.bottom - origin.top,
    };
  };
  const words: Word[] = [];
  const add = (
    role: string,
    el: HTMLElement,
    box: Box | null,
    onPane = false
  ) => {
    // Only what is on the card is judged: the row's other cells are off it.
    const middle = box == null ? -1 : (box.left + box.right) / 2;
    if (box != null && middle > 0 && middle < origin.width) {
      words.push({ role, el, box, onPane });
    }
  };
  const one = (role: string, selector: string) =>
    card
      .querySelectorAll<HTMLElement>(selector + TEXT)
      .forEach((el, i) => add(`${role}-${i}`, el, boxOf(el)));
  one("label", ".PrayerDayCard__label");
  one("remaining", ".PrayerDayCard__remaining");
  one("since", ".PrayerDayCard__since");
  one("meta", ".PrayerDayCard__meta > p");
  card
    .querySelectorAll<HTMLElement>("[data-testid=strip-cell]")
    .forEach((cell, i) => {
      const name = cell.querySelector(".PrayerDayCard__cell-name");
      const time = cell.querySelector(".PrayerDayCard__cell-time");
      const a = name && boxOf(name);
      const b = time && boxOf(time);
      if (a == null || b == null) return;
      add(
        `cell-${i}`,
        cell,
        {
          left: Math.min(a.left, b.left),
          right: Math.max(a.right, b.right),
          top: a.top,
          bottom: b.bottom,
        },
        cell.dataset.next === "true"
      );
    });
  return words;
}

/**
 * The horizon and the dots' places, measured: the horizon is the middle of
 * the timeline's row, or with the timeline hidden (two rows of three, at a
 * large text size) the top of the times. The columns are the six dots on
 * show, as shares of the card's width.
 */
function measure(card: HTMLElement): {
  horizon: number;
  columns: number[];
  width: number;
  height: number;
} | null {
  const box = card.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) return null;
  const row = card.querySelector(".PrayerDayCard__timeline-row");
  const rowBox = row?.getBoundingClientRect();
  const strip = card
    .querySelector(".PrayerDayCard__strip")
    ?.getBoundingClientRect();
  let horizonY: number;
  if (rowBox != null && rowBox.height > 0)
    horizonY = rowBox.top + rowBox.height / 2;
  else if (strip != null) horizonY = strip.top;
  else return null;
  // The strip's own grid, which never moves - not the dots, which slide with
  // their row: measured mid-slide, as Fajr came in, they put the dawn on the
  // wrong side of the card (stripColumns).
  const across = strip ?? box;
  const columns = stripColumns(across.left - box.left, across.width, box.width);
  return {
    horizon: box.bottom - horizonY,
    columns,
    width: box.width,
    height: box.height,
  };
}

const reduceMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** At the preview's fast speeds, the text is judged at most this often. */
const RACING_JUDGE_MS = 500;

type Props = {
  times: SkyTimes;
  place: Place;
  now: Date;
  /**
   * The time now, in epoch ms, read every frame: the real clock, or the day
   * card preview's own. The sun and the view follow it between renders.
   */
  clock?: () => number;
  /**
   * The day card preview at a fast speed: a coarser atmosphere, drawn
   * without fades, and the text judged at most twice a second.
   */
  racing?: boolean;
  /** Changes whenever the words on the card do, so their colour is judged again. */
  contentKey: string;
  /** The rays' strength at Duhr's or Asr's adhan, from sunRays.ts. */
  rays: number;
  /** The sun size prototype (MEL-405): the disc's scale at each prayer. */
  sunSize?: SunSize;
  /** How the sun sets before Maghrib (sunSink.ts); the default when absent. */
  sunSink?: SunSink;
  /**
   * The full screen card (MEL-444): the field of view and the sea fitted to
   * a box of any shape, a tint over the sea by day, and darker glass.
   */
  fullScreen?: boolean;
  /** Behind the full screen card: nothing is drawn until it is uncovered. */
  covered?: boolean;
  /** Called once the sky has faded in: until then the card shows the Sky theme's. */
  onReady: () => void;
  /** Called once if the sky cannot be drawn here: no WebGL 2, or the shader will not build. */
  onFail: () => void;
};

type Inputs = {
  times: SkyTimes;
  place: Place;
  columns: number[];
  clock: () => number;
  sunSize?: SunSize;
  sunSink: SunSink;
  /** How high the disc may reach, in degrees: a share of the card's sky (`ceilingFor`). */
  ceiling: number;
  /** Whether the disc is squeezed under its ceiling at all: `?squeeze=off` on a link, to compare. */
  squeeze: boolean;
  /** Degrees across the card. */
  field: number;
  box: { width: number; height: number; horizon: number };
};

/**
 * Sea's sky (MEL-376, once Sky V2): the atmosphere and the sea in a WebGL canvas behind
 * the card's words, with the stars, the lens flare and the sun's rays over it.
 *
 * realSky.ts decides everything; this measures the card, hands the renderer
 * the moment, and judges the text colour from the pixels drawn.
 *
 * - The atmosphere is drawn again when skyClock moves on, about once a
 *   minute, and fades in over the last one. Every frame the sun and the
 *   view follow the clock exactly, so nothing steps.
 * - One frame loop draws the water - every frame the screen draws, slowing
 *   if that makes the page's frames late, never with reduce motion - and any
 *   fade still under way. It runs only while the card is on screen and the
 *   page visible.
 * - The text colour is judged on a small copy of a frame, read back without
 *   stalling the GPU, so the minute's judging costs no frame.
 * - The renderer and three.js are in the main bundle, so the sky is made
 *   as soon as the card mounts. Until its words have been judged the card
 *   holds its place on the plain sky gradient with its words hidden
 *   (onReady), so nothing is seen in the wrong colour.
 *
 * The once-a-second render hands it a new `now`, which changes nothing the
 * frame loop holds.
 */
const RealSky: React.FC<Props> = ({
  times,
  place,
  now,
  clock = Date.now,
  racing = false,
  contentKey,
  rays,
  sunSize,
  sunSink,
  fullScreen = false,
  covered = false,
  onReady,
  onFail,
}) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLSpanElement>(null);
  const renderer = useRef<RealSkyRenderer | null>(null);
  const inputs = useRef<Inputs | null>(null);
  const hidden = useRef(covered);
  hidden.current = covered;
  const tint = useRef<HTMLSpanElement>(null);
  const kick = useRef<() => void>(() => {});
  const waterFrames = useRef(0);
  const waterTime = useRef(0);
  const waterRate = useRef({ at: 0, frames: 0 });
  const waterCap = useRef(Infinity);
  const judged = useRef({
    key: "",
    at: -Infinity,
    run: 0,
    tone: { sky: null, strip: null } as Record<Group, Tone | null>,
    halos: new Map<string, string>(),
  });
  const [layoutVersion, relayout] = useReducer((n: number) => n + 1, 0);
  const [ready, setReady] = useState(false);
  const announced = useRef(false);

  useEffect(() => {
    const el = canvas.current;
    if (el == null) return;
    let made: RealSkyRenderer | null = null;
    try {
      made = RealSkyRenderer.create(el);
    } catch {
      made = null;
    }
    if (made == null) {
      onFail();
    } else {
      renderer.current = made;
      setReady(true);
    }
    const card = el.closest<HTMLElement>(".PrayerDayCard");
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => relayout());
    if (card != null) observer?.observe(card);
    // When the strip's row has slid, its words are somewhere new: measure and
    // judge them again where they have come to rest.
    const settled = (event: Event) => {
      if (
        (event.target as Element | null)?.classList?.contains(
          "PrayerDayCard__row"
        )
      )
        relayout();
    };
    card?.addEventListener("transitionend", settled);
    return () => {
      card?.removeEventListener("transitionend", settled);
      observer?.disconnect();
      made?.dispose();
      renderer.current = null;
      // The halos are inline styles on the card's own words, which outlive
      // this sky: left on, a theme chosen after Sea kept them.
      if (card != null) clearHalos(card);
    };
    // Made once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The frame loop: the water, every frame the screen draws unless that
  // makes the page's frames late (nextWaterPace), never with reduce motion;
  // and any fade under way, motion or not. Each frame the sun and the view
  // are worked out from the clock, so they move smoothly between the
  // once-a-second renders. Only while the card is on screen and the page is
  // visible.
  useEffect(() => {
    const el = canvas.current;
    if (!ready || el == null) return;
    const still = reduceMotion();
    let visible = true;
    let frame = 0;
    let last = 0;
    let previous = 0;
    // Drawn by the CPU, the water goes no faster than fifteen frames a
    // second rather than the screen's rate, and slows from there as anywhere
    // else.
    let pace = renderer.current?.software ? { ...WATER_START, fps: 15, top: 15 } : WATER_START;
    const flowing = () => !still;
    const tick = (t: number) => {
      frame = 0;
      const r = renderer.current;
      if (!visible || hidden.current || document.hidden || r == null) return;
      if (flowing() && previous !== 0) pace = nextWaterPace(pace, t - previous);
      waterCap.current = pace.fps;
      previous = t;
      const water = flowing();
      if (!water || last === 0 || t - last >= 1000 / pace.fps - 2) {
        if (water) {
          waterTime.current += Math.min(
            0.1,
            Math.max(0, (t - (last || t)) / 1000)
          );
          waterFrames.current++;
        }
        last = t;
        const at = inputs.current;
        if (at != null) {
          const v = viewAt(at);
          r.setView(v);
          el.dataset.disc = v.discEl.toFixed(3);
        }
        r.draw(waterTime.current, SKY_LOOK.give);
      }
      if (water || r.settling()) frame = requestAnimationFrame(tick);
    };
    const start = () => {
      if (frame !== 0 || !visible || hidden.current || document.hidden) return;
      last = 0;
      previous = 0;
      frame = requestAnimationFrame(tick);
    };
    kick.current = start;
    const io =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver((entries) => {
            visible = entries.some((e) => e.isIntersecting);
            if (visible) start();
          });
    io?.observe(el);
    document.addEventListener("visibilitychange", start);
    start();
    return () => {
      io?.disconnect();
      document.removeEventListener("visibilitychange", start);
      if (frame !== 0) cancelAnimationFrame(frame);
      kick.current = () => {};
    };
  }, [ready]);

  const lit = skyClock(now.getTime(), times);

  // Every render, which is once a second (ten times a second in a racing
  // preview): the atmosphere's moment, the layers over the sky, and the text
  // judged again when the sky's minute, the layout or the words change.
  useLayoutEffect(() => {
    const r = renderer.current;
    const el = canvas.current;
    const card = el?.closest<HTMLElement>(".PrayerDayCard");
    if (covered || r == null || el == null || card == null) return;
    const box = measure(card);
    if (box == null) return;
    const field = fullScreen
      ? fullScreenField(box.width, box.height - box.horizon)
      : SKY_LOOK.fieldOfView;
    const perPx = field / box.width;
    const params = new URLSearchParams(window.location.search);
    inputs.current = {
      times,
      place,
      columns: box.columns,
      clock,
      sunSize,
      sunSink: sanitizeSunSink(sunSink),
      box,
      field,
      squeeze: params.get("squeeze") !== "off",
      ceiling: ceilingFor(
        (box.height - box.horizon) * perPx,
        ceilingShareFromParams(params) ?? undefined
      ),
    };
    r.setQuality(racing ? 0.25 : 0.5, racing ? 0 : 2000);
    const moment = skyMoment(lit, times, place, box.columns, field);
    // The sun's glow moved as far as the disc was squeezed, at the sky's own
    // minute, so it stays about the disc - and stays put between the
    // minute's redraws. Only the glow: lit from the lower sun, the whole sky
    // turned to sunset.
    const squeeze = viewAt({ ...inputs.current, clock: () => lit }).squeeze;
    r.setScene({
      sun: moment.sun,
      glowEl: squeeze === 0 ? undefined : moment.sun.el + squeeze,
      bearing: moment.bearing,
      exposure: moment.exposure,
      fajrAge: moment.fajrAge,
      dusk: moment.dusk,
      horizon: box.horizon,
      field,
      seaPerPx: fullScreen ? fullScreenSea(perPx, box.horizon) : undefined,
    });
    const navy = fullScreen
      ? seaTint(moment.sun.el, box.width > box.height)
      : 0;
    if (tint.current != null) {
      tint.current.style.height = `${box.horizon.toFixed(1)}px`;
      tint.current.style.background = seaTintBackground(navy);
    }
    const view = viewAt(inputs.current);
    r.setView(view);

    // The times too: the last day's stand while the next day's load
    // (useSkyTimes), and a judging on them is done again once they arrive.
    // And the disc's size, a tenth at a time: a larger sun can need other words.
    const key = `${lit}|${times.fajr}|${layoutVersion}|${contentKey}|${box.width}x${box.height}|${box.horizon}|${racing}|${view.sunR.toFixed(1)}`;
    const due =
      !racing || performance.now() - judged.current.at >= RACING_JUDGE_MS;
    if (key !== judged.current.key && due) {
      judged.current.key = key;
      judged.current.at = performance.now();
      void judge(r, card, box, navy);
    }
    // The frame loop draws what changed, and stops again when nothing moves.
    r.draw(waterTime.current, SKY_LOOK.give);
    kick.current();


    // The layers over the sky: the stars, cut off at the horizon, and the
    // lens flare and rays centred on the disc as drawn.
    const style = layer.current?.style;
    if (style != null) {
      const at = onCard(view.discEl, view.az, view.bearing, box, field);
      style.setProperty("--sun-left", `${at.x.toFixed(1)}px`);
      style.setProperty("--sun-top", `${at.y.toFixed(1)}px`);
      style.setProperty("--sky-sun-on", discShowing(view.discEl, view.sunR).toFixed(3));
      style.setProperty("--sun-size", (view.sunR / SKY_LOOK.sunRadius).toFixed(3));
      style.setProperty("--real-sky-stars", moment.stars.toFixed(3));
      style.setProperty("--real-sky-horizon", `${box.horizon.toFixed(1)}px`);
    }
    card.dataset.realSkyHorizon = box.horizon.toFixed(1);
    card.dataset.realSkyBearing = view.bearing.toFixed(2);
    // How many frames the water has had, for the e2e specs: none with
    // reduce motion. Written once a second, not every frame.
    el.dataset.waterFrames = String(waterFrames.current);
    // And the rate since the last write, for the day card preview's readout.
    const at = performance.now();
    const since = waterRate.current;
    if (at - since.at >= 500) {
      el.dataset.waterFps = String(Math.round(((waterFrames.current - since.frames) * 1000) / (at - since.at)));
      waterRate.current = { at, frames: waterFrames.current };
      el.dataset.waterCap = String(waterCap.current);
      el.dataset.gpu = r.gpu;
    }
    // Words redrawn by React since they were judged get their halos back.
    for (const word of wordsOn(card)) {
      word.el.style.textShadow = judged.current.halos.get(word.role) ?? "none";
    }
  });

  /**
   * The text colours, from the pixels. Two groups, each one colour: the
   * words on the sky, and the strip on the sea. Each group's tone, dark or
   * light, is chosen on the sky as it is, then tinted from what is behind it
   * as far as the contrast allows (tintFor). Then the sky gives way behind
   * the words - behind each word on the sky, and in one smooth band behind
   * the whole strip - and anything on the sky still short gets a halo, judged
   * on the sky as it will be once the give-way has settled. The strip gets no
   * halos. Read back asynchronously: a newer judging, begun meanwhile, wins.
   */
  async function judge(
    r: RealSkyRenderer,
    card: HTMLElement,
    box: { width: number; height: number; horizon: number },
    /** The tint over the sea, which is painted over the canvas, not in it. */
    navy: number
  ) {
    const run = ++judged.current.run;
    const words = wordsOn(card);
    const raw = await r.judgeFrame(waterTime.current, 0);
    if (raw == null || run !== judged.current.run) return;
    tintSea(raw, box.horizon, navy);
    const under = (pixels: typeof raw, word: Word, tone: Tone | null) => {
      const pane = (t: Tone) => (word.onPane ? PANE[tone ?? t] : 0);
      // Under pale text the full screen card's glass darkens the sea.
      const dimmed = (t: Tone) =>
        fullScreen && (tone ?? t) === "white" ? GLASS_BRIGHTNESS : 1;
      const forBlack = luminancesUnder(pixels, word.box, pane("black"), dimmed("black"));
      const forWhite = word.onPane
        ? luminancesUnder(pixels, word.box, pane("white"), dimmed("white"))
        : forBlack;
      return { forBlack, forWhite };
    };
    // Where the sky will give way: behind each word on the sky, and in one
    // band behind the whole strip. Each colour is weighed against the sky as
    // it will be once it has (givenWay), each word at the strength the
    // blurred mask actually has under it (maskUnder).
    const stripWords = words.filter((w) => groupOf(w) === "strip");
    const patches = [
      ...words.filter((w) => groupOf(w) === "sky").map((w) => w.box),
      ...(stripWords.length === 0
        ? []
        : [
            {
              left: 0,
              right: box.width,
              top: Math.min(...stripWords.map((w) => w.box.top)),
              bottom: Math.max(...stripWords.map((w) => w.box.bottom)),
            },
          ]),
    ];
    const reach = giveWayMask(box, patches.map((b) => ({ box: b, tone: "white" as Tone })));
    // The most each word could have: the mask's strength under it, where
    // its patch is full.
    const reaches = new Map(words.map((w) => [w, SKY_LOOK.give * maskUnder(reach, w.box)]));
    // A word's contrast as if its target were TARGET_CONTRAST, so the
    // countdown, which needs only Lc 45, is weighed fairly with the rest.
    const lift = (c: Record<Tone, number>, w: Word) => {
      const by = TARGET_CONTRAST - targetFor(w.role);
      return { black: c.black + by, white: c.white + by };
    };
    const tones = {} as Record<Group, Tone>;
    const colours = {} as Record<Group, string>;
    const unders = new Map<Word, { forBlack: number[]; forWhite: number[] }>();
    const paned = new Map<Group, { forBlack: number[]; forWhite: number[] }[]>();
    for (const group of GROUPS) {
      const mine = words.filter((w) => groupOf(w) === group);
      const scored: JudgedWord[] = mine.map((word) => {
        const u = under(raw, word, null);
        unders.set(word, u);
        return {
          // Counted against its own target: large text needs less.
          contrast: lift(contrastOn(u.forBlack, u.forWhite, reaches.get(word)), word),
          weight: Math.sqrt(
            Math.max(1, (word.box.right - word.box.left) * (word.box.bottom - word.box.top))
          ),
        };
      });
      const tone = chooseTone(scored, judged.current.tone[group]);
      judged.current.tone[group] = tone;
      tones[group] = tone;
      paned.set(group, mine.map((w) => (w.onPane ? under(raw, w, tone) : unders.get(w)!)));
      // The pane's mix depends on the strip's tone, now chosen.
      const judgedOn = mine.map((w) => (w.onPane ? under(raw, w, tone) : unders.get(w)!));
      colours[group] = tintFor(
        tone,
        averageUnder(raw, mine.filter((w) => !w.onPane).map((w) => w.box)),
        // Chosen leaving room: at part of the give-way, so the rest is there
        // for the words in the sun's glare.
        (y) =>
          Math.min(
            ...mine.map((w, i) =>
              contrastFor(tone, y, judgedOn[i].forBlack, judgedOn[i].forWhite, TINT_GIVE * reaches.get(w)!) +
              TARGET_CONTRAST -
              targetFor(w.role)
            )
          )
      );
    }
    card.dataset.realSkyTone = tones.sky;
    card.dataset.realSkyStripTone = tones.strip;
    card.style.setProperty("--real-sky-text", colours.sky);
    card.style.setProperty("--real-sky-strip-text", colours.strip);
    card.style.setProperty("--real-sky-pane", `rgba(255, 255, 255, ${PANE[tones.strip]})`);
    card.style.setProperty(
      "--real-sky-pane-edge",
      tones.strip === "white" ? "rgba(255, 255, 255, 0.32)" : "rgba(255, 255, 255, 0.65)"
    );
    if (!announced.current) {
      // The card shows its words once they have their colours.
      announced.current = true;
      onReady();
    }
    // Each word takes only the give-way it needs; the strip's band takes
    // what its neediest word does.
    const need = (w: Word) => {
      const group = groupOf(w);
      const u = paned.get(group)![words.filter((x) => groupOf(x) === group).indexOf(w)];
      const y = apcaLuminance(colours[group]);
      return giveNeeded((g) => contrastFor(tones[group], y, u.forBlack, u.forWhite, g * reaches.get(w)!), targetFor(w.role));
    };
    const skyWords = words.filter((w) => groupOf(w) === "sky");
    r.setMask(
      giveWayMask(box, [
        ...skyWords.map((w) => ({ box: w.box, tone: tones.sky, strength: need(w) })),
        ...(stripWords.length === 0
          ? []
          : [{ box: patches[patches.length - 1], tone: tones.strip, strength: Math.max(...stripWords.map(need)) }]),
      ])
    );
    kick.current();

    const shown = await r.judgeFrame(waterTime.current, SKY_LOOK.give, true);
    if (shown == null || run !== judged.current.run) return;
    tintSea(shown, box.horizon, navy);
    const halos = new Map<string, string>();
    let lowest = Infinity;
    let weakest = "";
    const each: string[] = [];
    words.forEach((word) => {
      const group = groupOf(word);
      const tone = tones[group];
      const u = under(shown, word, tone);
      const got = contrastFor(tone, apcaLuminance(colours[group]), u.forBlack, u.forWhite);
      each.push(`${word.role}:${got.toFixed(0)}`);
      if (got < lowest) {
        lowest = got;
        weakest = word.role;
      }
      halos.set(word.role, group === "sky" ? haloShadow(tone, haloFor(got, targetFor(word.role))) : "none");
    });
    judged.current.halos = halos;
    for (const word of wordsOn(card)) {
      word.el.style.textShadow = halos.get(word.role) ?? "none";
    }
    card.dataset.realSkyContrast = Number.isFinite(lowest) ? lowest.toFixed(2) : "";
    // Which word that is, and what every word gets, for the specs and the
    // day card preview.
    card.dataset.realSkyWeakest = weakest;
    card.dataset.realSkyWords = each.join(" ");
    card.style.setProperty("--real-sky-dim", String(dimFor(lowest)));
  }

  return (
    <span
      className={`RealSky${ready ? " RealSky--ready" : ""}`}
      aria-hidden="true"
      data-testid="real-sky"
    >
      <canvas
        ref={canvas}
        className="RealSky__canvas"
        data-testid="real-sky-canvas"
      />
      {fullScreen && <span ref={tint} className="RealSky__sea-tint" />}
      {ready && (
        <span ref={layer} className="RealSky__over">
          <span className="RealSky__stars">
            <StarField />
          </span>
          <LensFlare />
          {rays > 0 && (
            <span className="RealSky__rays" data-testid="sun-rays">
              {RAY_LAYERS.map((ray) => (
                <span
                  key={ray.name}
                  className={`PrayerDayCard__ray PrayerDayCard__ray--${ray.name}`}
                  style={{
                    background: ray.background,
                    // Half the Sky theme's strength: over this brighter, hazier
                    // sky the rays read too strong.
                    opacity: Math.min(1, rays * ray.opacity * 0.5).toFixed(3),
                  }}
                />
              ))}
            </span>
          )}
        </span>
      )}
    </span>
  );
};

/** Where the disc is and the card faces, at the clock's time to the millisecond. */
function viewAt({ times, place, columns, clock, sunSize, sunSink, ceiling, squeeze, field }: Inputs) {
  const t = clock();
  const sun = shownSun(t, times, place);
  // The sun size prototype (MEL-405), eased between the day's prayers.
  const sunR = sunRadiusFor(sunScaleAt(t, times, sunSize));
  const bearing = viewBearing(t, times, place, columns, field);
  // Lifted at Shuruq as shownSun's own disc is, and placed for its size:
  // breaking the horizon at Shuruq, gone under it at Maghrib.
  // Kept above the sea until the sink before Maghrib (sunSink.ts).
  const discEl = discElFor(t, times, sun.el, sunR, sunSink);
  // Its arc squeezed under its ceiling, so it stays on the card; the sky's
  // glow is moved by as much (`squeeze`).
  const shown = underCeiling(discEl, sunR, squeeze ? ceiling : null);
  return {
    discEl: shown,
    az: sun.az,
    bearing,
    sunR,
    squeeze: shown - discEl,
  };
}

export default RealSky;
