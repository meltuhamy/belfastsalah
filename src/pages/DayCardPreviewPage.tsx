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
import supportsHanafiAsr, {
  AsrMethod,
  PrayerDayTimes,
  PrayerLocation,
  PrayerTime,
  createPrayerTimes,
  prayerToString,
} from "../lib/PrayerTimes";
import { locationNames, timetableZoneFor } from "../lib/PrayerTimeData";
import { SettingsOverride, useSettings } from "../lib/useSettings";
import { getDefaultSettings } from "../lib/settings";
import { THEMES, Theme, themeLabels } from "../lib/theme";
import { usePublishThemePreview } from "../lib/themePreview";
import { getZonedDateParts, zonedTime } from "../lib/timeZone";
import {
  PreviewClock,
  SPEEDS,
  clockNow,
  frameMs,
  jumpedTo,
  prayerJumps,
  withSpeed,
} from "../lib/previewClock";
import {
  SUN_SCALE_MAX,
  SUN_SCALE_MIN,
  SUN_SIZE_PRAYERS,
  SUN_SIZE_PRESETS,
  SunSize,
  presetById,
  presetFor,
  sanitizeSunSize,
} from "../lib/sunSize";
import {
  SUN_SINK_EASES,
  SUN_SINK_SECONDS,
  SunSink,
  sanitizeSunSink,
  sinkFromParams,
} from "../lib/sunSink";
import "./DayCardPreviewPage.css";

const LOCATIONS = [PrayerLocation.London, PrayerLocation.Belfast, PrayerLocation.Istanbul];

/** Remembered between visits, for convenience only. */
function remembered<T extends string>(key: string, allowed: ReadonlyArray<T>, fallback: T): T {
  const fromUrl = new URLSearchParams(window.location.search).get(key);
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(`dayCardPreview.${key}`);
  } catch {
    // no storage: the default
  }
  const value = fromUrl ?? stored;
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function remember(key: string, value: string) {
  try {
    localStorage.setItem(`dayCardPreview.${key}`, value);
  } catch {
    // no storage: forgotten next time
  }
}

/** The moment to start at: `?at=` (ISO, or a wall-clock time in the place's zone), else now. */
function startingAt(zone: string): number {
  const at = new URLSearchParams(window.location.search).get("at");
  if (at == null) return Date.now();
  const wall = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(at);
  if (wall != null) {
    const [, y, mo, d, h, mi, s] = wall.map(Number);
    return zonedTime(y, mo, d, h * 60 + mi, zone).getTime() + (s || 0) * 1000;
  }
  const parsed = Date.parse(at);
  return Number.isNaN(parsed) ? Date.now() : parsed;
}

type Times = { key: string; today: PrayerDayTimes; prev: PrayerTime; next: PrayerTime };

/**
 * The day, last prayer and next one at the preview's moment, from the
 * timetable code the app uses, fetched again whenever the moment leaves the
 * stretch between them or the place changes. Its own, so the app's times are
 * left alone.
 */
