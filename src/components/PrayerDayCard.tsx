import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { IonCard, IonCardContent, IonIcon, IonSkeletonText } from "@ionic/react";
import { navigate } from "ionicons/icons";
import {
  Prayer,
  PrayerDayTimes,
  PrayerTime,
  prayerToString,
} from "../lib/PrayerTimes";
import { timeDurationString } from "../lib/dateUtils";
import {
  formatDateInZone,
  formatDayAndMonthInZone,
  getZonedDateParts,
} from "../lib/timeZone";
import { formatClockTime } from "../lib/timeFormat";
import { useDisplayTimeZone } from "../lib/useDisplayTimeZone";
import { useSettings } from "../lib/useSettings";
import { overridesFor } from "../lib/announcements";
import {
  hijriCalendarFor,
  hijriDate,
  hijriDateLabel,
  hijriDay,
  HIJRI_MONTH_NAMES,
} from "../lib/hijri";
import { useUses24Hour } from "../lib/useTimeFormat";
import { showsForeignZone } from "../lib/displayZone";
import { timetableZoneFor } from "../lib/PrayerTimeData";
import { homeName, homeOf } from "../lib/places";
import { usePrayerStrip } from "../lib/usePrayerStrip";
import {
  stripCells,
  stripIndexOf,
  stripPhase,
  stripProgress,
  timelineLines,
} from "../lib/prayerStrip";
import StarField from "./StarField";
import AdhanIcon from "./AdhanIcon";
import { ADHAN_WINDOW_MS, prayerNow, upcomingPrayer } from "../lib/adhanMoment";
import LensFlare from "./LensFlare";
import {
  CloseButton,
  ExpandButton,
  FullScreenCard,
  RotateButton,
} from "./FullScreenCard";
import RealSky from "./RealSky";
import { skyPlaceFor } from "../lib/realSky";
import { cardReady } from "../lib/firstPaint";
import { fullScreenFromLink, fullScreenLinkUsed } from "../lib/fullScreenCard";
import { useSkyTimes } from "../lib/useSkyTimes";
import { RAY_LAYERS, rayStrength } from "../lib/sunRays";
import { useMeasured } from "../lib/useMeasured";
import "./PrayerDayCard.css";

/**
 * "1h 5m", for a line of the card. Trimmed, and the line it goes in is built
 * as one string: timeDurationString ends minutes with a space, and as text
 * nodes of their own beside a " ago", Chrome collapsed that space into the
 * one after it and kept it collapsed when the duration became "30s" - the
 * card read "Shuruq was 30sago".
 */
const duration = (seconds: number) =>
  timeDurationString(seconds, "short").trim();

/**
 * Whether the strip's six times still fit side by side. At a large system text
 * size they do not - they ran into each other, and Isha went off the card
 * (MEL-105) - and the strip becomes two rows of three. Measured from the
 * names' and times' own widths, which do not depend on the layout, so the
 * answer cannot flip the layout back and forth.
 */
function stripFitsOneRow(strip: HTMLElement): boolean {
  const columns = 6;
  // The grid's 2px gaps, and each cell's 1px border and 1px padding a side.
  const column = (strip.clientWidth - 2 * (columns - 1)) / columns - 4;
  let widest = 0;
  strip
    .querySelectorAll(".PrayerDayCard__cell-name, .PrayerDayCard__cell-time")
    .forEach((text) => {
      widest = Math.max(widest, text.getBoundingClientRect().width);
    });
  // No room to spare is needed: the next prayer's bolder time is among the
  // texts measured, and when the highlight moves its new size is measured
  // again. On a 375pt phone at the default size "Maghrib" leaves about 1px,
  // and a margin here put that phone in two rows without any need.
  return widest <= column + 0.5;
}

/**
 * Every weekday and month the date can show, for the fit probe, from the
 * formatter that writes it: en-GB's September is "Sept", not "Sep".
 */
const dateParts = (date: Date) =>
  formatDateInZone(date, "UTC").split(" ") as [string, string, string];
const PROBE_WEEKDAYS = Array.from(
  { length: 7 },
  (_, i) => dateParts(new Date(Date.UTC(2026, 0, 5 + i, 12)))[0]
);
const PROBE_MONTHS = Array.from(
  { length: 12 },
  (_, m) => dateParts(new Date(Date.UTC(2026, m, 1, 12)))[2]
);
// The Hijri date's own months, as the designs spell them (MEL-391).
const PROBE_HIJRI_MONTHS = HIJRI_MONTH_NAMES;

const widestOf = (elements: Iterable<Element>) => {
  let widest = 0;
  for (const el of elements) {
    widest = Math.max(widest, el.getBoundingClientRect().width);
  }
  return widest;
};

