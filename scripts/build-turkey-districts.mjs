// Builds src/data/turkey-districts.json (MEL-429): Turkey's districts, each
// with the Diyanet place whose times it uses. Diyanet lists only the
// districts with times of their own; the rest use their province's centre.
//
//   node scripts/build-turkey-districts.mjs <TUR-ADM1.geojson> <TUR-ADM2.geojson>
//
// The boundaries are geoBoundaries' simplified gbOpen TUR ADM1 and ADM2
// (from OpenStreetMap, ODbL 1.0): https://www.geoboundaries.org/api/current/gbOpen/TUR/ADM2/
import { readFileSync, writeFileSync } from "node:fs";

const [adm1Path, adm2Path] = process.argv.slice(2);
if (!adm1Path || !adm2Path) throw new Error("usage: build-turkey-districts.mjs <ADM1.geojson> <ADM2.geojson>");
const adm1 = JSON.parse(readFileSync(adm1Path, "utf8")).features;
const adm2 = JSON.parse(readFileSync(adm2Path, "utf8")).features;
const diyanet = JSON.parse(readFileSync("node_modules/prayer-places/packs/diyanet.json", "utf8")).places;

/** Lower case, Turkish letters as plain ones, no punctuation. */
const norm = (s) =>
  s
    .replace(/İ/g, "i").replace(/I/g, "ı")
    .toLowerCase()
    .replace(/[ıî]/g, "i").replace(/ğ/g, "g").replace(/ü|û/g, "u").replace(/ş/g, "s").replace(/ö/g, "o").replace(/ç/g, "c").replace(/â/g, "a")
    .replace(/[^a-z0-9]/g, "");

/** Diyanet's name, without the "(k)" it adds to tell same-named districts apart. */
const placeName = (p) => norm(p.name.replace(/\s*\([a-zçğıöşü]\)$/i, ""));

// Names geoBoundaries and Diyanet spell differently, normalised, as
// "province/district" → Diyanet's.
const ALIASES = JSON.parse(readFileSync(new URL("./turkey-district-aliases.json", import.meta.url), "utf8"));

const polygonsOf = (geometry) => (geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates);

function inRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const inPolygons = (lon, lat, polygons) =>
  polygons.some(([outer, ...holes]) => inRing(lon, lat, outer) && !holes.some((h) => inRing(lon, lat, h)));

const bbox = (polygons) => {
  let [w, s, e, n] = [180, 90, -180, -90];
  for (const [outer] of polygons)
    for (const [x, y] of outer) {
      w = Math.min(w, x);
      e = Math.max(e, x);
      s = Math.min(s, y);
      n = Math.max(n, y);
    }
  return [w, s, e, n];
};
const provinces = adm1.map((f) => ({ feature: f, polygons: polygonsOf(f.geometry), box: bbox(polygonsOf(f.geometry)) }));

/** A point inside a district: its biggest ring's centre, or a midpoint across it. */
function insidePoint(polygons) {
  const outer = polygons.map(([o]) => o).sort((a, b) => b.length - a.length)[0];
  const n = outer.length;
  const tries = [outer.reduce(([x, y], [a, b]) => [x + a / n, y + b / n], [0, 0])];
  for (let k = 1; k < 60; k++) {
    const p = outer[Math.floor((k * n) / 61)], q = outer[Math.floor(((k * n) / 61 + n / 2) % n)];
    tries.push([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]);
  }
  return tries.find(([x, y]) => inPolygons(x, y, polygons)) ?? tries[0];
}

/** The province a district is in: the one holding a point inside it. */
function provinceOf(feature) {
  const [x, y] = insidePoint(polygonsOf(feature.geometry));
  const hit = provinces.find(({ polygons, box: [w, s, e, n] }) => x >= w && x <= e && y >= s && y <= n && inPolygons(x, y, polygons));
  return hit?.feature;
}

