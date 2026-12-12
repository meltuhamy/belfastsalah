// Sky's contrast over a whole year: see sweepYear in sky.testSupport.ts.
import { istanbul, sweepYear } from "./sky.testSupport";
// Istanbul has no files, so no last year: it is calculated for any.
sweepYear("Istanbul", istanbul, 2026);