/**
 * Whether the place and date fit beside the countdown in the card's top row,
 * read off the hidden probe: the widest countdown, and the place and date as
 * wide as they ever get - the widest weekday and the widest month, measured
 * in the font on screen (MEL-359). So the answer depends on the phone and
 * the text size, never on the day: it used to be asked of today's date, and
 * on a 360px phone the card changed layout from a Friday to a Thursday.
 */
function metaFitsBeside(top: HTMLElement): boolean {
  const row = top.querySelector<HTMLElement>(".PrayerDayCard__fit-row");
  if (row == null || row.children.length < 2) return true;
  const [countdown, meta] = Array.from(row.children);
  // Every line it holds - the city, each calendar's date, and the zone
  // caption - at the width it can be. The widest words are for measuring.
  let metaWidth = 0;
  for (const child of Array.from(meta.children)) {
    if (child.matches(".PrayerDayCard__fit-words")) continue;
    metaWidth = Math.max(metaWidth, lineWidth(meta as HTMLElement, child));
  }
  const style = getComputedStyle(top);
  const room =
    top.clientWidth -
    parseFloat(style.paddingLeft) -
    parseFloat(style.paddingRight);
  // The whole gap: with only half of it, a borderline fit squeezed the
  // countdown onto two lines, "11h" over "19m" (MEL-359).
  const gap = parseFloat(style.columnGap) || 0;
  return (
    countdown.getBoundingClientRect().width + gap + metaWidth <= room + 0.5
  );
}

/**
 * A line of the probe as wide as it ever gets: its sample weekday and month
 * swapped for the widest of each, in the calendar the line is written in. Only
 * the main date is written with a weekday, so only it has one to swap. The
 * city and the zone caption have neither and are as wide as they are.
 */
function lineWidth(meta: HTMLElement, line: Element): number {
  let width = line.getBoundingClientRect().width;
  const weekday = line.querySelector(".PrayerDayCard__fit-weekday");
  const month = line.querySelector(".PrayerDayCard__fit-month");
  if (month == null) {
    return width;
  }
  const months = month.closest(".PrayerDayCard__fit-hijri")
    ? ".PrayerDayCard__fit-hijri-months"
    : ".PrayerDayCard__fit-months";
  width +=
    widestOf(meta.querySelectorAll(`${months} > span`)) -
    month.getBoundingClientRect().width;
  if (weekday != null) {
    width +=
      widestOf(meta.querySelectorAll(".PrayerDayCard__fit-weekdays > span")) -
      weekday.getBoundingClientRect().width;
  }
  return width;
}

/** How long the outgoing headline takes to leave, in ms; PrayerDayCard.css. */
const HEADLINE_LEAVE_MS = 450;

/**
 * The headline's slot. When what it says changes - "Fajr in 1s" to "It's
 * time for Fajr", or Fajr's five minutes ending - the old one stays a moment,
 * drifting up and out, while the new one rises in beneath it in the same
 * place, so the change reads as one movement rather than a swap. `id` names
 * the headline; anything else, the countdown ticking, is not a change.
 */
