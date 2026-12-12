#!/usr/bin/env node
// Splits the browser tests into CI's shards by how long each file takes,
// rather than Playwright's --shard, which takes runs of tests in file order:
// the slow files sat together and one shard took twice as long as another.
//
//   node scripts/e2e/shard.mjs 2 3            the spec files for shard 2 of 3
//   node scripts/e2e/shard.mjs --update r.json  rewrite e2e/timings.json from
//                                               a Playwright JSON report
//
// Timings only steer the split: a file missing from e2e/timings.json, a new
// spec, counts as the median and still runs. Refresh them now and then with
// a whole run's report:
//
//   PLAYWRIGHT_JSON_OUTPUT_NAME=report.json npx playwright test --reporter=json
//   node scripts/e2e/shard.mjs --update report.json

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const E2E = path.join(ROOT, "e2e");
const TIMINGS = path.join(E2E, "timings.json");

/**
 * Deals the files out into `count` shards, longest first, each to the shard
 * with the least time so far. Ties go to the lower shard and names break
 * ties between files, so every shard works out the same split.
 */
export function split(files, timings, count) {
  const known = files.map((f) => timings[f]).filter((t) => t != null).sort((a, b) => a - b);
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

/** Seconds per spec file, summed over a Playwright JSON report's tests. */
export function timingsFromReport(report) {
  const totals = {};
  const walk = (suite) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        const first = test.results[0];
        if (first == null) continue;
        totals[spec.file] = (totals[spec.file] ?? 0) + first.duration / 1000;
      }
    }
    for (const child of suite.suites ?? []) walk(child);
  };
  for (const suite of report.suites) walk(suite);
  return Object.fromEntries(
    Object.keys(totals)
      .sort()
      .map((f) => [f, Math.round(totals[f] * 10) / 10])
  );
}

function main(args) {
  if (args[0] === "--update") {
    const report = JSON.parse(readFileSync(args[1], "utf8"));
    writeFileSync(TIMINGS, JSON.stringify(timingsFromReport(report), null, 2) + "\n");
    return;
  }
  const [index, count] = args.map(Number);
  if (!(count >= 1 && index >= 1 && index <= count)) {
    throw new Error("Usage: shard.mjs <index> <count> | --update <report.json>");
  }
  const files = readdirSync(E2E).filter((f) => f.endsWith(".spec.ts"));
  const timings = JSON.parse(readFileSync(TIMINGS, "utf8"));
  const shard = split(files, timings, count)[index - 1];
  console.log(shard.files.map((f) => `e2e/${f}`).join("\n"));
  console.error(`Shard ${index}/${count}: ${shard.files.length} files, about ${Math.round(shard.seconds)}s of tests`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
