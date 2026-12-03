import React, { useMemo } from "react";
import { IonIcon } from "@ionic/react";
import { chevronDown } from "ionicons/icons";
import { getMonthNames } from "../lib/dateUtils";
import { HIJRI_MONTH_NAMES } from "../lib/hijri";
import { MonthCalendarMode, ShownMonth } from "../lib/monthView";
import "./MonthPicker.css";

type Option = { value: number; label: string };

type Props = {
  mode: MonthCalendarMode;
  year: number;
  month: number;
  /** The same month in the other calendar. */
  other: string | null;
  /** The years offered, oldest first. */
  years: Array<number>;
  onChange: (value: ShownMonth) => void;
  /** Suffixes the test ids, for the second copy at the foot of the screen. */
  idSuffix?: string;
};

/**
 * The device's own select, laid invisibly over one half of the month button.
 * It holds a hidden copy of the shown text, so it covers exactly the words
 * it changes, and a tap opens the phone's native picker.
 */
const Segment: React.FC<{
  label: string;
  options: Array<Option>;
  value: number;
  onChange: (value: number) => void;
  testId: string;
}> = ({ label, options, value, onChange, testId }) => (
  <span className="MonthPicker__segment">
    <span className="MonthPicker__spacer" aria-hidden="true">
      {labelOf(options, value)}
      <span className="MonthPicker__caret-space" />
    </span>
    <select
      className="MonthPicker__select"
      aria-label={label}
      data-testid={testId}
      value={value}
      onChange={(event) => onChange(Number(event.target.value))}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  </span>
);

function labelOf(options: Array<Option>, value: number): string {
  return options.find((option) => option.value === value)?.label ?? "";
}

/** A shown value with its caret: what the select over it looks like. */
const Shown: React.FC<{ text: string }> = ({ text }) => (
  <span className="MonthPicker__shown">
    {text}
    <IonIcon icon={chevronDown} className="MonthPicker__caret" />
  </span>
);

/**
 * The month screen's month button (MEL-392): the month and the year of
 * whichever calendar is on show, each a native select, and the same month in
 * the other calendar under them.
 */
const MonthPicker: React.FC<Props> = ({
  mode,
  year,
  month,
  other,
  years,
  onChange,
  idSuffix = "",
}) => {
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

  const monthLabel = mode === "hijri" ? "Hijri month" : "Month";

  return (
    <div
      className="MonthPicker"
      data-testid={`month-picker${idSuffix}`}
      // Chrome counts a tapped select as focus-visible, as it does a text
      // field, so the ring would stay after every tap. Ringed only when the
      // keyboard got there.
      data-input="pointer"
      onPointerDown={(event) => {
        event.currentTarget.dataset.input = "pointer";
      }}
      onKeyUp={(event) => {
        event.currentTarget.dataset.input = "keys";
      }}
    >
      <span className="MonthPicker__row">
        {/* What is seen; the selects laid over it are what is tapped and read. */}
        <span
          className="MonthPicker__name"
          data-testid={`month-title${idSuffix}`}
          aria-hidden="true"
        >
          <Shown text={labelOf(months, month)} />{" "}
          <Shown text={labelOf(yearOptions, year)} />
        </span>
        <span className="MonthPicker__selects">
          <Segment
            label={monthLabel}
            options={months}
            value={month}
            onChange={(value) => onChange({ year, month: value })}
            testId={`month-select${idSuffix}`}
          />{" "}
          <Segment
            label="Year"
            options={yearOptions}
            value={year}
            onChange={(value) => onChange({ year: value, month })}
            testId={`year-select${idSuffix}`}
          />
        </span>
      </span>
      {other != null && (
        <span
          className="MonthPicker__other"
          data-testid={`month-other${idSuffix}`}
        >
          {other}
        </span>
      )}
    </div>
  );
};

export default MonthPicker;