function usePreviewTimes(location: PrayerLocation, asr: AsrMethod, now: number): Times | null {
  const [times, setTimes] = useState<Times | null>(null);
  const zone = timetableZoneFor(location);
  const { year, month, day } = getZonedDateParts(new Date(now), zone);
  const place = `${location}|${asr}`;
  const stale =
    times == null ||
    !times.key.startsWith(place) ||
    now >= times.next.time.getTime() ||
    now < times.prev.time.getTime();
  const want = `${place}|${year}-${month}-${day}|${stale ? Math.floor(now / 1000) : "ok"}`;
  const latest = useRef(now);
  latest.current = now;

  useEffect(() => {
    let cancelled = false;
    const at = new Date(latest.current);
    const prayerTimes = createPrayerTimes(location, asr);
    Promise.all([prayerTimes.getDay(at), prayerTimes.getPrev(at), prayerTimes.getNext(at)]).then(
      ([today, prev, next]) => {
        if (!cancelled) setTimes({ key: `${place}|${year}-${month}-${day}`, today, prev, next });
      }
    );
    return () => {
      cancelled = true;
    };
    // `want` names what is needed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want]);

  return times != null && times.key.startsWith(place) ? times : null;
}

const pad = (n: number) => String(n).padStart(2, "0");

const SUN_PRAYER_LABELS: Record<(typeof SUN_SIZE_PRAYERS)[number], string> = {
  shuruq: "Shuruq",
  duhr: "Duhr",
  asr: "Asr",
  maghrib: "Maghrib",
};

/**
 * The sun size prototype's controls (MEL-405): a preset, or a size for each
 * of the four prayers the sun is up for. Unlike the rest of this screen it is
 * saved - Home and the widgets draw it too - each time a preset is chosen or
 * a slider let go. While a slider is held the card follows `draft` alone.
 */
const SunSizeControls: React.FC<{
  size: SunSize;
  onDraft: (size: SunSize) => void;
  onSave: (size: SunSize) => void;
}> = ({ size, onDraft, onSave }) => {
  const preset = presetFor(size);
  return (
    <>
      <fieldset className="DayCardPreview__chips" data-testid="sun-size">
        <legend>Sun size</legend>
        {SUN_SIZE_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={preset?.id === p.id}
            data-testid={`sun-size-${p.id}`}
            onClick={() => onSave(p.size)}
          >
            {p.label}
          </button>
        ))}
        {preset == null && (
          <button type="button" aria-pressed={true} disabled data-testid="sun-size-custom">
            Custom
          </button>
        )}
      </fieldset>
      <div className="DayCardPreview__sun-sizes">
        {SUN_SIZE_PRAYERS.map((prayer) => (
          <label key={prayer} className="DayCardPreview__sun-size">
            <span>
              {SUN_PRAYER_LABELS[prayer]}
              <small data-testid={`sun-size-${prayer}-value`}>×{size[prayer].toFixed(1)}</small>
            </span>
            <input
              type="range"
              min={SUN_SCALE_MIN}
              max={SUN_SCALE_MAX}
              step={0.1}
              value={size[prayer]}
              data-testid={`sun-size-${prayer}`}
              onChange={(e) => onDraft({ ...size, [prayer]: Number(e.target.value) })}
              onPointerUp={() => onSave(size)}
              onKeyUp={() => onSave(size)}
              onBlur={() => onSave(size)}
            />
          </label>
        ))}
      </div>
    </>
  );
};

/**
 * How many frames a second the card's water is being drawn, read off its
 * canvas at each render (the page re-renders at least once a second).
 */
function waterFps(theme: Theme): string {
  if (theme !== "skyV2") return "only in Sea";
  const canvas = document.querySelector<HTMLElement>(
    "[data-testid=day-card-preview-card] [data-testid=real-sky-canvas]"
  );
  const fps = canvas?.dataset.waterFps;
  if (fps == null) return "not drawn";
  const cap = canvas?.dataset.waterCap;
  const capped = cap == null || cap === "Infinity" ? "no cap" : `capped at ${cap}`;
  return `${fps === "0" ? "still" : `${fps} frames a second`} · ${capped} · ${canvas?.dataset.gpu ?? "?"}`;
}

/**
 * Debug mode's day card preview: the home screen's day card for any place,
 * theme and moment, on a clock of its own that can be dragged, played fast or
 * jumped to each prayer. Nothing here is saved: the card reads the chosen
 * place and theme through SettingsOverride, the app paints the theme through
 * themePreview, and reminders and widgets carry on from the real settings and
 * the real clock.
 *
 * Opened from settings in debug mode, or by a link such as
 * /settings/debug/day-card?location=istanbul&theme=skyV2&at=2026-11-27T17:44
 */
/**
 * How Sea's sun sets (MEL-405, sunSink.ts): how long it takes to sink under
 * the sea before Maghrib, and how it moves. Saved, as the sun size is.
 */
const SunSinkControls: React.FC<{ sink: SunSink; onSave: (sink: SunSink) => void }> = ({
  sink,
  onSave,
}) => (
  <>
    <fieldset className="DayCardPreview__chips" data-testid="sun-sink">
      <legend>Sunset on Sea: sinks over the last</legend>
      {SUN_SINK_SECONDS.map((s) => (
        <button
          key={s.seconds}
          type="button"
          aria-pressed={sink.seconds === s.seconds}
          data-testid={`sun-sink-${s.seconds}`}
          onClick={() => onSave({ ...sink, seconds: s.seconds })}
        >
          {s.label}
        </button>
      ))}
    </fieldset>
    <fieldset className="DayCardPreview__chips" data-testid="sun-sink-ease">
      <legend>…moving</legend>
      {SUN_SINK_EASES.map((e) => (
        <button
          key={e.id}
          type="button"
          aria-pressed={sink.ease === e.id}
          disabled={sink.seconds === 0}
          data-testid={`sun-sink-ease-${e.id}`}
          onClick={() => onSave({ ...sink, ease: e.id })}
        >
          {e.label}
        </button>
      ))}
    </fieldset>
  </>
);

