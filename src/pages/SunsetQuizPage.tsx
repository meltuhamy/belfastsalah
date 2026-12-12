import React, { useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  IonBackButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonPage,
  IonToolbar,
} from "@ionic/react";
import PageTitle from "../components/PageTitle";
import PrayerDayCard from "../components/PrayerDayCard";
import CenteredMaxWidthContainer from "../components/CenteredMaxWidthContainer";
import { AsrMethod, Prayer, PrayerLocation, createPrayerTimes } from "../lib/PrayerTimes";
import { locationNames, timetableZoneFor } from "../lib/PrayerTimeData";
import { SettingsOverride, useSettings } from "../lib/useSettings";
import { AppSettings, getDefaultSettings } from "../lib/settings";
import { usePublishThemePreview } from "../lib/themePreview";
import { zonedTime } from "../lib/timeZone";
import { PreviewClock, clockNow, frameMs, jumpedTo, withSpeed } from "../lib/previewClock";
import { PreviewTimes, usePreviewTimes } from "../lib/usePreviewTimes";
import { sameSunSize } from "../lib/sunSize";
import { SUN_SINK_EASES, SunSinkEase, sanitizeSunSink } from "../lib/sunSink";
import {
  CLIP_LEAD_MS,
  CLIP_TAIL_MS,
  MAX_SIDE_BY_SIDE,
  QUIZ_SIZES,
  QuizOption,
  QuizState,
  answer,
  back,
  mark,
  nextScreen,
  onScreen,
  perScreen,
  startSideBySide,
  quizOption,
  quizOptions,
  quizSizeLabel,
  sanitizeQuiz,
  shortlist,
  startQuiz,
  tally,
} from "../lib/sunsetQuiz";
import "./DayCardPreviewPage.css";
import "./SunsetQuizPage.css";

/*
  The sunset quiz (MEL-405): each way Sea's sun could set, played on the real
  day card one at a time, in a shuffled order and unnamed, answered yes or
  no. The quiz is kept in localStorage, so a reload carries on where it was.
*/

const LOCATIONS = [PrayerLocation.London, PrayerLocation.Belfast, PrayerLocation.Istanbul];
/** A Ramadan evening: 25 February 2027 is 18 Ramadan 1448. */
const RAMADAN_DAY = { year: 2027, month: 2, day: 25 };
const QUIZ_SPEEDS = [1, 2, 5, 10];

type Setup = {
  sizes: string[];
  eases: SunSinkEase[];
  location: PrayerLocation;
  speed: number;
  sideBySide: boolean;
};

const DEFAULT_SETUP: Setup = {
  sizes: [...QUIZ_SIZES],
  eases: SUN_SINK_EASES.map((e) => e.id),
  location: PrayerLocation.London,
  speed: 5,
  sideBySide: true,
};

function load<T>(key: string, fallback: T, make: (raw: unknown) => T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : make(JSON.parse(raw));
  } catch {
    return fallback;
  }
}

function store(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // no storage: forgotten on reload
  }
}

function sanitizeSetup(raw: unknown): Setup {
  const s = (raw ?? {}) as Partial<Setup>;
  const sizes = Array.isArray(s.sizes) ? QUIZ_SIZES.filter((id) => s.sizes?.includes(id)) : [];
  const eases = Array.isArray(s.eases)
    ? SUN_SINK_EASES.map((e) => e.id).filter((id) => s.eases?.includes(id))
    : [];
  return {
    sizes: sizes.length > 0 ? sizes : DEFAULT_SETUP.sizes,
    eases: eases.length > 0 ? eases : DEFAULT_SETUP.eases,
    location: LOCATIONS.includes(s.location as PrayerLocation)
      ? (s.location as PrayerLocation)
      : DEFAULT_SETUP.location,
    speed: QUIZ_SPEEDS.includes(s.speed as number) ? (s.speed as number) : DEFAULT_SETUP.speed,
    sideBySide: typeof s.sideBySide === "boolean" ? s.sideBySide : DEFAULT_SETUP.sideBySide,
  };
}

