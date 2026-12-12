import { afterEach, describe, expect, it } from "vitest";
import { installPinnedClock, now, pinnedAt } from "./clock";

describe("now", () => {
  afterEach(() => {
    installPinnedClock(null);
  });

  it("reads the real clock until a debug build pins it", () => {
    const before = Date.now();
    const at = now().getTime();
    expect(at).toBeGreaterThanOrEqual(before);
    expect(at).toBeLessThanOrEqual(Date.now());
    expect(pinnedAt()).toBeNull();
  });

  it("stays on the pinned moment, and clearing it returns to the real clock", () => {
    const pinned = Date.parse("2027-03-08T18:30:00Z");
    installPinnedClock(() => pinned);
    expect(now().getTime()).toBe(pinned);
    expect(pinnedAt()).toBe(pinned);

    installPinnedClock(null);
    const after = now().getTime();
    expect(Math.abs(after - Date.now())).toBeLessThan(50);
    expect(pinnedAt()).toBeNull();
  });
});
