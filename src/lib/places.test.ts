import { describe, expect, it } from "vitest";
import { getDefaultSettings, migrateSettings, AppSettings } from "./settings";
import { AsrMethod, PrayerLocation } from "./PrayerTimes";
import {
  addPlace,
  finishSetup,
  chooseHome,
  currentIsSaved,
  foundAt,
  homeOf,
  placeChoices,
  removePlace,
  savePlaceSettings,
  savedPlaces,
  setPlaceSettings,
  followedDetail,
  followedName,
  homeName,
} from "./places";

const JEDDAH = "saudi:74" as PrayerLocation;
const london = (): AppSettings => ({
  ...getDefaultSettings(),
  location: PrayerLocation.London,
  asrMethod: AsrMethod.Later,
});

describe("places", () => {
  it("reads older settings as their location, fixed, and one of the places", () => {
    const settings = migrateSettings({ location: "london", asrMethod: "later" });
    expect(homeOf(settings)).toBe("london");
    expect(savedPlaces(settings)).toEqual([
      { location: "london", asrMethod: "later", method: "official" },
    ]);
  });

  it("adds a place on its official times with Standard Asr", () => {
    const settings = addPlace(london(), JEDDAH);
    expect(savedPlaces(settings).map((p) => p.location)).toEqual(["london", JEDDAH]);
    expect(savedPlaces(settings)[1]).toEqual({ location: JEDDAH, asrMethod: "earlier", method: "official" });
    // Home does not move.
    expect(settings.location).toBe("london");
    expect(settings.asrMethod).toBe("later");
  });

  it("makes a place home with its own method and Asr", () => {
    let settings = addPlace(london(), JEDDAH);
    settings = setPlaceSettings(settings, JEDDAH, { method: "mwl", asrMethod: AsrMethod.Later });
    settings = chooseHome(settings, JEDDAH);
    expect(settings.location).toBe(JEDDAH);
    expect(settings.method).toBe("mwl");
    expect(settings.asrMethod).toBe("later");
    // And back: London kept its later Asr.
    settings = chooseHome(settings, PrayerLocation.London);
    expect(settings).toMatchObject({ location: "london", asrMethod: "later", method: "official" });
  });

  it("keeps Later on official times that print one Asr", () => {
    const settings = setPlaceSettings(addPlace(london(), JEDDAH), JEDDAH, { asrMethod: AsrMethod.Later });
    expect(savedPlaces(settings)[1].asrMethod).toBe("later");
  });

  it("follows the phone: a place's own settings there, official and Standard elsewhere", () => {
    let settings = chooseHome(london(), "current");
    settings = foundAt(settings, PrayerLocation.London);
    expect(settings).toMatchObject({ location: "london", asrMethod: "later" });
    expect(currentIsSaved(settings)).toBe(true);
    settings = foundAt(settings, PrayerLocation.Istanbul);
    expect(settings).toMatchObject({ location: "istanbul", asrMethod: "earlier", method: "official" });
    expect(currentIsSaved(settings)).toBe(false);
    // London is still one of the places, though no longer home.
    expect(savedPlaces(settings).map((p) => p.location)).toEqual(["london"]);
  });

  it("adds Current location's city when its settings change", () => {
    let settings = foundAt(chooseHome(london(), "current"), PrayerLocation.Istanbul);
    settings = setPlaceSettings(settings, PrayerLocation.Istanbul, { method: "mwl" });
    expect(savedPlaces(settings).map((p) => p.location)).toEqual(["london", "istanbul"]);
    expect(settings).toMatchObject({ location: "istanbul", method: "mwl" });
  });

  it("does not remove home", () => {
    const settings = addPlace(london(), JEDDAH);
    expect(savedPlaces(removePlace(settings, PrayerLocation.London))).toHaveLength(2);
    expect(savedPlaces(removePlace(settings, JEDDAH))).toHaveLength(1);
  });

  it("names Current location in Turkey by its province, and elsewhere by its own name", () => {
    const CEKMEKOY = "diyanet:9539" as PrayerLocation;
    expect(followedName(CEKMEKOY)).toBe("Istanbul");
    expect(followedDetail(CEKMEKOY)).toBe("Çekmeköy, Istanbul");
    expect(followedName("diyanet:9541" as PrayerLocation)).toBe("Istanbul");
    expect(followedDetail("diyanet:9541" as PrayerLocation)).toBe("Istanbul");
    expect(followedName(JEDDAH)).toBe("Jeddah");
    expect(followedDetail(JEDDAH)).toBe("Jeddah");
    expect(followedName(PrayerLocation.London)).toBe("London");

    // A place chosen, not followed, keeps its own name.
    const chosen = chooseHome(addPlace(london(), CEKMEKOY), CEKMEKOY);
    expect(homeName(chosen)).toBe("Çekmeköy");
    expect(homeName(foundAt(chooseHome(london(), "current"), CEKMEKOY))).toBe("Istanbul");
  });

  it("forgets the launch prompt's Keep in older settings", () => {
    const settings = migrateSettings({ location: "london", asrMethod: "later", keptOver: "istanbul" });
    expect(settings).not.toHaveProperty("keptOver");
  });

  it("offers home first in the month view, then the other places", () => {
    const settings = chooseHome(addPlace(addPlace(london(), JEDDAH), PrayerLocation.Istanbul), JEDDAH);
    expect(placeChoices(settings).map((c) => [c.location, c.own])).toEqual([
      [JEDDAH, true],
      ["london", false],
      ["istanbul", false],
    ]);
  });
});

describe("savePlaceSettings", () => {
  const atJeddah: AppSettings = { ...london(), home: "current", currentPlace: JEDDAH };

  it("adds Current location's city only for something other than its official times", () => {
    expect(savePlaceSettings(atJeddah, JEDDAH, { method: "official", asrMethod: AsrMethod.Earlier })).toBe(atJeddah);
    const added = savePlaceSettings(atJeddah, JEDDAH, { method: "mwl", asrMethod: AsrMethod.Earlier });
    expect(savedPlaces(added).map((p) => p.location)).toContain(JEDDAH);
  });
});

describe("finishSetup", () => {
  // Setup after "Nearest to me" found Jeddah, with the later Asr chosen there.
  const setUp: AppSettings = {
    ...getDefaultSettings(),
    location: JEDDAH,
    asrMethod: AsrMethod.Later,
    home: "current",
    currentPlace: JEDDAH,
  };

  it("keeps an Asr chosen for the place found, through later changes to the places", () => {
    const done = finishSetup(setUp);
    expect(done.asrMethod).toBe(AsrMethod.Later);
    expect(addPlace(done, PrayerLocation.London)).toMatchObject({ location: JEDDAH, asrMethod: AsrMethod.Later });
    expect(foundAt(done, JEDDAH).asrMethod).toBe(AsrMethod.Later);
  });

  it("adds nothing for the place's own Asr, or for a place chosen from the list", () => {
    const own = { ...setUp, asrMethod: AsrMethod.Earlier };
    expect(finishSetup(own)).toBe(own);
    const fixed = { ...getDefaultSettings(), location: PrayerLocation.Belfast, asrMethod: AsrMethod.Later };
    expect(finishSetup(fixed)).toBe(fixed);
  });
});