/** Maghrib on the quiz's evening, in epoch ms. */
function useMaghrib(location: PrayerLocation): number | null {
  const [maghrib, setMaghrib] = useState<{ location: PrayerLocation; at: number } | null>(null);
  useEffect(() => {
    let cancelled = false;
    const zone = timetableZoneFor(location);
    const noon = zonedTime(RAMADAN_DAY.year, RAMADAN_DAY.month, RAMADAN_DAY.day, 12 * 60, zone);
    void createPrayerTimes(location, AsrMethod.Shafi)
      .getDay(noon)
      .then((day) => {
        const m = day.find((p) => p.prayer === Prayer.Maghrib);
        if (!cancelled && m != null) setMaghrib({ location, at: m.time.getTime() });
      });
    return () => {
      cancelled = true;
    };
  }, [location]);
  return maghrib?.location === location ? maghrib.at : null;
}

/** The clip's start as the day card preview's `?at=`, the place's wall clock. */
function wallClock(at: number, zone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const p = (type: string) => parts.find((x) => x.type === type)?.value ?? "";
  return `${p("year")}-${p("month")}-${p("day")}T${p("hour")}:${p("minute")}:${p("second")}`;
}

function previewLink(option: QuizOption, location: PrayerLocation, maghrib: number, speed: number) {
  const at = wallClock(maghrib - CLIP_LEAD_MS, timetableZoneFor(location));
  return (
    `/settings/debug/day-card?location=${location}&theme=skyV2&at=${at}&speed=${speed}` +
    `&sun=${option.size.id}&sink=${option.sink.seconds}&ease=${option.ease}`
  );
}

/** "−4:12" before Maghrib, "+0:07" after. */
function toMaghrib(now: number, maghrib: number): string {
  const s = Math.round((now - maghrib) / 1000);
  const a = Math.abs(s);
  return `${s < 0 ? "−" : "+"}${Math.floor(a / 60)}:${String(a % 60).padStart(2, "0")}`;
}

const Chips = <T extends string | number>({
  legend,
  items,
  chosen,
  onToggle,
  testid,
}: {
  legend: string;
  items: ReadonlyArray<{ id: T; label: string }>;
  chosen: (id: T) => boolean;
  onToggle: (id: T) => void;
  testid: string;
}) => (
  <fieldset className="DayCardPreview__chips" data-testid={testid}>
    <legend>{legend}</legend>
    {items.map((item) => (
      <button
        key={item.id}
        type="button"
        aria-pressed={chosen(item.id)}
        data-testid={`${testid}-${item.id}`}
        onClick={() => onToggle(item.id)}
      >
        {item.label}
      </button>
    ))}
  </fieldset>
);

const toggled = <T,>(list: ReadonlyArray<T>, id: T): T[] =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

/**
 * The clip's clock, shared by every card on screen: from ten seconds before
 * the sink to twenty after Maghrib, holding on its last moment once played.
 * A new clip (`clip`) starts from the beginning.
 */
function useClipClock(maghrib: number, speed: number, clip: string) {
  const start = maghrib - CLIP_LEAD_MS;
  const end = maghrib + CLIP_TAIL_MS;
  const [clock, setClock] = useState<PreviewClock>(() => ({ at: start, from: performance.now(), speed }));
  const [, redraw] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    setClock({ at: start, from: performance.now(), speed });
    // Only on a new clip: a change of speed carries on from where it is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clip, start]);

  useEffect(() => {
    setClock((c) => withSpeed(c, speed, performance.now()));
  }, [speed]);

  useEffect(() => {
    const ms = frameMs(clock.speed);
    if (ms == null || ms >= 1000) return;
    const timer = window.setInterval(redraw, ms);
    return () => window.clearInterval(timer);
  }, [clock.speed]);

  const clockRef = useRef(clock);
  clockRef.current = clock;
  const endRef = useRef(end);
  endRef.current = end;
  const readClock = useMemo(
    () => () => Math.min(endRef.current, clockNow(clockRef.current, performance.now())),
    []
  );
  const nowMs = Math.min(end, clockNow(clock, performance.now()));
  return {
    start,
    nowMs,
    readClock,
    jumpTo: (at: number) => setClock((c) => jumpedTo(c, at, performance.now())),
  };
}

