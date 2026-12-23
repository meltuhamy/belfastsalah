import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  PrayerTime,
  PrayerLocation,
  createPrayerTimes,
  PrayerDayTimes,
  AsrMethod,
} from "../lib/PrayerTimes";
import { AppContext } from "../State";
import { formatClockTime } from "../lib/timeFormat";
import { useDisplayTimeZone } from "../lib/useDisplayTimeZone";
import type { MethodId } from "../lib/calculationMethods";
import { useUses24Hour } from "../lib/useTimeFormat";
import { IonSkeletonText } from "@ionic/react";
import { useMeasured } from "../lib/useMeasured";
import { MonthDay, MonthView } from "../lib/monthView";
import { SHORT_MONTHS } from "../lib/nextDays";
import CrescentIcon from "./CrescentIcon";
import "./MonthPrayerTable.css";

const MonthPrayerTableCol: React.FC<{
  prayer: PrayerTime;
  timeZone: string;
  uses24: boolean;
}> = ({ prayer, timeZone, uses24 }) => {
  return (
    <td className="MonthPrayerTable__col">
      {formatClockTime(prayer.time, timeZone, uses24)}
    </td>
  );
};

/**
 * A day's date (MEL-392): which weekday it is, the day of the calendar on
 * show, and the other calendar's day under it - the crescent always marking
 * the Hijri one, as on Next 7 days.
 */
const DayLabel: React.FC<{ day: MonthDay; hijriFirst: boolean }> = ({
  day,
  hijriFirst,
}) => {
  const shown = hijriFirst ? day.hijri : null;
  return (
    <span className="MonthPrayerTable__day">
      <span className="MonthPrayerTable__weekday">
        {day.isToday ? "Today" : day.weekday}
      </span>
      <span className="MonthPrayerTable__date">
        {shown != null && (
          <CrescentIcon size={9} className="MonthPrayerTable__moon" />
        )}
        {shown != null ? shown.day : day.day}
      </span>
      {day.hijri != null && (
        <span
          className={`MonthPrayerTable__other${
            shown != null ? "" : " MonthPrayerTable__other--hijri"
          }`}
          data-testid="month-day-other"
        >
          {shown != null ? (
            `${day.day} ${SHORT_MONTHS[day.month]}`
          ) : (
            <>
              <CrescentIcon size={9} className="MonthPrayerTable__moon" />
              {day.hijri.day}
            </>
          )}
        </span>
      )}
    </span>
  );
};

/** A day row, striped by its place among the days rather than the table's. */
type Row =
  | { kind: "divider"; key: string; label: string }
  | (MonthDay & { stripe: boolean });

type Props = {
  view: MonthView;
  // Whose times: the month view passes the place on show (MEL-429).
  location: PrayerLocation | null;
  asrMethod: AsrMethod | null;
  // The place's: its own times unless the reader chose a calculation method.
  method?: MethodId;
};