// Douglas–Peucker, then 0.001° steps (about 100 m).
function simplify(ring, tolerance) {
  if (ring.length < 4) return ring;
  const keep = new Uint8Array(ring.length);
  keep[0] = keep[ring.length - 1] = 1;
  const stack = [[0, ring.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = ring[a], [bx, by] = ring[b];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    let worst = -1, at = -1;
    for (let i = a + 1; i < b; i++) {
      // A closed ring starts and ends on one point: distance from it, then.
      const d =
        len < 1e-12
          ? Math.hypot(ring[i][0] - ax, ring[i][1] - ay)
          : Math.abs(dy * (ring[i][0] - ax) - dx * (ring[i][1] - ay)) / len;
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (worst > tolerance) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return ring.filter((_, i) => keep[i]);
}
/** A ring as [lat0, lon0, dlat, dlon, …] in thousandths of a degree. */
function encode(ring) {
  const out = [];
  let plat = 0, plon = 0;
  for (const [lon, lat] of ring) {
    const ilat = Math.round(lat * 1000), ilon = Math.round(lon * 1000);
    if (out.length && ilat === plat && ilon === plon) continue;
    out.push(ilat - plat, ilon - plon);
    plat = ilat;
    plon = ilon;
  }
  return out;
}

const byRegion = new Map();
for (const place of diyanet) {
  const r = norm(place.region);
  if (!byRegion.has(r)) byRegion.set(r, []);
  byRegion.get(r).push(place);
}

const used = new Set();
const districts = [];
const centres = [];
const pending = [];
for (const feature of adm2) {
  const province = provinceOf(feature);
  if (!province) throw new Error(`no province for ${feature.properties.shapeName}`);
  const region = norm(province.properties.shapeName);
  const places = byRegion.get(region);
  if (!places) throw new Error(`no Diyanet region ${province.properties.shapeName}`);
  const raw = feature.properties.shapeName.replace(/\(merkez ilçe\)|\(merkez\)|merkez/gi, "");
  const name = ALIASES[`${region}/${norm(raw)}`] ?? norm(raw);
  const centre = places.find((p) => placeName(p) === region);
  if (!centre) throw new Error(`no centre for ${region}`);
  const own = places.find((p) => placeName(p) === name);
  const place = own ?? centre;
  if (!own) centres.push(`${province.properties.shapeName}/${feature.properties.shapeName}`);
  pending.push({ region, place, outers: polygonsOf(feature.geometry).map(([outer]) => outer) });
}

// A Diyanet place no district is named for, whose point is on a lesser part
// of a district, takes that part: Gökçeada, an island the boundaries draw as
// part of Çanakkale's centre. A district's main part stays its own.
const named = new Set(pending.map((d) => d.place.key));
for (const district of pending) {
  const orphans = byRegion.get(district.region).filter((p) => !named.has(p.key));
  const parts = new Map();
  const main = [...district.outers].sort((a, b) => b.length - a.length)[0];
  for (const outer of district.outers) {
    const orphan = outer === main ? undefined : orphans.find((p) => inRing(p.longitude, p.latitude, outer));
    const key = orphan?.key ?? district.place.key;
    if (!parts.has(key)) parts.set(key, []);
    parts.get(key).push(outer);
  }
  for (const [key, outers] of parts) {
    used.add(key);
    const rings = outers.map((outer) => encode(simplify(outer, 0.002))).filter((r) => r.length >= 6);
    districts.push({ key, rings });
  }
}

const unused = diyanet.filter((p) => !used.has(p.key)).map((p) => `${p.region}/${p.name}`);
console.error(`${adm2.length} districts; ${centres.length} use their province's centre`);
console.error(`Diyanet places no district uses (${unused.length}):`, unused.join(", "));
if (process.env.SHOW_CENTRES) console.error(centres.join("\n"));

writeFileSync(
  "src/data/turkey-districts.json",
  JSON.stringify({
    source: "geoBoundaries gbOpen TUR ADM2, from OpenStreetMap (© OpenStreetMap contributors, ODbL 1.0)",
    districts,
  })
);