/** The clips being played, one or side by side, on one clock. */
const QuizPlayer: React.FC<{
  options: QuizOption[];
  location: PrayerLocation;
  maghrib: number;
  speed: number;
  onSpeed: (speed: number) => void;
  /** Side by side: a tap on a card keeps it, or drops it again. */
  marks?: { kept: (id: string) => boolean | undefined; onMark: (id: string, yes: boolean) => void };
}> = ({ options, location, maghrib, speed, onSpeed, marks }) => {
  const [settings] = useSettings();
  const clip = options.map((o) => o.id).join(",");
  const { start, nowMs, readClock, jumpTo } = useClipClock(maghrib, speed, clip);
  const now = new Date(Math.floor(nowMs));
  const times = usePreviewTimes(location, AsrMethod.Shafi, nowMs);
  const zone = timetableZoneFor(location);
  const base = settings ?? getDefaultSettings();

  usePublishThemePreview({
    theme: "skyV2",
    nextPrayer: times?.next.prayer ?? null,
    today: times?.today ?? null,
    timeZone: zone,
    now,
  });

  const card = (option: QuizOption) => (
    <QuizCard
      key={`${location}-${option.id}`}
      option={option}
      base={base}
      location={location}
      times={times}
      now={now}
      clock={readClock}
    />
  );

  return (
    <>
      {marks == null ? (
        <div data-testid="sunset-quiz-card">{options.map(card)}</div>
      ) : (
        <div className="SunsetQuiz__grid" data-testid="sunset-quiz-grid">
          {options.map((o, i) => {
            const kept = marks.kept(o.id);
            return (
              <button
                type="button"
                key={o.id}
                className={`SunsetQuiz__cell${kept ? " SunsetQuiz__cell--kept" : ""}`}
                aria-pressed={kept === true}
                aria-label={`Sunset ${String.fromCharCode(65 + i)}${kept ? ", kept" : ""}`}
                data-testid={`sunset-quiz-cell-${i}`}
                data-option={o.id}
                onClick={() => marks.onMark(o.id, !kept)}
              >
                <div className="SunsetQuiz__cell-card">{card(o)}</div>
                <span className="SunsetQuiz__letter">{String.fromCharCode(65 + i)}</span>
              </button>
            );
          })}
        </div>
      )}
      <div className="SunsetQuiz__clip">
        <span className="SunsetQuiz__to-maghrib" data-testid="sunset-quiz-clock">
          {toMaghrib(nowMs, maghrib)}
        </span>
        <span className="DayCardPreview__date">to Maghrib</span>
        <div className="SunsetQuiz__clip-buttons">
          <button type="button" onClick={() => jumpTo(start)} data-testid="sunset-quiz-replay">
            Replay
          </button>
          <button type="button" onClick={() => jumpTo(maghrib - 70_000)} data-testid="sunset-quiz-last-minute">
            Last minute
          </button>
        </div>
      </div>
      <Chips
        legend="Speed"
        testid="sunset-quiz-speed"
        items={QUIZ_SPEEDS.map((s) => ({ id: s, label: s === 1 ? "Real time" : `${s}×` }))}
        chosen={(s) => s === speed}
        onToggle={onSpeed}
      />
    </>
  );
};

