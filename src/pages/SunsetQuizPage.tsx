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
import { getDefaultSettings } from "../lib/settings";
import { usePublishThemePreview } from "../lib/themePreview";
import { zonedTime } from "../lib/timeZone";
import { PreviewClock, clockNow, frameMs, jumpedTo, withSpeed } from "../lib/previewClock";
import { usePreviewTimes } from "../lib/usePreviewTimes";
import { sameSunSize } from "../lib/sunSize";
import { SUN_SINK_EASES, SunSinkEase, sanitizeSunSink } from "../lib/sunSink";
import {
  CLIP_LEAD_MS,
  CLIP_TAIL_MS,
  QUIZ_SIZES,
  QuizOption,
  QuizState,
  answer,
  back,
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

type Setup = { sizes: string[]; eases: SunSinkEase[]; location: PrayerLocation; speed: number };

const DEFAULT_SETUP: Setup = {
  sizes: [...QUIZ_SIZES],
  eases: SUN_SINK_EASES.map((e) => e.id),
  location: PrayerLocation.London,
  speed: 5,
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

/** One option, playing on the card. */
const QuizPlayer: React.FC<{
  option: QuizOption;
  location: PrayerLocation;
  maghrib: number;
  speed: number;
  onSpeed: (speed: number) => void;
}> = ({ option, location, maghrib, speed, onSpeed }) => {
  const [settings] = useSettings();
  const start = maghrib - CLIP_LEAD_MS;
  const end = maghrib + CLIP_TAIL_MS;
  const [clock, setClock] = useState<PreviewClock>(() => ({ at: start, from: performance.now(), speed }));
  const [, redraw] = useReducer((n: number) => n + 1, 0);

  // A new option, or a new place, starts its clip from the beginning.
  useEffect(() => {
    setClock({ at: start, from: performance.now(), speed });
    // Only on a new clip: a change of speed carries on from where it is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [option.id, start]);

  useEffect(() => {
    setClock((c) => withSpeed(c, speed, performance.now()));
  }, [speed]);

  useEffect(() => {
    const ms = frameMs(clock.speed);
    if (ms == null || ms >= 1000) return;
    const timer = window.setInterval(redraw, ms);
    return () => window.clearInterval(timer);
  }, [clock.speed]);

  // The clip holds on its last moment once it has played.
  const clockRef = useRef(clock);
  clockRef.current = clock;
  const endRef = useRef(end);
  endRef.current = end;
  const readClock = useMemo(
    () => () => Math.min(endRef.current, clockNow(clockRef.current, performance.now())),
    []
  );
  const nowMs = Math.min(end, clockNow(clock, performance.now()));
  const now = new Date(Math.floor(nowMs));
  const times = usePreviewTimes(location, AsrMethod.Shafi, nowMs);
  const zone = timetableZoneFor(location);

  const override = useMemo(
    () => ({
      ...(settings ?? getDefaultSettings()),
      location,
      theme: "skyV2" as const,
      asrMethod: AsrMethod.Shafi,
      sunSize: option.size.size,
      sunSink: option.sink,
    }),
    [settings, location, option]
  );

  usePublishThemePreview({
    theme: "skyV2",
    nextPrayer: times?.next.prayer ?? null,
    today: times?.today ?? null,
    timeZone: zone,
    now,
  });

  const jumpTo = (at: number) => setClock((c) => jumpedTo(c, at, performance.now()));

  return (
    <>
      <div data-testid="sunset-quiz-card">
        <SettingsOverride.Provider value={override}>
          <PrayerDayCard
            key={`${location}-${option.id}`}
            today={times?.today ?? null}
            prev={times?.prev ?? null}
            next={times?.next ?? null}
            now={now}
            clock={readClock}
          />
        </SettingsOverride.Provider>
      </div>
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
  const current = quiz.phase === "playing" ? quizOption(quiz.queue[quiz.index]) : null;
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
        <CenteredMaxWidthContainer>
          {quiz.phase === "setup" && (
            <div className="DayCardPreview SunsetQuiz" data-testid="sunset-quiz-setup">
              <p>
                Each way the sun could set on Sea plays on the day card, one at a time, over the
                five minutes before Maghrib, on a Ramadan evening. They come in a shuffled order
                without their names. Answer yes to keep one on your shortlist, then quiz the
                shortlist again until one is left.
              </p>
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
              <button
                type="button"
                className="SunsetQuiz__primary"
                disabled={options.length === 0}
                data-testid="sunset-quiz-start"
                onClick={() => setQuiz(startQuiz(options, 1, Date.now()))}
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
                  option={current}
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
                  onClick={() => setQuiz(startQuiz(shortlist(quiz), quiz.round + 1, Date.now()))}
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
