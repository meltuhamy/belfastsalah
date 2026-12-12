#!/usr/bin/env node
// Splits CI's test shards by how long each file takes, rather than by the
// runners' own --shard: Playwright's takes runs of tests in file order and
// vitest's a hash of each path, and either way the slow files ended up
// together and one shard took twice as long as another (MEL-424).
//
//   node scripts/ci/shard.mjs e2e 2 3     the spec files for shard 2 of 3
//   node scripts/ci/shard.mjs unit 2 3    the unit test files likewise
//   node scripts/ci/shard.mjs e2e --update report.json
//   node scripts/ci/shard.mjs unit --update report.json
//
// --update rewrites the timings from a whole run's JSON report:
//
//   PLAYWRIGHT_JSON_OUTPUT_NAME=report.json npx playwright test --reporter=json
//   npm run test:zones -- --reporter=json --outputFile=report.json
//
// Timings only steer the split: a file they do not name, a new one, counts
// as the median and still runs. Refresh them now and then.

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/** Every file under `dir`, relative to the root, whose name passes `keep`. */
function walk(dir, keep) {
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && keep(entry.name))
    .map((entry) =>
      path.relative(ROOT, path.join(entry.parentPath, entry.name)).split(path.sep).join("/")
    )
    .filter((file) => !file.includes("node_modules/"));
}

const KINDS = {
  e2e: {
    timings: "e2e/timings.json",
    files: () => walk("e2e", (name) => name.endsWith(".spec.ts")),
    fromReport: playwrightTimings,
  },
  unit: {
    timings: "src/test/unitTimings.json",
    files: () => [
      ...walk("src", (name) => /\.test\.tsx?$/.test(name)),
      ...walk("scripts", (name) => /\.test\.m?js$/.test(name)),
    ],
    fromReport: vitestTimings,
  },
};

/**
 * Deals the files out into `count` shards, longest first, each to the shard
 * with the least time so far. Ties go to the lower shard and names break
 * ties between files, so every shard works out the same split.
 */
export function split(files, timings, count) {
  const known = files
    .map((f) => timings[f])
    .filter((t) => t != null)
    .sort((a, b) => a - b);
  const median = known.length > 0 ? known[Math.floor(known.length / 2)] : 1;
  const cost = (f) => timings[f] ?? median;
  const shards = Array.from({ length: count }, () => ({ files: [], seconds: 0 }));
  const order = [...files].sort((a, b) => cost(b) - cost(a) || a.localeCompare(b));
  for (const file of order) {
    const lightest = shards.reduce((best, s) => (s.seconds < best.seconds ? s : best));
    lightest.files.push(file);
    lightest.seconds += cost(file);
  }
  return shards;
}

const rounded = (totals) =>
  Object.fromEntries(
    Object.keys(totals)
      .sort()
      .map((f) => [f, Math.round(totals[f] * 10) / 10])
  );

/** Seconds per spec file, summed over a Playwright JSON report's tests. */
export function playwrightTimings(report) {
  const totals = {};
  const visit = (suite) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        const first = test.results[0];
        if (first == null) continue;
        const file = `e2e/${spec.file}`;
        totals[file] = (totals[file] ?? 0) + first.duration / 1000;
      }
    }
    for (const child of suite.suites ?? []) visit(child);
  };
  for (const suite of report.suites) visit(suite);
  return rounded(totals);
}

/** Seconds per test file, summed over a vitest JSON report's projects. */
export function vitestTimings(report, root = ROOT) {
  const totals = {};
  for (const result of report.testResults) {
    const file = path.relative(root, result.name).split(path.sep).join("/");
    totals[file] = (totals[file] ?? 0) + (result.endTime - result.startTime) / 1000;
  }
  return rounded(totals);
}

function main([kind, ...args]) {
  const config = KINDS[kind];
  if (config == null) throw new Error("Usage: shard.mjs e2e|unit <index> <count> | --update <report.json>");
  const timingsPath = path.join(ROOT, config.timings);
  if (args[0] === "--update") {
    const report = JSON.parse(readFileSync(args[1], "utf8"));
    writeFileSync(timingsPath, JSON.stringify(config.fromReport(report), null, 2) + "\n");
    return;
  }
  const [index, count] = args.map(Number);
  if (!(count >= 1 && index >= 1 && index <= count)) {
    throw new Error("Usage: shard.mjs e2e|unit <index> <count> | --update <report.json>");
  }
  const timings = JSON.parse(readFileSync(timingsPath, "utf8"));
  const shard = split(config.files(), timings, count)[index - 1];
  console.log(shard.files.join("\n"));
  console.error(
    `${kind} shard ${index}/${count}: ${shard.files.length} files, about ${Math.round(shard.seconds)}s of tests`
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
