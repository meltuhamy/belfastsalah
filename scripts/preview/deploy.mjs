#!/usr/bin/env node
/**
 * Builds the web app and uploads it to the private Cloudflare Pages project,
 * for a link to the app as it is right now: `npm run preview:deploy`.
 *
 * The same command runs in a Claude session, straight after a change, and in
 * CI's Web preview job on every push, so both give the same links. Each
 * branch has its own address, which always shows its latest deploy:
 * https://<branch>.prayer-times-aww.pages.dev. Cloudflare Access lets only
 * the owner in. Pages uploads only the files that changed since the last
 * deploy, so a deploy takes seconds.
 *
 * Needs CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN. In a Claude session
 * the token is a network secret the proxy adds to requests to
 * api.cloudflare.com, and wrangler only needs a stand-in:
 * CLOUDFLARE_API_TOKEN=proxy-injected.
 *
 * Options: --branch <name> (default: the git branch, or CI's), --skip-build.
 */

import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PROJECT = "prayer-times";
const HOST = "prayer-times-aww.pages.dev";
// Pinned, and run through npx rather than installed: wrangler brings
// Cloudflare's whole local runtime with it, which no other job needs.
const WRANGLER = "wrangler@4.162.0";

function git(...args) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();
}

/** Cloudflare's alias for a branch: lower case, anything else a dash, 28 characters at most. */
export function branchAlias(branch) {
  return branch
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 28)
    .replace(/-$/, "");
}

/** Links that open the app onto a scenario (DayCardPreviewPage reads them). */
export function scenarioLinks(base) {
  const preview = (query) => `${base}/settings/debug/day-card?${query}`;
  return [
    ["The app", `${base}/`],
    ["Day card preview, Istanbul now", preview("location=istanbul&theme=skyV2")],
    ["Istanbul, a minute before Maghrib on 27 Nov 2026", preview("location=istanbul&theme=skyV2&at=2026-11-27T17:44&speed=1")],
    ["London, Fajr coming in on 15 Jan 2026", preview("location=london&theme=skyV2&at=2026-01-15T06:19:50&speed=1")],
    ["Full screen, London, 8 minutes before Fajr", preview("location=london&theme=skyV2&at=2026-12-22T06:13&speed=1&fullscreen=true")],
    ["Full screen, London, 8 minutes before Duhr", preview("location=london&theme=skyV2&at=2026-12-22T11:56&speed=1&fullscreen=true")],
    ["Full screen, London, 3 minutes before Maghrib", preview("location=london&theme=skyV2&at=2026-12-22T15:54&speed=1&fullscreen=true")],
    ["Istanbul, the whole day in 40 seconds", preview("location=istanbul&theme=skyV2&at=2026-11-27T00:00&speed=2160")],
  ];
}

function main() {
  const args = process.argv.slice(2);
  const option = (name) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : undefined;
  };
  for (const name of ["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN"]) {
    if (!process.env[name]) {
      console.error(`${name} is not set; see the top of ${path.relative(ROOT, fileURLToPath(import.meta.url))}.`);
      process.exit(1);
    }
  }

  // `||`, not `??`: on a push GitHub sets GITHUB_HEAD_REF, but empty - it
  // names a pull request's branch - and that deployed with no branch at all.
  const branch =
    option("branch") || process.env.GITHUB_HEAD_REF || process.env.GITHUB_REF_NAME || git("branch", "--show-current");
  const sha = git("rev-parse", "HEAD");
  const dirty = git("status", "--porcelain").length > 0;
  const message = git("log", "-1", "--format=%s");
  // The Version row shows this: a build of uncommitted work says so.
  const commit = `${sha.slice(0, 7)}${dirty ? "-dirty" : ""}`;

  if (!args.includes("--skip-build")) {
    const built = spawnSync("npx", ["vite", "build"], {
      cwd: ROOT,
      stdio: ["ignore", "ignore", "inherit"],
      env: { ...process.env, APP_COMMIT: commit },
    });
    if (built.status !== 0) process.exit(built.status ?? 1);
  }

  const deployed = spawnSync(
    "npx",
    [
      "--yes", WRANGLER, "pages", "deploy", "build",
      "--project-name", PROJECT,
      "--branch", branch,
      "--commit-hash", sha,
      "--commit-message", dirty ? `${message} (with uncommitted changes)` : message,
      `--commit-dirty=${dirty}`,
    ],
    {
      cwd: ROOT,
      encoding: "utf8",
      env: { ...process.env, npm_config_ignore_scripts: "true", WRANGLER_SEND_METRICS: "false" },
    }
  );
  process.stderr.write(deployed.stderr ?? "");
  if (deployed.status !== 0) {
    process.stdout.write(deployed.stdout ?? "");
    process.exit(deployed.status ?? 1);
  }
  const unique = (deployed.stdout.match(/https:\/\/[a-z0-9-]+\.prayer-times-aww\.pages\.dev/) ?? [])[0];
  const base = branch === "master" ? `https://${HOST}` : `https://${branchAlias(branch)}.${HOST}`;

  const lines = [
    `Deployed ${commit} (${branch})`,
    `Branch link, always the latest: ${base}`,
    ...(unique ? [`This deploy only: ${unique}`] : []),
    "",
    ...scenarioLinks(base).map(([label, url]) => `${label}: ${url}`),
  ];
  console.log(lines.join("\n"));

  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      [
        `### Web preview of ${commit}`,
        "",
        `**[Open ${branch}](${base})** (signed in through Cloudflare Access)`,
        ...(unique ? [`This deploy only: ${unique}`] : []),
        "",
        ...scenarioLinks(base).map(([label, url]) => `- [${label}](${url})`),
        "",
      ].join("\n")
    );
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
