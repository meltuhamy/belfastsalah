/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { execSync } from "node:child_process";
import { ZONE_TESTS } from "./src/test/zoneTests.ts";

/**
 * The commit this build is made from, short, for the Version row in
 * settings. APP_COMMIT wins where the checkout is not the commit wanted -
 * a pull request's merge commit, say - or to mark a build of uncommitted
 * work (scripts/preview/deploy.mjs).
 */
function commit(): string {
  const given = process.env.APP_COMMIT;
  // A full hash is shortened; anything else, such as "abc1234-dirty", is kept.
  if (given) return /^[0-9a-f]{40}$/.test(given) ? given.slice(0, 7) : given;
  try {
    return execSync("git rev-parse --short=7 HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "unknown";
  }
}

/**
 * The zones test:zones runs the suite in: the timetables' own, UTC, and
 * three far from them on either side. London runs every file; the others
 * only the files that read the local time (ZONE_TESTS, src/test/zoneTests.ts).
 */
const TEST_ZONES = [
  "Europe/London",
  "UTC",
  "Pacific/Auckland",
  "America/Los_Angeles",
  "Asia/Dubai",
  "Europe/Istanbul",
];

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_COMMIT__: JSON.stringify(commit()),
  },
  build: {
    // Capacitor copies from here into the native projects.
    outDir: "build",
    // The oldest engines the app is known to run on: Android System WebView
    // 101 (MEL-150) and Safari on iOS 15, the app's deployment target. Vite's
    // default is Chrome 111 / Safari 16.4, which lets through syntax those
    // ignore, such as `@media (width <= 375px)`. This lowers syntax only -
    // keeping to library methods they have is tsconfig's `lib`.
    target: ["chrome101", "safari15"],
  },
  server: {
    port: 3000,
  },
  test: {
    globals: true,
    // Per-file jsdom setup is the largest cost in the suite, and only the
    // files that render anything need a document. Those opt back in with
    // an `@vitest-environment jsdom` comment.
    environment: "node",
    setupFiles: "./src/setupTests.ts",
    // e2e/ is Playwright's; vitest would otherwise pick up its .spec.ts files.
    exclude: ["node_modules", "build", "e2e"],
    // Deliberately not pinned. The app reads and renders the timetable in its
    // own zone, so the suite has to pass wherever the machine happens to be -
    // run it under several with npm run test:zones.
    env: { TZ: process.env.TZ ?? "Europe/London" },
    // npm run test:zones: the whole suite once per zone, as one run, so the
    // zones share vitest's workers instead of queueing one after another.
    // A worker takes its zone from its project's TZ, which Node applies as
    // soon as it is set.
    ...(process.env.TEST_ZONES
      ? {
          projects: TEST_ZONES.map((zone) => ({
            extends: true,
            test: {
              name: zone,
              env: { TZ: zone },
              ...(zone === "Europe/London" ? {} : { include: [...ZONE_TESTS] }),
            },
          })),
        }
      : {}),
  },
});