const HeadlineSlot: React.FC<{ id: string; children: React.ReactNode }> = ({
  id,
  children,
}) => {
  const shown = useRef({ id, node: children });
  const [leaving, setLeaving] = useState<{
    id: string;
    node: React.ReactNode;
  } | null>(null);

  useLayoutEffect(() => {
    if (shown.current.id !== id) {
      setLeaving(shown.current);
    }
    shown.current = { id, node: children };
  });

  useLayoutEffect(() => {
    if (leaving == null) return;
    const timer = window.setTimeout(() => setLeaving(null), HEADLINE_LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  return (
    <div className="PrayerDayCard__slot">
      {leaving != null && leaving.id !== id && (
        <div
          key={`leaving-${leaving.id}`}
          className="PrayerDayCard__leaving"
          aria-hidden="true"
          data-testid="headline-leaving"
        >
          {withoutTestIds(leaving.node)}
        </div>
      )}
      <div key={id} className="PrayerDayCard__entering">
        {children}
      </div>
    </div>
  );
};

/**
 * A copy of a headline for its way out, without its test ids: for that half
 * second there are two headlines, and only the one arriving is the card's.
 */
function withoutTestIds(node: React.ReactNode): React.ReactNode {
  return React.Children.map(node, (child) => {
    if (!React.isValidElement<{ children?: React.ReactNode }>(child)) {
      return child;
    }
    const props: Record<string, unknown> = {
      children: withoutTestIds(child.props.children),
    };
    if (typeof child.type === "string") props["data-testid"] = undefined;
    return React.cloneElement(child, props);
  });
}

type Props = {
  today: PrayerDayTimes | null;
  next: PrayerTime | null;
  prev: PrayerTime | null;
  now: Date;
  /**
   * Sea's clock, read every frame: the real one, or the day card
   * preview's own, which runs at its chosen speed between renders.
   */
  clock?: () => number;
  /** The day card preview at a fast speed (RealSky's `racing`). */
  racing?: boolean;
};

type CardProps = Props & {
  /** Laid out over the whole screen: what closes it. Else a card on a page. */
  onClose?: () => void;
  /** On a page: opens it full screen. */
  onExpand?: () => void;
  expandRef?: React.Ref<HTMLButtonElement>;
  /** On a page, behind the full screen card: its sky stops drawing. */
  covered?: boolean;
};

/** Below this share of its size the full screen countdown shrinks no further. */
const SMALLEST_COUNTDOWN = 0.4;

/**
 * How far the full screen countdown has to shrink to fit (MEL-444): 1 at its
 * designed size, less when "12h 39m" is wider than the screen, or the lines
 * about it leave it too little height on a phone held on its side. Read off
 * hidden words at full size, so the answer does not depend on the last one.
 */
function countdownFit(headline: HTMLElement): number {
  const probe = headline.querySelector<HTMLElement>(
    ".PrayerDayCard__countdown-probe"
  );
  const content = headline.closest<HTMLElement>(".PrayerDayCard__content");
  const day = content?.querySelector<HTMLElement>(".PrayerDayCard__day");
  const shown = headline.querySelector<HTMLElement>(
    ".PrayerDayCard__entering .PrayerDayCard__remaining"
  );
  if (probe == null || content == null || day == null || shown == null)
    return 1;
  const full = probe.getBoundingClientRect();
  if (full.width === 0) return 1;
  const box = headline.getBoundingClientRect();
  // The probe's own left offset is taken back by the words' margin.
  const wide = box.width / full.width;
  // Everything in the headline but the countdown keeps its height.
  const others = box.height - shown.getBoundingClientRect().height;
  const room = day.getBoundingClientRect().top - box.top - 12 - others;
  return Math.max(
    SMALLEST_COUNTDOWN,
    Math.min(1, wide, room / full.height)
  );
}

/** The countdown with its minutes at two digits, so they never resize it. */
const widestMinutes = (text: string) => text.replace(/\d+m/, "59m");

/**
 * The day on one card, laid out like the home screen widget: the countdown to
 * the next prayer and where and when across the top, the day's six times along
 * the bottom with the next one highlighted, and open sky in between - the card
 * is tall on purpose, so in the Sky theme the sun has an arc to travel and the
 * stars room to be seen.
 */
/** The longest Sea's card hides its words while its sky is made. */
const REAL_SKY_WAIT_MS = 1500;

const DayCard: React.FC<CardProps> = ({
  today,
  next,
  prev,
  now,
  clock,
  racing,
  onClose,
  onExpand,
  expandRef,
  covered,
}) => {
  const fullScreen = onClose != null;
  const timeZone = useDisplayTimeZone();
  const [settings] = useSettings();
  const uses24 = useUses24Hour(settings);
  // Sea draws the real sky (RealSky.tsx). Until its words have been judged
  // against it the card holds its place on the plain sky gradient, words
  // hidden, so they are never seen in the wrong colour; it shows them after
  // REAL_SKY_WAIT_MS whatever happens. Where it cannot be drawn - no WebGL 2 -
  // the card shows the Sky theme's painted sky instead.
  const [realSkyState, setRealSkyState] = useState<
    "loading" | "ready" | "failed"
  >("loading");
  const skyV2 = settings?.theme === "skyV2";
  const skyTimes = useSkyTimes(skyV2 ? today : null);
  const realSky = skyV2 && realSkyState !== "failed";
  const waiting = realSky && realSkyState === "loading";
  const paintedSky =
    settings?.theme === "sky" || (skyV2 && realSkyState === "failed");
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setTimeout(
      () => setRealSkyState((s) => (s === "loading" ? "ready" : s)),
      REAL_SKY_WAIT_MS
    );
    return () => window.clearTimeout(timer);
  }, [waiting]);
  // The splash screen waits for this card (firstPaint.ts).
  const cardShown = settings != null && !waiting;
  useEffect(() => {
    if (cardShown) cardReady();
  }, [cardShown]);
  // For five minutes after a prayer comes in its adhan is being called: the
  // card says "It's time for Asr" and keeps Asr highlighted (adhanMoment.ts).
  // That prayer also decides what the strip shows, so Isha's five minutes stay
  // on the day's own strip, and the night's slide waits for them to end
  // (prayerStrip.ts).
  const current = prayerNow(prev, next, now, today);
  const upcomingToday = upcomingPrayer(next, today, now);
  // With neither, the times on hand have not caught up with the clock - the
  // app has just opened, or come back after hours away - and the phase cannot
  // be told. Taken for the day, its strip was drawn and then slid over to the
  // night's as though Isha's moment had just ended.
  const phase =
    current != null || upcomingToday != null
      ? stripPhase(current, upcomingToday)
      : null;
  const strip = usePrayerStrip(
    today,
    phase,
    next?.prayer === Prayer.Fajr ? next : null
  );
  const cells = strip == null ? null : stripCells(strip);
  const offset = strip?.offset ?? 0;
  const fajrArriving = current?.prayer === Prayer.Fajr;
  // Duhr's and Asr's adhan moments: the sun gets turning rays (sunRays.ts).
  // Their strength is worked out from the clock, so opening the app partway
  // through shows them as they would be by then.
  const sunCalling = current?.prayer === Prayer.Duhr || current?.prayer === Prayer.Asr;
  const rays = sunCalling
    ? rayStrength((now.getTime() - current.time.getTime()) / 1000)
    : 0;
  // The prayer still to come, which `next` is not for a moment after its time,
  // before the app has worked out the one after - the card used to go blank.
  const upcoming = upcomingPrayer(next, cells, now);

  // The cell highlighted: the prayer being called, else the one to come.
  // Found by its instant, since overnight there are two of every prayer.
  const nextIndex =
    cells == null ? -1 : stripIndexOf(cells, current ?? upcoming ?? next);

  // The date on the card. By day, the strip's own day, read off its times
  // rather than from the clock: midday is far enough from either midnight to
  // survive being rendered in any zone. Overnight the strip spans two days, and
  // the date is the reader's own, turning over at their midnight.
  const stripDay =
    strip != null && strip.days.length === 1
      ? strip.days[0][Prayer.Duhr].time
      : now;

  // A standing reminder that these are not the numbers on the phone's own
  // clock. Only shown while that is true, so it stays meaningful rather than
  // becoming furniture everyone reads past. It can only appear when the
  // timetable's own zone is on screen, so it is named after the location
  // rather than the zone - "London time" beats "British Summer Time".
  const showsOtherZone = showsForeignZone(settings, now);

  const passed = cells?.map((p) => p.time.getTime() <= now.getTime()) ?? [];
  // A prayer whose adhan is being called: its dot pulses.
  const recent =
    cells?.map((p) => {
      const since = now.getTime() - p.time.getTime();
      return since >= 0 && since < ADHAN_WINDOW_MS;
    }) ?? [];
  // How far along the row now is, in columns, and a line for each day on it.
  const { progress, lastPassed } = stripProgress(cells ?? [], now);
  const lines = timelineLines(
    strip?.days.length ?? 0,
    progress,
    lastPassed,
    offset
  );
  const placeName = settings != null ? homeName(settings) : null;
  // Home following the phone: an arrow before the name says so (MEL-429).
  const following = settings != null && homeOf(settings) === "current";
  // `probe`: the hidden copy measured for width, without the test ids.
  const placeLine = (probe: boolean) =>
    placeName !== null && (
      <p className="PrayerDayCard__place" data-testid={probe ? undefined : "day-place"}>
        {following && (
          <IonIcon
            icon={navigate}
            className="PrayerDayCard__place-icon"
            aria-label={probe ? undefined : "Current location"}
            data-testid={probe ? undefined : "day-place-following"}
          />
        )}
        {placeName}
      </p>
    );

  // Which calendars the dates are (MEL-391): the Gregorian alone, the
  // Gregorian with the Hijri under it, or the Hijri with the Gregorian under
  // it.
  const dates = settings?.hijriDates ?? "gregorian-first";
  // The Hijri date turns at the place's Maghrib, as its own day does, so
  // after Maghrib it is the next day's. Read from the times already on hand,
  // on the timetable's calendar - `today` is its day - whatever zone the
  // times are shown in.
  const placeZone = timetableZoneFor(settings?.location ?? null);
  const hijri =
    settings == null
      ? null
      : hijriDate(
          hijriDay(
            getZonedDateParts(stripDay, placeZone),
            now,
            placeZone,
            today?.[Prayer.Maghrib]?.time ?? null,
            settings.hijriDayStart
          ),
          hijriCalendarFor(settings),
          settings.hijriAdjustment,
          overridesFor(settings)
        );
  // Years are Hijri only, and the weekday is the Gregorian day's: "Mon 28
  // Jumada II 1448" over "7 Dec".
  const hijriLabel = hijri == null ? null : hijriDateLabel(hijri);
  const gregorianDate = formatDateInZone(stripDay, timeZone);
  const hijriFirst = dates === "hijri-first" && hijriLabel != null;
  // Whether a Hijri line is on the card at all: the probe measures one only
  // then, so Gregorian only - and an engine with no Hijri - keep the room
  // they had.
  const showsHijri = hijriLabel != null && dates !== "gregorian";
  const mainDate = hijriFirst
    ? `${gregorianDate.split(" ")[0]} ${hijriLabel}`
    : gregorianDate;
  const otherDate =
    hijriLabel == null || dates === "gregorian"
      ? null
      : hijriFirst
      ? formatDayAndMonthInZone(stripDay, timeZone)
      : hijriLabel;

  // The place, the main date and the other under it, and the zone caption.
  // Beside the countdown when there is room; at a large system text size
  // there is not, and they go under the card, centred, rather than stacking
  // inside it (MEL-105).
  const metaContent = (
    <>
      {/* One line each: the city, then the main date, then the other. */}
      {placeLine(false)}
      <p data-testid="day-date">{mainDate}</p>
      {otherDate != null && <p data-testid="day-date-other">{otherDate}</p>}
      {showsOtherZone && placeName !== null && (
        <p data-testid="display-zone-caption">Showing {placeName} time</p>
      )}
    </>
  );
  const topRef = useRef<HTMLDivElement>(null);
  // Not the date: the probe is as wide as any date gets, so the layout is
  // the same every day.
  const metaOutside = useMeasured(topRef, (top) => !metaFitsBeside(top), [
    placeName,
    following,
    showsOtherZone,
    dates,
    showsHijri,
  ]);

  const stripRef = useRef<HTMLDivElement>(null);
  // Asked again whenever the cells are new elements - the row redrawn for a
  // new day, or the night's second day added - since only the ones there when
  // it was asked are watched for a change of size, such as the highlight's
  // bolder time moving onto them.
  const twoRows = useMeasured(stripRef, (el) => !stripFitsOneRow(el), [
    strip == null,
    uses24,
    strip?.days[0][Prayer.Fajr].time.getTime(),
    strip?.days.length,
    offset,
  ]);
  // The column the highlight sits in: where the highlighted cell is on show.
  const nextColumn = nextIndex - offset;
  // At large text sizes the six on show are laid out in two rows of three, and
  // the row does not slide: only those six are drawn.
  const shownFrom = twoRows ? offset : 0;
  const shown = cells?.slice(shownFrom, twoRows ? offset + 6 : undefined) ?? [];
  // The row is keyed by its first day, so when Fajr's moment ends and the two
  // days give way to the new one alone - the same six times in the same six
  // places - it is redrawn where it stands, rather than sliding from where
  // the old row's start would have been.
  const rowKey = `${strip?.days[0][Prayer.Fajr].time.getTime()}-${twoRows}`;
  const rowStyle = {
    "--offset": twoRows ? 0 : offset,
  } as React.CSSProperties;

  // What the headline counts down, or the prayer whose adhan is being called.
  const headlineText =
    current != null
      ? prayerToString(current.prayer)
      : upcoming == null || prev == null
      ? null
      : timeDurationString(
          // Rounded up, as a countdown is: "1s" until the prayer's second
          // itself. Rounded down, the last part-second read "0s", which is
          // no text at all, and the card said just "Fajr in" until the
          // moment came (MEL-351).
          Math.ceil((upcoming.time.getTime() - now.getTime()) / 1000),
          "short"
        );

  const headline = (
    <HeadlineSlot
      id={
        current != null
          ? `now-${current.prayer}`
          : upcoming == null || prev == null
          ? "loading"
          : `in-${upcoming.prayer}`
      }
    >
      {current != null ? (
        <div
          className="PrayerDayCard__headline"
          data-testid="adhan-now"
        >
          <p className="PrayerDayCard__label PrayerDayCard__label--calling">
            <AdhanIcon
              size={18}
              calling
              className="PrayerDayCard__adhan"
            />
            It's time for
          </p>
          <p
            className="PrayerDayCard__remaining"
            data-testid="countdown"
          >
            {headlineText}
          </p>
        </div>
      ) : upcoming == null || prev == null ? (
        <>
          <IonSkeletonText animated style={{ width: "30%" }} />
          <IonSkeletonText
            animated
            className="PrayerDayCard__skeleton"
            style={{ width: "60%" }}
          />
        </>
      ) : (
        <div className="PrayerDayCard__headline">
          <p className="PrayerDayCard__label">
            {prayerToString(upcoming.prayer)} in
          </p>
          <p
            className="PrayerDayCard__remaining"
            data-testid="countdown"
          >
            {headlineText}
          </p>
        </div>
      )}
    </HeadlineSlot>
  );

  const since =
    current != null
      ? upcoming != null && (
          <p className="PrayerDayCard__since">
            {`${prayerToString(upcoming.prayer)} is in ${duration(
              (upcoming.time.getTime() - now.getTime()) / 1000
            )}`}
          </p>
        )
      : upcoming != null &&
        prev != null && (
          <p className="PrayerDayCard__since">
            {`${prayerToString(prev.prayer)} was ${duration(
              (now.getTime() - prev.time.getTime()) / 1000
            )} ago`}
          </p>
        );

  const day =
    strip == null ? (
    <div className="PrayerDayCard__strip-loading">
      <IonSkeletonText animated />
    </div>
  ) : (
    <div className="PrayerDayCard__day">
      {/*
    A hairline through the day, a dot above each prayer: filled once
    its time has passed, pulsing while its adhan is called, and a
    faint line drawn as far as now. No line ahead of now. It runs out
    to the card's edges, so overnight the evening's line runs off the
    left one; at Fajr it slides away with the evening's dots.
  */}
      <div
        className="PrayerDayCard__timeline"
        aria-hidden="true"
        data-testid="timeline"
      >
        <div
          key={rowKey}
          className="PrayerDayCard__row PrayerDayCard__timeline-row"
          style={rowStyle}
        >
          {lines.map(
            (line, d) =>
              line != null && (
                <span
                  key={d}
                  className="PrayerDayCard__timeline-fill"
                  data-gone={line.gone ? "true" : "false"}
                  style={
                    {
                      "--from": line.from,
                      "--length": line.length,
                      "--solid": line.solid,
                    } as React.CSSProperties
                  }
                />
              )
          )}
          {cells?.map((_, i) => (
            <span
              key={i}
              className="PrayerDayCard__dot"
              data-shown={
                i >= offset && i < offset + 6 ? "true" : "false"
              }
              data-passed={passed[i] ? "true" : "false"}
              data-recent={recent[i] ? "true" : "false"}
              data-next={i === nextIndex ? "true" : "false"}
            />
          ))}
        </div>
      </div>
      <div
        className="PrayerDayCard__strip"
        data-testid="prayer-strip"
        ref={stripRef}
      >
        {/*
        The highlight: one pane behind the cells that glides from
        column to column, rather than each cell lighting up in turn.
        When the row slides it glides with it, at the same pace, so
        it stays on its prayer.
      */}
        {nextIndex >= 0 && (
          <span
            className="PrayerDayCard__pane"
            aria-hidden="true"
            data-testid="highlight-pane"
            style={
              {
                // Two rows of three when the text is too big for
                // one row of six.
                "--column": twoRows ? nextColumn % 3 : nextColumn,
                "--row": twoRows ? Math.floor(nextColumn / 3) : 0,
              } as React.CSSProperties
            }
          />
        )}
        <div
          key={rowKey}
          className="PrayerDayCard__row"
          style={rowStyle}
        >
          {shown.map((prayerTime, j) => {
            const i = shownFrom + j;
            // Only the six on show are the strip's cells; the rest
            // are there to slide in or out.
            const onShow = i >= offset && i < offset + 6;
            return (
              <div
                key={i}
                className="PrayerDayCard__cell"
                data-testid={onShow ? "strip-cell" : undefined}
                aria-hidden={onShow ? undefined : true}
                data-next={i === nextIndex ? "true" : "false"}
              >
                <span className="PrayerDayCard__cell-name">
                  {prayerToString(prayerTime.prayer)}
                </span>
                <span className="PrayerDayCard__cell-time">
                  {formatClockTime(prayerTime.time, timeZone, uses24)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );

  // Full screen: the countdown's size, and where the horizon is for the Sky
  // theme's sun and dawn, both measured once the words are laid out.
  const cardRef = useRef<HTMLIonCardElement>(null);
  const headlineRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!fullScreen || card == null) return;
    const fitted = () => {
      if (headlineRef.current != null) {
        card.style.setProperty(
          "--countdown-fit",
          countdownFit(headlineRef.current).toFixed(3)
        );
      }
      const line =
        card.querySelector(".PrayerDayCard__timeline-row")?.getClientRects()[0] ??
        card.querySelector(".PrayerDayCard__strip")?.getClientRects()[0];
      if (line != null) {
        const y = line.top + Math.min(line.height, 9) / 2;
        card.style.setProperty(
          "--sky-line",
          `${(y - card.getBoundingClientRect().top).toFixed(1)}px`
        );
      }
    };
    fitted();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fitted);
    observer.observe(card);
    // The words at full size, which change with the phone's text size and
    // when the font arrives, but never with the answer; the times' height;
    // and the room above them, which the safe areas change on their own:
    // Android's arrive after the screen has turned.
    for (const at of [
      ".PrayerDayCard__countdown-probe",
      ".PrayerDayCard__day",
      ".PrayerDayCard__full-head",
    ]) {
      const el = card.querySelector(at);
      if (el != null) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [
    fullScreen,
    headlineText == null ? null : widestMinutes(headlineText),
    twoRows,
    strip == null,
    settings?.theme,
    locationName,
    otherDate == null,
  ]);

  return (
    <>
      <IonCard
        ref={cardRef}
        color="primary"
        className={`PrayerDayCard${twoRows ? " PrayerDayCard--rows" : ""}${
          phase?.kind === "fajr" ? " PrayerDayCard--fajr" : ""
        }${realSky ? " PrayerDayCard--real-sky" : ""}${
          waiting ? " PrayerDayCard--real-sky-waiting" : ""
        }${fullScreen ? " PrayerDayCard--full" : ""}`}
      >
        {/*
        The Sky theme's sun, dawn, Fajr's thread, stars and daytime lens
        flare, drawn behind everything else. Only there in that theme: the
        stars and the flare listen to the phone's tilt and run a frame loop,
        which would be wasted work behind a card that hides them.
      */}
        {paintedSky && (
          <span className="PrayerDayCard__sky" aria-hidden="true">
            <span className="PrayerDayCard__stars">
              <StarField />
            </span>
            <span className="PrayerDayCard__dawn" data-testid="dawn-glow" />
            {/*
          Fajr: the white thread of dawn in a haze (fajrThread in sky.ts).
          Keyed on Fajr's adhan moment, so the line brightens once as it
          comes in, then breathes.
        */}
            <span
              className="PrayerDayCard__fajr-haze"
              data-testid="fajr-haze"
            />
            <span
              key={fajrArriving ? "arriving" : "waiting"}
              className={`PrayerDayCard__fajr-line${
                fajrArriving ? " PrayerDayCard__fajr-line--arriving" : ""
              }`}
              data-testid="fajr-line"
            />
            {/*
          The sun: a bloom with no hard edge, a wide faint wash and a
          white-hot core in the sun's colour. During Duhr's adhan the rays
          turn between the two, and the bloom grows a little with them
          (--sun-rays). The rays' turning is a CSS animation, so it runs on
          the real clock and the once-a-second render does not restart it.
          On a layer of its own, which fades the bloom out at the card's
          sides (MEL-364). Not the whole sky: a mask isolates what it
          covers, and the lens flare's screen blend would no longer reach
          the sky.
        */}
            <span className="PrayerDayCard__sun-layer">
              <span
                className="PrayerDayCard__sun"
                data-testid="sun"
                style={{ "--sun-rays": rays.toFixed(3) } as React.CSSProperties}
              >
                <span className="PrayerDayCard__sun-wash" />
                {sunCalling && (
                  <span className="PrayerDayCard__rays" data-testid="sun-rays">
                    {RAY_LAYERS.map((layer) => (
                      <span
                        key={layer.name}
                        className={`PrayerDayCard__ray PrayerDayCard__ray--${layer.name}`}
                        style={{
                          background: layer.background,
                          opacity: Math.min(1, rays * layer.opacity).toFixed(3),
                        }}
                      />
                    ))}
                  </span>
                )}
                <span className="PrayerDayCard__sun-core" />
              </span>
            </span>
            <LensFlare />
          </span>
        )}
        {/*
        Sea's drawn sky (RealSky.tsx).
      */}
        {skyV2 &&
          realSkyState !== "failed" &&
          skyTimes != null &&
          settings?.location != null && (
          <RealSky
            times={skyTimes}
            place={skyPlaceFor(settings.location)}
            now={now}
            clock={clock}
            racing={racing}
            fullScreen={fullScreen}
            covered={covered}
            rays={rays}
            sunSize={settings.sunSize}
            sunSink={settings.sunSink}
            contentKey={`${current?.prayer ?? "-"}|${upcoming?.prayer ?? "-"}|${nextIndex}|${offset}|${twoRows}|${metaOutside}|${uses24}|${strip == null}`}
            onReady={() => setRealSkyState("ready")}
            onFail={() => setRealSkyState("failed")}
          />
        )}
        {fullScreen ? (
          <IonCardContent className="PrayerDayCard__content">
            <div className="PrayerDayCard__full-head">
              <div className="PrayerDayCard__meta">{metaContent}</div>
              <CloseButton onClick={onClose} />
              <div className="PrayerDayCard__full-headline" ref={headlineRef}>
                {headline}
                {since}
                {/* The countdown at its designed size: countdownFit. */}
                <span className="PrayerDayCard__fit-probe" aria-hidden="true">
                  <span className="PrayerDayCard__remaining PrayerDayCard__countdown-probe">
                    {widestMinutes(headlineText ?? "")}
                  </span>
                </span>
              </div>
            </div>
            {day}
            <div className="PrayerDayCard__full-foot">
              <RotateButton />
            </div>
          </IonCardContent>
        ) : (
        <IonCardContent className="PrayerDayCard__content">
          {/*
          The line about the last prayer sits under the whole top row rather
          than in the countdown's column, so on a narrow phone it can run
          beneath the place and date instead of wrapping beside them.
        */}
          <div className="PrayerDayCard__head">
            <div className="PrayerDayCard__top" ref={topRef}>
              <div className="PrayerDayCard__countdown">
                {headline}
              </div>

              {!metaOutside && (
                <div className="PrayerDayCard__meta">{metaContent}</div>
              )}
              {/*
              A hidden copy of the widest the countdown gets beside the
              place and date, measured to decide whether they share this row.
              The real countdown changes width every minute; this does not,
              so the answer cannot flip as it ticks.
            */}
              <div className="PrayerDayCard__fit-probe" aria-hidden="true">
                <div className="PrayerDayCard__fit-row">
                  <p className="PrayerDayCard__remaining">23h 59m</p>
                  <div className="PrayerDayCard__meta">
                    {placeLine(true)}
                    <p className="PrayerDayCard__fit-date">
                      <span className="PrayerDayCard__fit-weekday">Wed</span>
                      {" 28 "}
                      <span className="PrayerDayCard__fit-month">Sept</span>
                    </p>
                    {/* The Hijri date, a day that can be 30 days long, in
                    a month as wide as "Dhu al-Qaʿdah". A weekday only when
                    it is the main date, as it is written above the other. */}
                    {showsHijri && (
                      <p className="PrayerDayCard__fit-hijri">
                        {hijriFirst && (
                          <span className="PrayerDayCard__fit-weekday">Wed</span>
                        )}
                        {" 30 "}
                        <span className="PrayerDayCard__fit-month">Jumada II</span>
                        {" 1448"}
                      </p>
                    )}
                    {showsOtherZone && placeName !== null && (
                      <p>Showing {placeName} time</p>
                    )}
                    <p className="PrayerDayCard__fit-words">
                      <span className="PrayerDayCard__fit-weekdays">
                        {PROBE_WEEKDAYS.map((d) => (
                          <span key={d}>{d}</span>
                        ))}
                      </span>
                      <span className="PrayerDayCard__fit-months">
                        {PROBE_MONTHS.map((m) => (
                          <span key={m}>{m}</span>
                        ))}
                      </span>
                      <span className="PrayerDayCard__fit-hijri-months">
                        {PROBE_HIJRI_MONTHS.map((m) => (
                          <span key={m}>{m}</span>
                        ))}
                      </span>
                    </p>
                  </div>
                </div>
              </div>
            </div>
            {/* Its button sits in the open sky, under the place and date. */}
            <div className="PrayerDayCard__since-row">
              {since}
              {onExpand != null && (
                <ExpandButton onClick={onExpand} buttonRef={expandRef ?? null} />
              )}
            </div>
          </div>

          {day}
        </IonCardContent>
        )}
      </IonCard>
      {metaOutside && !fullScreen && (
        <div className="PrayerDayCard__outside" data-testid="day-meta-outside">
          {metaContent}
        </div>
      )}
    </>
  );
};

/**
 * The today card on its page, and the same card over the whole screen while
 * that is open (MEL-444). The one full screen is a second card, not this one
 * moved, so the page keeps its place and its layout behind it.
 */
const PrayerDayCard: React.FC<Props> = (props) => {
  const [open, setOpen] = useState<"open" | "closing" | null>(() =>
    fullScreenFromLink(window.location.search) ? "open" : null
  );
  // The link opens it once, not again on the preview's card for another place.
  useEffect(fullScreenLinkUsed, []);
  const from = useRef<DOMRect | null>(null);
  const expand = useRef<HTMLButtonElement>(null);
  return (
    <>
      <DayCard
        {...props}
        covered={open === "open"}
        expandRef={expand}
        onExpand={() => {
          from.current =
            expand.current
              ?.closest(".PrayerDayCard")
              ?.getBoundingClientRect() ?? null;
          setOpen("open");
        }}
      />
      {open != null && (
        <FullScreenCard
          from={from.current}
          onClosing={() => setOpen("closing")}
          onGone={() => {
            setOpen(null);
            // Back to where it was opened from, for a keyboard or a reader.
            requestAnimationFrame(() =>
              expand.current?.focus({ preventScroll: true })
            );
          }}
        >
          {(close) => <DayCard {...props} onClose={close} />}
        </FullScreenCard>
      )}
    </>
  );
};

export default PrayerDayCard;
