import path from "node:path";
import { afterAll, expect } from "vitest";
import { ZONE_TESTS } from "./zoneTests";

/**
 * Notices a test file reading the local time - the code under test or the
 * test itself - and fails it if it is not in ZONE_TESTS, which is what
 * `npm run test:zones` runs in every zone (zoneTests.ts).
 *
 * Watched: Date's local getters, setters and strings, a Date built from
 * local parts or from a date-time with no zone, and Intl.DateTimeFormat or
 * toLocale*String without an explicit timeZone. Each Date method is
 * restored the first time it is seen, so the year-long sweeps pay nothing.
 */

const seen = new Set<string>();

const LOCAL_METHODS = [
  "getFullYear",
  "getMonth",
  "getDate",
  "getDay",
  "getHours",
  "getMinutes",
  "getSeconds",
  "getTimezoneOffset",
  "setFullYear",
  "setMonth",
  "setDate",
  "setHours",
  "setMinutes",
  "toString",
  "toDateString",
  "toTimeString",
  "toLocaleString",
  "toLocaleDateString",
  "toLocaleTimeString",
] as const;

type Method = (...args: unknown[]) => unknown;
const proto = Date.prototype as unknown as Record<string, Method>;
for (const name of LOCAL_METHODS) {
  const original = proto[name];
  proto[name] = function (this: Date, ...args: unknown[]) {
    const options = args[1] as Intl.DateTimeFormatOptions | undefined;
    if (!(name.startsWith("toLocale") && options?.timeZone != null)) {
      seen.add(`Date.${name}`);
      proto[name] = original;
    }
    return original.apply(this, args);
  };
}

const NativeDate = Date;
/** A date-time with neither Z nor an offset is read in the local zone. */
const LOCAL_STRING = /^\d{4}-\d{2}-\d{2}T[\d:.]+$/;
globalThis.Date = new Proxy(NativeDate, {
  construct(target, args, newTarget) {
    if (
      args.length > 1 ||
      (typeof args[0] === "string" && LOCAL_STRING.test(args[0]))
    ) {
      seen.add("new Date (local)");
    }
    return Reflect.construct(target, args, newTarget);
  },
});

const unzoned = (options: unknown) =>
  (options as Intl.DateTimeFormatOptions | undefined)?.timeZone == null;
const NativeFormat = Intl.DateTimeFormat;
Intl.DateTimeFormat = new Proxy(NativeFormat, {
  construct(target, args, newTarget) {
    if (unzoned(args[1])) seen.add("Intl.DateTimeFormat");
    return Reflect.construct(target, args, newTarget);
  },
  apply(target, self, args) {
    if (unzoned(args[1])) seen.add("Intl.DateTimeFormat");
    return Reflect.apply(target, self, args);
  },
});

afterAll(() => {
  const file = path
    .relative(process.cwd(), expect.getState().testPath ?? "")
    .split(path.sep)
    .join("/");
  if (seen.size === 0 || ZONE_TESTS.includes(file)) return;
  throw new Error(
    `${file} reads the local time (${[...seen].join(", ")}), so it can ` +
      "pass in one zone and fail in another. Add it to ZONE_TESTS in " +
      "src/test/zoneTests.ts, so npm run test:zones runs it in every zone."
  );
});