const MonthPrayerTable: React.FC<Props> = ({ view, location, asrMethod, method = "official" }) => {
  const { state } = useContext(AppContext);
  const displayTimeZone = useDisplayTimeZone();
  const uses24 = useUses24Hour(state.settings.value);
  const hijriFirst = view.mode === "hijri";

  const rows = useMemo<Array<Row>>(() => {
    let days = 0;
    return view.entries.map((entry) =>
      entry.kind === "day"
        ? { ...entry, stripe: days++ % 2 === 1 }
        : { kind: "divider", key: entry.key, label: entry.label }
    );
  }, [view]);

  // The Gregorian months a Hijri month runs through - two, usually, and three
  // now and then - fetched together so the whole table appears at once.
  const months = useMemo(() => {
    const seen = new Map<string, { year: number; month: number }>();
    for (const entry of view.entries) {
      if (entry.kind !== "day") continue;
      seen.set(`${entry.year}-${entry.month}`, {
        year: entry.year,
        month: entry.month,
      });
    }
    return [...seen.keys()].sort().map((key) => seen.get(key)!);
  }, [view]);
  const monthsKey = months.map((m) => `${m.year}-${m.month}`).join(",");

  // Kept with the months it is for, so a month still loading shows its
  // skeleton rather than the last month's rows under the new title.
  const [loaded, setLoaded] = useState<{
    key: string;
    times: Map<string, PrayerDayTimes>;
  } | null>(null);
  const key = `${monthsKey}-${location}-${asrMethod}-${method}`;
  const times = loaded?.key === key ? loaded.times : null;

  useEffect(() => {
    if (location === null || asrMethod === null || months.length === 0) return;
    // Stepping quickly from month to month, an earlier month's lookup - a
    // year's file still being imported - can finish after a later one's.
    let cancelled = false;
    const prayerTimes = createPrayerTimes(location, asrMethod, method);
    Promise.all(
      months.map((month) => prayerTimes.getMonth(month.month, month.year))
    ).then((all) => {
      if (cancelled) return;
      const map = new Map<string, PrayerDayTimes>();
      months.forEach((month, i) => {
        all[i].forEach((day, index) => {
          map.set(`${month.year}-${month.month}-${index + 1}`, day);
        });
      });
      setLoaded({ key, times: map });
    });
    return () => {
      cancelled = true;
    };
    // `key` covers the months, the place and the Asr; `months` follows it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // At a large system text size seven columns of times do not fit across the
  // phone (MEL-105): the table keeps a width its times fit in, set in em in
  // the CSS, and scrolls sideways. Only then - a scrolling box also stops the
  // header sticking as the page scrolls, which is made up for below.
  const wrapperRef = useRef<HTMLDivElement>(null);
  const scrolls = useMeasured(wrapperRef, (wrapper) => {
    const table = wrapper.firstElementChild as HTMLElement | null;
    if (table == null) return false;
    // The width the CSS asks for, which the layout chosen does not change.
    const needs = parseFloat(getComputedStyle(table).minWidth);
    return needs > wrapper.clientWidth + 1;
  });

  // Scrolling sideways, the scroller is what the header row sticks to, and it
  // never scrolls down, so the header would go off the top with the rows -
  // under the month controls, which no longer scroll away (MEL-397), and at
  // once, since the screen opens scrolled to today. So the header is moved
  // down with the page by hand: each cell, as the cells are what is layered
  // over the rows' sticky day column. Set on the elements, not through React,
  // so the once-a-second render leaves it be.
  const headRef = useRef<HTMLTableSectionElement>(null);
  useEffect(() => {
    const wrapper = wrapperRef.current;
    const head = headRef.current;
    const content = wrapper?.closest("ion-content");
    if (!scrolls || wrapper == null || head == null || content == null) {
      return;
    }
    const cells = Array.from(head.querySelectorAll<HTMLElement>("th"));
    let scroller: HTMLElement | null = null;
    let cancelled = false;
    const place = () => {
      if (scroller == null) return;
      // The scroller's box, which the header's own move does not change.
      const box = wrapper.getBoundingClientRect();
      const below = scroller.getBoundingClientRect().top - box.top;
      const offset = Math.min(
        Math.max(below, 0),
        Math.max(box.height - head.offsetHeight, 0)
      );
      const transform = offset > 0 ? `translateY(${offset}px)` : "";
      cells.forEach((cell) => (cell.style.transform = transform));
    };
    const resized = new ResizeObserver(place);
    void content.getScrollElement().then((element) => {
      if (cancelled) return;
      scroller = element;
      element.addEventListener("scroll", place, { passive: true });
      resized.observe(wrapper);
      place();
    });
    return () => {
      cancelled = true;
      scroller?.removeEventListener("scroll", place);
      resized.disconnect();
      cells.forEach((cell) => (cell.style.transform = ""));
    };
  }, [scrolls]);

  return (
    <div
      className={`MonthPrayerTable__scroller${
        scrolls ? " MonthPrayerTable__scroller--scrolls" : ""
      }`}
      ref={wrapperRef}
      data-testid="month-scroller"
    >
      <table className="MonthPrayerTable">
        <thead ref={headRef}>
          <tr>
            <th className="MonthPrayerTable__col MonthPrayerTable__col--day" />
            <th className="MonthPrayerTable__col">Fajr</th>
            <th className="MonthPrayerTable__col">Shuruq</th>
            <th className="MonthPrayerTable__col">Duhr</th>
            <th className="MonthPrayerTable__col">Asr</th>
            <th className="MonthPrayerTable__col">Maghrib</th>
            <th className="MonthPrayerTable__col">Isha</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) =>
            row.kind === "divider" ? (
              <tr className="MonthPrayerTable__divider" key={row.key}>
                <td
                  className="MonthPrayerTable__divider-cell"
                  colSpan={7}
                  data-testid="month-divider"
                >
                  <div className="MonthPrayerTable__divider-inner">
                    <span className="MonthPrayerTable__divider-label">
                      {row.label}
                    </span>
                    <span
                      className="MonthPrayerTable__divider-line"
                      aria-hidden="true"
                    />
                  </div>
                </td>
              </tr>
            ) : (
              <tr
                className={`MonthPrayerTable__row${
                  row.stripe ? " MonthPrayerTable__row--stripe" : ""
                }${row.isToday ? " MonthPrayerTable__row--selected" : ""}`}
                key={row.key}
                data-day={row.day}
                data-hijri-day={row.hijri?.day}
                aria-current={row.isToday ? "date" : undefined}
              >
                <td className="MonthPrayerTable__col MonthPrayerTable__col--day">
                  <DayLabel day={row} hijriFirst={hijriFirst} />
                </td>
                {(() => {
                  const day = times?.get(`${row.year}-${row.month}-${row.day}`);
                  if (day == null) {
                    return [0, 1, 2, 3, 4, 5].map((i) => (
                      <td className="MonthPrayerTable__col" key={i}>
                        {times == null ? <IonSkeletonText /> : null}
                      </td>
                    ));
                  }
                  return day.map((p) => (
                    <MonthPrayerTableCol
                      prayer={p}
                      timeZone={displayTimeZone}
                      uses24={uses24}
                      key={p.time.getTime()}
                    />
                  ));
                })()}
              </tr>
            )
          )}
        </tbody>
      </table>
    </div>
  );
};

export default MonthPrayerTable;