/** One option's day card, on the clip's clock. */
const QuizCard: React.FC<{
  option: QuizOption;
  base: AppSettings;
  location: PrayerLocation;
  times: PreviewTimes | null;
  now: Date;
  clock: () => number;
}> = ({ option, base, location, times, now, clock }) => {
  const override = useMemo(
    () => ({
      ...base,
      location,
      theme: "skyV2" as const,
      asrMethod: AsrMethod.Shafi,
      sunSize: option.size.size,
      sunSink: option.sink,
    }),
    [base, location, option]
  );
  return (
    <SettingsOverride.Provider value={override}>
      <PrayerDayCard
        today={times?.today ?? null}
        prev={times?.prev ?? null}
        next={times?.next ?? null}
        now={now}
        clock={clock}
      />
    </SettingsOverride.Provider>
  );
};

const SunsetQuizPage: React.FC = () => {
  const [settings, saveSettings] = useSettings();
  const [setup, setSetupState] = useState<Setup>(() => load("sunsetQuiz.setup", DEFAULT_SETUP, sanitizeSetup));
  const [quiz, setQuizState] = useState<QuizState>(() =>
    load<QuizState>("sunsetQuiz.state", { phase: "setup" }, sanitizeQuiz)
  );
  const setSetup = (next: Setup) => {
    setSetupState(next);
    store("sunsetQuiz.setup", next);
  };
  const setQuiz = (next: QuizState) => {
    setQuizState(next);
    store("sunsetQuiz.state", next);
  };
  const maghrib = useMaghrib(setup.location);

  const inUse = (o: QuizOption) =>
    settings != null &&
    sameSunSize(settings.sunSize, o.size.size) &&
    sanitizeSunSink(settings.sunSink).seconds === o.sink.seconds &&
    sanitizeSunSink(settings.sunSink).ease === o.ease;
  const use = (o: QuizOption) => {
    if (settings != null) void saveSettings({ ...settings, sunSize: o.size.size, sunSink: o.sink }, { quiet: true });
  };

  const options = quizOptions(setup.sizes, setup.eases);
  const sideBySide = quiz.phase === "playing" && quiz.per != null;
  const current = quiz.phase === "playing" && !sideBySide ? quizOption(quiz.queue[quiz.index]) : null;
  const screen = sideBySide
    ? onScreen(quiz)
        .map(quizOption)
        .filter((o): o is QuizOption => o != null)
    : [];
  const begin = (ids: ReadonlyArray<string>, round: number) =>
    setQuiz((setup.sideBySide ? startSideBySide : startQuiz)(ids, round, Date.now()));
  const picked = shortlist(quiz).map(quizOption).filter((o): o is QuizOption => o != null);
  const counts = tally(quiz);

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton defaultHref="/settings" />
          </IonButtons>
          <PageTitle>Sunset quiz</PageTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        {quiz.phase === "playing" && sideBySide && (
          <div data-testid="sunset-quiz-playing" className="SunsetQuiz__wide">
            <p className="SunsetQuiz__progress" data-testid="sunset-quiz-progress">
              {quiz.round > 1 ? `Round ${quiz.round} · ` : ""}
              {screen.length === quiz.queue.length
                ? `All ${quiz.queue.length} sunsets`
                : `Sunsets ${quiz.index + 1}–${quiz.index + screen.length} of ${quiz.queue.length}`}
              {" · "}tap a card to keep it
            </p>
            <p className="SunsetQuiz__progress SunsetQuiz__desktop-only">
              Side by side is made for a desktop: each card is a phone&apos;s width, as on Home.
            </p>
            {maghrib != null && (
              <QuizPlayer
                options={screen}
                location={setup.location}
                maghrib={maghrib}
                speed={setup.speed}
                onSpeed={(speed) => setSetup({ ...setup, speed })}
                marks={{
                  kept: (id) => quiz.answers[id],
                  onMark: (id, yes) => setQuiz(mark(quiz, id, yes)),
                }}
              />
            )}
            <div className="DayCardPreview SunsetQuiz">
              <button
                type="button"
                className="SunsetQuiz__primary"
                data-testid="sunset-quiz-next"
                onClick={() => setQuiz(nextScreen(quiz))}
              >
                {quiz.index + screen.length >= quiz.queue.length ? "See the shortlist" : "Next screen"} (
                {screen.filter((o) => quiz.answers[o.id] === true).length} kept)
              </button>
              <button type="button" disabled={quiz.index === 0} onClick={() => setQuiz(back(quiz))}>
                Back a screen
              </button>
              <details className="DayCardPreview__note">
                <summary>Which is which?</summary>
                <ul className="SunsetQuiz__key" data-testid="sunset-quiz-key">
                  {screen.map((o, i) => (
                    <li key={o.id}>
                      {String.fromCharCode(65 + i)}: {o.label}
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          </div>
        )}
        <CenteredMaxWidthContainer>
          {quiz.phase === "setup" && (
            <div className="DayCardPreview SunsetQuiz" data-testid="sunset-quiz-setup">
              <p>
                Each way the sun could set on Sea plays on the day card over the five minutes
                before Maghrib, on a Ramadan evening: side by side on one clock, or one at a time.
                They come in a shuffled order without their names. Answer yes to keep one on your
                shortlist, then quiz the shortlist again until one is left.
              </p>
              <Chips
                legend="Show them"
                testid="sunset-quiz-mode"
                items={[
                  { id: "grid", label: "Side by side" },
                  { id: "one", label: "One at a time" },
                ]}
                chosen={(id) => (id === "grid") === setup.sideBySide}
                onToggle={(id) => setSetup({ ...setup, sideBySide: id === "grid" })}
              />
              <Chips
                legend="Sun sizes"
                testid="sunset-quiz-size"
                items={QUIZ_SIZES.map((id) => ({ id, label: quizSizeLabel(id) }))}
                chosen={(id) => setup.sizes.includes(id)}
                onToggle={(id) => setSetup({ ...setup, sizes: toggled(setup.sizes, id) })}
              />
              <Chips
                legend="Ways of sinking"
                testid="sunset-quiz-ease"
                items={SUN_SINK_EASES}
                chosen={(id) => setup.eases.includes(id)}
                onToggle={(id) => setSetup({ ...setup, eases: toggled(setup.eases, id) })}
              />
              <Chips
                legend="Place"
                testid="sunset-quiz-place"
                items={LOCATIONS.map((l) => ({ id: l, label: locationNames[l] }))}
                chosen={(l) => l === setup.location}
                onToggle={(l) => setSetup({ ...setup, location: l })}
              />
              {setup.sideBySide && options.length > MAX_SIDE_BY_SIDE && (
                <p className="DayCardPreview__note">
                  Side by side is made for a desktop, each card a phone&apos;s width. At most{" "}
                {MAX_SIDE_BY_SIDE} play at once, each sky being drawn on its own, so these
                  come in {Math.ceil(options.length / perScreen(options.length))} screens of{" "}
                  {perScreen(options.length)} or fewer.
                </p>
              )}
              <button
                type="button"
                className="SunsetQuiz__primary"
                disabled={options.length === 0}
                data-testid="sunset-quiz-start"
                onClick={() => begin(options, 1)}
              >
                Start: {options.length} sunsets
              </button>
            </div>
          )}

          {quiz.phase === "playing" && current != null && (
            <div data-testid="sunset-quiz-playing">
              <p className="SunsetQuiz__progress" data-testid="sunset-quiz-progress">
                {quiz.round > 1 ? `Round ${quiz.round} · ` : ""}Sunset {quiz.index + 1} of{" "}
                {quiz.queue.length}
              </p>
              {maghrib != null && (
                <QuizPlayer
                  options={[current]}
                  location={setup.location}
                  maghrib={maghrib}
                  speed={setup.speed}
                  onSpeed={(speed) => setSetup({ ...setup, speed })}
                />
              )}
              <div className="DayCardPreview SunsetQuiz">
                <p className="SunsetQuiz__question">Would you keep this one?</p>
                <div className="SunsetQuiz__answers">
                  <button
                    type="button"
                    className="SunsetQuiz__no"
                    data-testid="sunset-quiz-no"
                    onClick={() => setQuiz(answer(quiz, false))}
                  >
                    No
                  </button>
                  <button
                    type="button"
                    className="SunsetQuiz__yes"
                    data-testid="sunset-quiz-yes"
                    onClick={() => setQuiz(answer(quiz, true))}
                  >
                    Yes
                  </button>
                </div>
                <div className="DayCardPreview__row">
                  <button type="button" disabled={quiz.index === 0} onClick={() => setQuiz(back(quiz))}>
                    Back
                  </button>
                  <button
                    type="button"
                    data-testid="sunset-quiz-finish"
                    onClick={() =>
                      setQuiz({ ...quiz, phase: "results", queue: quiz.queue.slice(0, quiz.index) })
                    }
                    disabled={quiz.index === 0}
                  >
                    Finish here
                  </button>
                </div>
                <details className="DayCardPreview__note">
                  <summary>What is this one?</summary>
                  <span data-testid="sunset-quiz-label">{current.label}</span>
                </details>
              </div>
            </div>
          )}

          {quiz.phase === "results" && (
            <div className="DayCardPreview SunsetQuiz" data-testid="sunset-quiz-results">
              <h2 className="SunsetQuiz__heading">
                {picked.length === 0
                  ? "Nothing on your shortlist"
                  : picked.length === 1
                    ? "Your pick"
                    : `Your shortlist: ${picked.length} of ${quiz.queue.length}`}
              </h2>
              <ol className="SunsetQuiz__list" data-testid="sunset-quiz-shortlist">
                {picked.map((o) => (
                  <li key={o.id} data-testid={`sunset-quiz-pick-${o.id}`}>
                    <span>{o.label}</span>
                    <div className="DayCardPreview__row">
                      <button
                        type="button"
                        aria-pressed={inUse(o)}
                        data-testid={`sunset-quiz-use-${o.id}`}
                        onClick={() => use(o)}
                      >
                        {inUse(o) ? "In use" : "Use this"}
                      </button>
                      {maghrib != null && (
                        <a className="SunsetQuiz__link" href={previewLink(o, setup.location, maghrib, setup.speed)}>
                          Watch in the preview
                        </a>
                      )}
                    </div>
                  </li>
                ))}
              </ol>

              {counts.sizes.length > 1 || counts.eases.length > 1 ? (
                <div className="SunsetQuiz__tally" data-testid="sunset-quiz-tally">
                  <p>Yeses this round</p>
                  <ul>
                    {counts.sizes.map((r) => (
                      <li key={r.id}>
                        {quizSizeLabel(r.id)}: {r.yes} of {r.of}
                      </li>
                    ))}
                  </ul>
                  <ul>
                    {counts.eases.map((r) => (
                      <li key={r.id}>
                        {SUN_SINK_EASES.find((e) => e.id === r.id)?.label}: {r.yes} of {r.of}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {picked.length > 1 && (
                <button
                  type="button"
                  className="SunsetQuiz__primary"
                  data-testid="sunset-quiz-again"
                  onClick={() => begin(shortlist(quiz), quiz.round + 1)}
                >
                  Quiz these {picked.length} again
                </button>
              )}
              <button type="button" data-testid="sunset-quiz-restart" onClick={() => setQuiz({ phase: "setup" })}>
                Start over
              </button>
              <p className="DayCardPreview__note">
                Use this saves the sun's size and how it sets, as the day card preview does: Home
                draws it, and the widgets draw its size.
              </p>
            </div>
          )}
        </CenteredMaxWidthContainer>
      </IonContent>
    </IonPage>
  );
};

export default SunsetQuizPage;
