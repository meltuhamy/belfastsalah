import React, { useEffect, useMemo, useRef, useState } from "react";
import { IonIcon } from "@ionic/react";
import { calendarClearOutline } from "ionicons/icons";
import { getMonthNames } from "../lib/dateUtils";
import { HIJRI_MONTH_NAMES } from "../lib/hijri";
import {
  MonthCalendarMode,
  MonthHijriOptions,
  monthSpanLabel,
  monthTitle,
  ShownMonth,
} from "../lib/monthView";
import "./MonthPicker.css";

/** One row of a wheel, and the band the chosen one sits in. */
const ROW = 40;
const VISIBLE = 5;

type Option = { value: number; label: string };

type Props = {
  mode: MonthCalendarMode;
  year: number;
  month: number;
  /** The month on show, as its own calendar names it. */
  title: string;
  /** The same month in the other calendar. */
  other: string | null;
  /** The years the wheels offer, oldest first. */
  years: Array<number>;
  /** The current month, which the Today button returns the wheels to. */
  today: ShownMonth;
  hijri: MonthHijriOptions | null;
  onChange: (value: ShownMonth) => void;
};

/**
 * A wheel of values, the chosen one in the middle band (MEL-392).
 *
 * The scroll is what chooses: the row nearest the band as the wheel turns
 * becomes the value, and tapping a row turns the wheel to it. The container
 * is padded by half its height at each end, so the first and last rows can
 * reach the middle - index times the row height is the scroll that centres
 * it.
 */
const Wheel: React.FC<{
  label: string;
  options: Array<Option>;
  value: number;
  onChange: (value: number) => void;
}> = ({ label, options, value, onChange }) => {
  const box = useRef<HTMLDivElement>(null);
  const chosen = options.findIndex((option) => option.value === value);
  // A wheel we are turning ourselves must not read its own passing rows as
  // the reader's choice: the opening scroll from the first row to the chosen
  // one would walk the value back to the first.
  const settling = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const turn = (element: HTMLDivElement, target: number) => {
    settling.current = true;
    if (timer.current != null) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      settling.current = false;
    }, 500);
    element.scrollTo({ top: target, behavior: "smooth" });
  };

  // The reader has the wheel: whatever scroll follows is theirs.
  const takeOver = () => {
    settling.current = false;
    if (timer.current != null) clearTimeout(timer.current);
  };

  useEffect(() => () => {
    if (timer.current != null) clearTimeout(timer.current);
  }, []);

  // Centred when the sheet opens, and when Today turns it from outside.
  // Nothing happens when the value came from a scroll: the wheel is already
  // there.
  useEffect(() => {
    const element = box.current;
    if (element == null || chosen < 0) return;
    const target = chosen * ROW;
    if (Math.abs(element.scrollTop - target) < 1) return;
    turn(element, target);
  }, [chosen]);

  return (
    <div
      ref={box}
      className="MonthPicker__wheel"
      role="listbox"
      aria-label={label}
      onPointerDown={takeOver}
      onWheel={takeOver}
      onTouchStart={takeOver}
      onKeyDown={takeOver}
      onScroll={(event) => {
        if (settling.current) return;
        const top = event.currentTarget.scrollTop;
        const index = Math.min(
          options.length - 1,
          Math.max(0, Math.round(top / ROW))
        );
        const option = options[index];
        if (option != null && option.value !== value) {
          onChange(option.value);
        }
      }}
    >
      {options.map((option, i) => (
        <button
          type="button"
          role="option"
          aria-selected={i === chosen}
          key={option.value}
          className={`MonthPicker__option${
            i === chosen ? " MonthPicker__option--chosen" : ""
          }${Math.abs(i - chosen) === 1 ? " MonthPicker__option--near" : ""}`}
          onClick={() => {
            if (box.current != null) turn(box.current, i * ROW);
            onChange(option.value);
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
};

/**
 * The month screen's month button, and the sheet it opens (MEL-392): two
 * wheels, the month and the year of whichever calendar the screen is showing,
 * under a title that says what they come to and what that is in the other
 * calendar. Today turns them back to the current month, and Save shows it.
 */
const MonthPicker: React.FC<Props> = ({
  mode,
  year,
  month,
  title,
  other,
  years,
  today,
  hijri,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ShownMonth>({ year, month });
  const sheet = useRef<HTMLElement>(null);

  const months = useMemo<Array<Option>>(() => {
    if (mode === "hijri") {
      return HIJRI_MONTH_NAMES.map((label, i) => ({ value: i + 1, label }));
    }
    return getMonthNames().map((label, i) => ({ value: i, label }));
  }, [mode]);
  const yearOptions = useMemo(
    () => years.map((value) => ({ value, label: String(value) })),
    [years]
  );

  useEffect(() => {
    if (open) sheet.current?.focus();
  }, [open]);

  const present = () => {
    setDraft({ year, month });
    setOpen(true);
  };

  const draftTitle = monthTitle(mode, draft.year, draft.month);
  const draftOther = monthSpanLabel(mode, draft.year, draft.month, hijri);

  return (
    <>
      <button
        type="button"
        className="MonthPicker__button"
        data-testid="month-picker"
        aria-label={`Choose month, ${title}`}
        onClick={present}
      >
        <span className="MonthPicker__name" data-testid="month-title">
          {title}
        </span>
        {other != null && (
          <span className="MonthPicker__other" data-testid="month-other">
            {other}
          </span>
        )}
      </button>

      {open && (
        <div
          className="MonthPicker__backdrop"
          data-testid="month-picker-backdrop"
          onClick={() => setOpen(false)}
        >
          <section
            ref={sheet}
            className="MonthPicker__sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Choose month"
            tabIndex={-1}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              if (event.key === "Escape") setOpen(false);
            }}
          >
            <header className="MonthPicker__head">
              <button
                type="button"
                className="MonthPicker__action"
                data-testid="month-cancel"
                onClick={() => setOpen(false)}
              >
                Cancel
              </button>
              <div className="MonthPicker__heading">
                <span className="MonthPicker__title" data-testid="month-picker-title">
                  {draftTitle}
                </span>
                {draftOther != null && (
                  <span
                    className="MonthPicker__subtitle"
                    data-testid="month-picker-other"
                  >
                    {draftOther}
                  </span>
                )}
              </div>
              <button
                type="button"
                className="MonthPicker__action MonthPicker__action--save"
                data-testid="month-save"
                onClick={() => {
                  onChange(draft);
                  setOpen(false);
                }}
              >
                Save
              </button>
            </header>

            <div
              className="MonthPicker__wheels"
              style={{ height: ROW * VISIBLE }}
            >
              <div
                className="MonthPicker__band"
                aria-hidden="true"
                style={{ top: (ROW * (VISIBLE - 1)) / 2, height: ROW }}
              />
              <Wheel
                label={mode === "hijri" ? "Hijri month" : "Month"}
                options={months}
                value={draft.month}
                onChange={(value) => setDraft({ ...draft, month: value })}
              />
              <Wheel
                label="Year"
                options={yearOptions}
                value={draft.year}
                onChange={(value) => setDraft({ ...draft, year: value })}
              />
            </div>

            <div className="MonthPicker__footer">
              <button
                type="button"
                className="MonthPicker__today"
                data-testid="month-today"
                onClick={() => setDraft({ ...today })}
              >
                <IonIcon icon={calendarClearOutline} aria-hidden="true" />
                Today
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
};

export default MonthPicker;
