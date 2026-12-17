/**
 * Which Diyanet place's times apply at a point in Turkey (MEL-429).
 *
 * Diyanet lists only the districts with times of their own; every other
 * district uses its province's centre, as Üsküdar uses Istanbul's. Its places
 * sit at points fitted to its printed times, not at the districts' centres,
 * so the nearest of them can be the wrong district: from much of Üsküdar it
 * is Çekmeköy. This finds the district the point is in instead, from
 * OpenStreetMap's boundaries (src/data/turkey-districts.json, built by
 * scripts/build-turkey-districts.mjs), and gives that district's place.
 */

type District = { key: string; box: [number, number, number, number]; rings: Array<Float64Array> };

// Turkey and a little around it: outside, there is nothing to look up.
const TURKEY = { south: 35.7, north: 42.2, west: 25.5, east: 45 };

export const inTurkeyBox = (latitude: number, longitude: number) =>
  latitude >= TURKEY.south && latitude <= TURKEY.north && longitude >= TURKEY.west && longitude <= TURKEY.east;

let districts: Promise<Array<District>> | null = null;

/** The districts, read once: rings as lat, lon pairs, from thousandths of a degree in steps. */
function load(): Promise<Array<District>> {
  districts ??= import("../data/turkey-districts.json").then(({ default: data }) =>
    (data.districts as Array<{ key: string; rings: Array<Array<number>> }>).map(({ key, rings }) => {
      let [south, west, north, east] = [90, 180, -90, -180];
      const decoded = rings.map((steps) => {
        const ring = new Float64Array(steps.length);
        let lat = 0, lon = 0;
        for (let i = 0; i < steps.length; i += 2) {
          lat += steps[i];
          lon += steps[i + 1];
          ring[i] = lat / 1000;
          ring[i + 1] = lon / 1000;
          south = Math.min(south, ring[i]);
          north = Math.max(north, ring[i]);
          west = Math.min(west, ring[i + 1]);
          east = Math.max(east, ring[i + 1]);
        }
        return ring;
      });
      return { key, box: [south, west, north, east], rings: decoded };
    })
  );
  return districts;
}

function inRing(latitude: number, longitude: number, ring: Float64Array): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const yi = ring[i], xi = ring[i + 1], yj = ring[j], xj = ring[j + 1];
    if (yi > latitude !== yj > latitude && longitude < ((xj - xi) * (latitude - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** The Diyanet place key ("9541") for the district a point is in, or null outside Turkey's districts. */
export async function diyanetKeyAt(latitude: number, longitude: number): Promise<string | null> {
  if (!inTurkeyBox(latitude, longitude)) return null;
  for (const { key, box, rings } of await load()) {
    const [south, west, north, east] = box;
    if (latitude < south || latitude > north || longitude < west || longitude > east) continue;
    if (rings.some((ring) => inRing(latitude, longitude, ring))) return key;
  }
  return null;
}
