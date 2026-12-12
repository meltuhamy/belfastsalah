#!/usr/bin/env node
// Whether a pull request changes anything the native tests can see, so CI
// runs the Android widget tests, the emulator tests and iOS only when it does
// (MEL-424).
//
//   node scripts/ci/touches.mjs <pull request number>
//
// prints `android=true|false` and `ios=true|false`, the pull request's whole
// diff against its base, for $GITHUB_OUTPUT. A TypeScript change reaches the
// native tests only through what it writes - the payload fixtures, the
// generated shaders - so those are what count, along with the native
// projects, the packages that build them and the CI that runs them.

import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const SHARED = [
  // The payload and sky fixtures both phones' tests read, written by the
  // TypeScript (UPDATE_FIXTURES=1): a change to what the widgets are given.
  /^fixtures\//,
  // Capacitor and its plugins, the native projects' own dependencies.
  /^package(-lock)?\.json$/,
  /^capacitor\.config\./,
  /^\.nvmrc$/,
  // What runs the tests.
  /^\.github\/actions\//,
  /^\.github\/workflows\/ci\.yml$/,
  /^scripts\/ci\//,
];

export const PATHS = {
  android: [/^android\//, /^\.github\/workflows\/android-device-tests\.yml$/, ...SHARED],
  ios: [/^ios\//, /^scripts\/ios\//, ...SHARED],
};

/** Whether any of `files` is one `platform`'s tests depend on. */
export function touches(platform, files) {
  return files.some((file) => PATHS[platform].some((pattern) => pattern.test(file)));
}

/** Every file a pull request changes, renamed files under both names. */
function pullRequestFiles(number) {
  const repo = process.env.GITHUB_REPOSITORY;
  const files = [];
  // gh's --paginate can stop after the first page; the API's limit is 3000.
  for (let page = 1; page <= 30; page++) {
    const out = execFileSync(
      "gh",
      [
        "api",
        `repos/${repo}/pulls/${number}/files?per_page=100&page=${page}`,
        "--jq",
        ".[] | .filename, (.previous_filename // empty)",
      ],
      { encoding: "utf8" }
    );
    const names = out.split("\n").filter(Boolean);
    files.push(...names);
    if (names.length === 0) break;
  }
  return files;
}

function main([number]) {
  if (!/^\d+$/.test(number ?? "")) throw new Error("Usage: touches.mjs <pull request number>");
  const files = pullRequestFiles(number);
  for (const platform of Object.keys(PATHS)) {
    console.log(`${platform}=${touches(platform, files)}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
