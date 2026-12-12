import { Preferences } from "@capacitor/preferences";
import { getDefaultSettings, saveSettings } from "./settings";
import { PrayerLocation } from "./PrayerTimes";

vi.mock("@capacitor/preferences", () => ({
  Preferences: { set: vi.fn(async () => {}), get: vi.fn(async () => ({ value: null })) },
}));

const set = vi.mocked(Preferences.set);
const stored = () => set.mock.calls.map(([{ value }]) => JSON.parse(value).location);

beforeEach(() => {
  vi.useFakeTimers();
  set.mockClear();
});
afterEach(() => vi.useRealTimers());

describe("saveSettings", () => {
  it("batches changes, writing the last after half a second", async () => {
    void saveSettings({ ...getDefaultSettings(), location: PrayerLocation.London });
    void saveSettings({ ...getDefaultSettings(), location: PrayerLocation.Belfast });
    expect(set).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);
    expect(stored()).toEqual(["belfast"]);
  });

  it("writes settings from a link at once, and drops a write still waiting", async () => {
    void saveSettings({ ...getDefaultSettings(), location: PrayerLocation.Belfast });
    await saveSettings(
      { ...getDefaultSettings(), location: PrayerLocation.Istanbul },
      { now: true }
    );
    expect(stored()).toEqual(["istanbul"]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(stored()).toEqual(["istanbul"]);
  });
});