const DayCardPreviewPage: React.FC = () => {
  const [settings, saveSettings] = useSettings();
  // The sun size being tried: a link's `?sun=` preset shows on this card
  // alone until something is chosen here; else the saved one.
  const [sunDraft, setSunDraft] = useState<SunSize | null>(
    () => presetById(new URLSearchParams(window.location.search).get("sun"))?.size ?? null
  );
  // Memoised so the card's settings stand still between renders.
  const storedSize = settings?.sunSize;
  const sunSize = useMemo(() => sunDraft ?? sanitizeSunSize(storedSize), [sunDraft, storedSize]);
  // The same for how the sun sets: a link's `?sink=60&ease=plunge` first.
  const [sinkDraft, setSinkDraft] = useState<SunSink | null>(() =>
    sinkFromParams(new URLSearchParams(window.location.search))
  );
  const storedSink = settings?.sunSink;
  const sunSink = useMemo(() => sinkDraft ?? sanitizeSunSink(storedSink), [sinkDraft, storedSink]);
  const saveSunSink = (sink: SunSink) => {
    setSinkDraft(sink);
    if (settings != null) void saveSettings({ ...settings, sunSink: sink }, { quiet: true });
  };
  const saveSunSize = (size: SunSize) => {
    setSunDraft(size);
    if (settings == null) return;
    const same = SUN_SIZE_PRAYERS.every((p) => settings.sunSize?.[p] === size[p]);
    if (!same) void saveSettings({ ...settings, sunSize: size }, { quiet: true });
  };
  const [location, setLocation] = useState<PrayerLocation>(() =>
    remembered("location", LOCATIONS, PrayerLocation.Istanbul)
  );
  const [theme, setTheme] = useState<Theme>(() => remembered("theme", THEMES, "skyV2"));
  const zone = timetableZoneFor(location);
  const [clock, setClock] = useState<PreviewClock>(() => ({
    at: startingAt(timetableZoneFor(location)),
    from: performance.now(),
    speed: Number(new URLSearchParams(window.location.search).get("speed") ?? 1) || 0,
  }));
  const [, redraw] = useReducer((n: number) => n + 1, 0);

  // The app's own tick redraws once a second; faster speeds need more.
  useEffect(() => {
    const ms = frameMs(clock.speed);
    if (ms == null || ms >= 1000) return;
    const timer = window.setInterval(redraw, ms);
    return () => window.clearInterval(timer);
  }, [clock.speed]);

  // The card's sky reads the clock every frame, between renders.
  const clockRef = useRef(clock);
  clockRef.current = clock;
  const readClock = useMemo(() => () => clockNow(clockRef.current, performance.now()), []);
  const nowMs = clockNow(clock, performance.now());
  const now = new Date(Math.floor(nowMs));
  const asr = supportsHanafiAsr(location)
    ? settings?.asrMethod ?? AsrMethod.Shafi
    : AsrMethod.Shafi;
  const times = usePreviewTimes(location, asr, nowMs);

  const override = useMemo(
    () => ({
      ...(settings ?? getDefaultSettings()),
      location,
      theme,
      asrMethod: asr,
      sunSize,
      sunSink,
    }),
    [settings, location, theme, asr, sunSize, sunSink]
  );

  usePublishThemePreview({
    theme,
    nextPrayer: times?.next.prayer ?? null,
    today: times?.today ?? null,
    timeZone: zone,
    now,
  });

  const jumpTo = (at: number) => setClock((c) => jumpedTo(c, at, performance.now()));
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const { year, month, day } = getZonedDateParts(now, zone);
  const minuteOfDay = Number(part("hour")) * 60 + Number(part("minute"));

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton defaultHref="/settings" />
          </IonButtons>
          <PageTitle>Day card preview</PageTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <CenteredMaxWidthContainer>
          <div data-testid="day-card-preview-card">
            <SettingsOverride.Provider value={override}>
              <PrayerDayCard
                key={location}
                today={times?.today ?? null}
                prev={times?.prev ?? null}
                next={times?.next ?? null}
                now={now}
                clock={readClock}
                // From a minute a second, the sky is drawn coarser and without
                // fades: a new one is due at every redraw.
                racing={clock.speed >= 60}
              />
            </SettingsOverride.Provider>
          </div>

          <div className="DayCardPreview" data-testid="day-card-preview">
            <p className="DayCardPreview__water" data-testid="preview-water">
              Water: {waterFps(theme)}
            </p>

            <div className="DayCardPreview__clock">
              <span className="DayCardPreview__time" data-testid="preview-time">
                {part("hour")}:{part("minute")}:{part("second")}
              </span>
              <span className="DayCardPreview__date">
                {part("weekday")} {part("day")} {part("month")} {part("year")} ·{" "}
                {locationNames[location]}
              </span>
            </div>

            <label className="DayCardPreview__label" htmlFor="preview-minute">
              Time of day
            </label>
            <input
              id="preview-minute"
              type="range"
              min={0}
              max={1439}
              value={minuteOfDay}
              onChange={(e) =>
                jumpTo(zonedTime(year, month, day, Number(e.target.value), zone).getTime())
              }
            />
            <div className="DayCardPreview__row">
              <input
                type="date"
                aria-label="Date"
                value={`${year}-${pad(month)}-${pad(day)}`}
                onChange={(e) => {
                  const [y, m, d] = e.target.value.split("-").map(Number);
                  if (y && m && d) jumpTo(zonedTime(y, m, d, minuteOfDay, zone).getTime());
                }}
              />
              <button type="button" onClick={() => jumpTo(Date.now())}>
                Now
              </button>
            </div>

            <fieldset className="DayCardPreview__chips">
              <legend>Speed</legend>
              {SPEEDS.map((s) => (
                <button
                  key={s.speed}
                  type="button"
                  aria-pressed={clock.speed === s.speed}
                  onClick={() => setClock((c) => withSpeed(c, s.speed, performance.now()))}
                >
                  {s.label}
                </button>
              ))}
            </fieldset>

            <div className="DayCardPreview__jumps" role="group" aria-label="Jump to a prayer">
              {times != null &&
                prayerJumps(times.today).map((row) => (
                  <div key={row.prayer} className="DayCardPreview__jump">
                    <span className="DayCardPreview__prayer">
                      {prayerToString(row.prayer)}
                      <small>
                        {new Intl.DateTimeFormat("en-GB", {
                          timeZone: zone,
                          hour: "2-digit",
                          minute: "2-digit",
                          hourCycle: "h23",
                        }).format(row.at)}
                      </small>
                    </span>
                    {row.jumps.map((j) => (
                      <button
                        key={j.label}
                        type="button"
                        data-testid={`jump-${prayerToString(row.prayer)}-${j.label}`}
                        onClick={() => jumpTo(j.at)}
                      >
                        {j.label}
                      </button>
                    ))}
                  </div>
                ))}
            </div>

            <fieldset className="DayCardPreview__chips">
              <legend>Place</legend>
              {LOCATIONS.map((l) => (
                <button
                  key={l}
                  type="button"
                  aria-pressed={location === l}
                  onClick={() => {
                    setLocation(l);
                    remember("location", l);
                  }}
                >
                  {locationNames[l]}
                </button>
              ))}
            </fieldset>

            <fieldset className="DayCardPreview__chips">
              <legend>Theme</legend>
              {THEMES.map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={theme === t}
                  onClick={() => {
                    setTheme(t);
                    remember("theme", t);
                  }}
                >
                  {themeLabels[t]}
                </button>
              ))}
            </fieldset>

            <SunSizeControls size={sunSize} onDraft={setSunDraft} onSave={saveSunSize} />
            <SunSinkControls sink={sunSink} onSave={saveSunSink} />

            <p className="DayCardPreview__note">
              Only this screen sees this clock, place and theme. Your settings,
              reminders and widgets carry on as they are. The sun size is the
              exception: it is saved, and Home and the widgets draw it too, as
              is the sunset (on the card only: a widget cannot animate).
            </p>
          </div>
        </CenteredMaxWidthContainer>
      </IonContent>
    </IonPage>
  );
};

export default DayCardPreviewPage;
