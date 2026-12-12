// Sky's contrast over a whole year: see sweepYear in sky.testSupport.ts.
import { belfast, lastYear, sweepYear } from "./sky.testSupport";
import { PrayerLocation } from "./PrayerTimes";
sweepYear("Belfast", belfast, lastYear(PrayerLocation.Belfast));
