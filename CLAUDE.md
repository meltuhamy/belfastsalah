# Working on this repo

## Always hand back an APK link

After pushing any change that affects the app, wait for the CI run on that
commit to finish and give back a link to the `app-debug.apk` artifact. Do this
without being asked, as the last step of the work.

The link is the artifact URL from the run for the commit that was just pushed:

```
https://github.com/meltuhamy/belfastsalah/actions/runs/<run_id>/artifacts/<artifact_id>
```

Find it with the GitHub MCP tools — `actions_list` with `list_workflow_runs`
for `ci.yml` filtered to the branch, then `list_workflow_run_artifacts` for
that run id. Direct calls to `api.github.com` are blocked in this environment;
only the MCP tools reach GitHub.

Notes:

- Always state the commit SHA the APK was built from, so it is obvious whether
  a build predates a given fix.
- If CI fails, say so and give the failing job rather than a link. Never hand
  back a link from an older green run as though it were current.
- The artifact cannot be attached directly to the conversation: the download
  redirects to `productionresultssa18.blob.core.windows.net`, which the egress
  policy blocks. A link is the only option.
- Downloading requires being signed in to GitHub; artifacts are not public
  even on a public repo.
- Skip this for changes that cannot affect the app, such as edits to README or
  to workflow files that are not part of the build.
- On master, CI runs inside `release.yml` rather than as `ci.yml` of its own.
  A merged change's signed builds are on its GitHub release.
- A draft pull request's pushes build the APK too: only iOS waits for ready
  (see "CI and pull requests").

## Releases

A merge to `master` that changes the app is released to testers by itself,
and to users when its GitHub pre-release is made a full release. RELEASING.md
has the steps. When working on the code:

- **Merging is shipping to testers**, so a pull request has to be finished
  when it merges.
- **Never write a version into a file**, and never create a tag or a release
  by hand. The `vX.Y.Z` tags are the only record: fastlane passes the version
  to Gradle (`-PversionCode`, `-PversionName`) and to xcodebuild
  (`MARKETING_VERSION`, `CURRENT_PROJECT_VERSION`), and the files say
  `0.0.0-dev` / `0.0.0` on purpose. Each run counts on from the highest `v*`
  tag.
- **Label the pull request** when a patch is wrong: `release:minor`,
  `release:major`, or `release:skip`. A release takes the biggest bump of all
  the pull requests in it. Docs, tests, CI and tooling are not released on
  their own - `isAppFile` in `scripts/release/version.mjs` - so they need no
  label.
- **A new build tool goes in `BUILD_DEV_DEPENDENCIES`** (`version.mjs`). An
  npm change counts as the app only if it reaches what the app ships or is
  built with, worked out from the lockfile, and Vite, its React plugin and
  Capacitor's CLI and platforms are devDependencies here. A Vite plugin or
  other build step left off that list would have its updates go unreleased.
- **Leave the build number alone**: major x 1,000,000 + minor x 1,000 +
  patch, the same on both stores. `version.test.mjs` pins why.
- **Check the dry run** on a pull request that changes the release
  machinery: `fastlane/`, `scripts/release/`, `release.yml`, the native build
  files. It builds signed apps carrying the next version, has Google Play
  and Apple validate them as they would an upload (Apple's findings from
  processing a build come by email, only after a real one), and releases
  nothing. Dependabot's pull requests get none, having no secrets. Try a
  change to `promote.yml` by running it from the branch with `dry_run`.
- **Promotion always runs from master.** `promote-on-release.yml` hands a
  released pre-release to `promote.yml` on master, so a fix to the promote
  lanes reaches releases made before it, and a dry run tries the same code.
  Only the newest release can ship, Google Play first. A release is a full
  release only once a store has it - the hand-over makes it a pre-release
  again while Promote runs - because `plan.mjs` drafts What's new from the
  last full release.
- **Change the release notes' format only in `scripts/release/notes.mjs`**:
  promotion reads "What's new" back from between its markers, and
  `notes.test.mjs` pins them.
- **Keep every store step idempotent** - ask the store first - so a failed job
  is fixed by re-running it.
- **Workflow conventions**: actions pinned to commit SHAs with the version in
  a comment, which Dependabot updates, and actionlint and zizmor pinned by
  image digest, which it does not; local actions as `uses: ./.github/...`
  (zizmor's self-repository audit, which wants `$/`, is off in
  `.github/zizmor.yml`); `permissions:` and `timeout-minutes` on every job;
  the Google Play values are secrets. CI's Workflows job runs actionlint and
  zizmor, so run both before pushing a workflow change.

## Testing

- `npm test` — vitest, unit tests in `src/`, and in `scripts/` for the release
  and web preview tooling
- `npm run test:e2e` — Playwright, real-browser tests in `e2e/`

Behaviour is covered end-to-end; vitest is for utility functions and data
correctness, not for screens. `e2e/support/app.ts` holds the shared driving
(complete setup, navigate, pick from a select, read the today card or month
table) so specs stay about behaviour.

`completeSetup` sets the app up through a link (Settings from a link,
below), not by tapping through setup, which `setup-page.spec.ts` covers, and
on the Light theme. A new install's Sea draws its sky and water with WebGL,
which headless Chrome runs on the CPU: when every spec drew it, four workers
starved each other. Specs about Sea ask for it (`{ theme: "skyV2" }`).

Two rules make the e2e assertions stable enough to hardcode:

- **Pin the clock** with `pinDate` before the first `goto`. The times on
  screen come from a fixed timetable, so an unpinned test is asserting against
  whatever today happens to be and goes stale overnight. Winter dates are
  easiest — the UK is on GMT, so the times on screen are the timetable's own
  strings and expectations can be read straight out of `src/prayer_data`.
- **Assert against the timetable**, not against what the app currently
  renders. Numbers in the specs were read out of the JSON.

Note `src/prayer_data` carries a 29 February row in every non-leap year,
duplicating the 28th. It is never rendered, because `getMonth` takes its day
count from the calendar rather than from the file — there is a test pinning
that.

Ionic renders form controls into shadow DOM, and jsdom does not realise it.
Anything about whether a tap actually reaches a control belongs in `e2e/`, not
in a vitest test — a jsdom test will happily pass against a control that
cannot be clicked at all. This has bitten the setup screen twice.

The app shows extra controls when the device's clock differs from the
timetable's, so both suites pin a timezone rather than inheriting the machine's:
`playwright.config.ts` sets `timezoneId: "Europe/London"`, and specs about that
behaviour override it with `test.use({ timezoneId })`. On the vitest side,
`npm run test:zones` runs the suite under six zones — run it after
touching anything date-related, because a suite that only passes in London is
how the original bug survived. It is one vitest run with a project per zone
(`TEST_ZONES` in `vite.config.ts`), so the zones share the workers. London
runs every file; the other five run only the files that read the local time,
`ZONE_TESTS` in `src/test/zoneTests.ts`. That list keeps itself honest:
`src/test/zoneWatch.ts`, in every run, watches Date's local getters, a Date
built from local parts and `Intl.DateTimeFormat` without a zone, and fails
any file that uses them without being listed - add it there. The Sky
theme's year-long contrast sweeps, about fifteen seconds a year that give
the same answer in any zone, are `src/lib/sky.year.*.test.ts`, one year
each, and skip themselves outside London.

CI splits `test:zones` three ways, and the browser tests three ways, by how
long each file takes (`scripts/ci/shard.mjs`, from `src/test/unitTimings.json`
and `e2e/timings.json`), not by the runners' own `--shard`, which put the
slow files together. A file the timings do not name counts as the median and
still runs; refresh them now and then with `--update` (the script says how).

In this sandbox Playwright's bundled browser version does not match the
preinstalled one, so run e2e with:

```bash
CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome npm run test:e2e
```

CI installs its own browser and needs no override. CI also runs the specs
against the built bundle (`vite build`, then `vite preview`) rather than the
dev server, four workers to a job; locally `npm run test:e2e`
keeps the dev server. So a spec must not reach into `/src/...` by module
path, which only the dev server serves: drive the app as a user or the
phone would (the debug link spec fires Capacitor's `appUrlOpen` through
`window.Capacitor.Plugins.App`).

## Previewing a chosen day

Every build can pin the clock, so the app and the home screen widgets show
one moment instead of the real time. It ships with the app. The only way in
is the existing debug menu, the same cheat code as the day card preview:
seven taps on the Version row in Settings, then a press
held for seven seconds. That choice is kept (`debugMode` in Preferences).
**Preview a day** then sets the moment. It offers 29 Ramadan 1448 just after
Maghrib and the eve of Eid al-Adha 1448 for the place that is open, and four
fixed moments for the announcements: London at 18:30 on 8 March 2027, London
just after Maghrib on 6 May and on 15 May 2027, and Istanbul just after
Maghrib on 8 March 2027. A fixed moment switches to its place. While a moment is
pinned, a line at the foot of every screen reads `Previewing Mon 8 Mar 2027
18:30`. Turning debug mode off stops using the pin. Reminders stay on the
real clock.

The same pin is the link `belfastsalah://debug/at`, and only while debug
mode is already on. Otherwise the link does nothing. `t` is the place's
wall time (`2027-03-08T18:30`), or an instant that already names its zone.
`loc` is `london`, `belfast` or `istanbul`. No `t` clears the pin.

Turn debug mode on first, then (adb hands its words to the phone's shell,
which would end the command at an unquoted `&`, so the link is quoted twice):

```bash
adb shell 'am start -a android.intent.action.VIEW -d "belfastsalah://debug/at?t=2027-03-08T18:30&loc=london"'
adb shell 'am start -a android.intent.action.VIEW -d "belfastsalah://debug/at?loc=london"'

xcrun simctl openurl booted "belfastsalah://debug/at?t=2027-03-08T18:30&loc=london"
xcrun simctl openurl booted "belfastsalah://debug/at?loc=london"
```

Widgets follow `previewAt` on the payload when it is there, and the system
clock when it is not. The app writes it only while debug mode is on.

## Widget tests (Android)

The home screen widgets are native (Kotlin, in `android/app/src/main/java/.../widget`)
and have three layers of tests of their own. None of them run in this sandbox —
Gradle cannot reach Google's Maven here — so CI is the only place they run.

1. **JVM, every push that changes Android** (`android/app/src/test`, the Android job in `ci.yml`).
   Robolectric with native graphics renders each widget the way a launcher
   does: `WidgetRenderer`'s RemoteViews, applied into real Views.
   - `WidgetRenderTest` — what each widget shows: the highlight, the countdown
     in each mode, city and date, the tile's text sizes, the no-times state.
   - `WidgetFitTest` — no text is cut off, at every size in
     `WidgetHarness.SIZES`, measured from real text layout. This is the check
     that matters most: clipping is the bug these widgets have actually had,
     and it never shows as an error. It found the one-column widget losing
     its Isha row on its first run.
   - `WidgetScreenshotTest` — Roborazzi images compared against the
     references in `android/app/src/test/screenshots`.
2. **Emulator, ready pull requests that change Android, and nightly** (`android/app/src/androidTest`,
   `android-device-tests.yml`). `HostedWidgetTest` is its own widget host,
   granted binding with `appwidget grantbind`: the system accepts all five
   widgets, binding runs the provider, a resize reaches
   `onAppWidgetOptionsChanged`, and saving the appearance screen redraws the
   widget. `LauncherPinTest` then has the emulator's launcher add the tile
   through its own dialog; it drives another app's UI, so it retries and a
   failure is only a warning.
3. `PayloadFixture` and `TextFit` in `android/app/src/sharedTest` are shared by
   both.

Things that will bite:

- **The renderer takes `nowMillis`.** Tests pin it; the app passes nothing and
  gets the real clock. The fixture's moments sit half a second before the
  minute, because Chronometer truncates and reads the clock when drawn — aim
  at the second exactly and the text, and every screenshot, flickers between
  runs.
- **The fixture is 15 January, not February.** The layouts carry February's
  times as sample text for the widget picker, so a test on that date can pass
  on placeholders the renderer never touched. The device tests likewise wait
  for text that is not in any layout before believing a widget was drawn.
- **Changing how a widget looks means new reference screenshots.** Push with
  `[record screenshots]` in the commit message (or run
  `record-widget-screenshots.yml` by hand): it re-records them on the CI
  runner and commits them back, and that commit's images are the review of
  the change. They have to come from the runner — another machine draws
  different pixels. CI skips the comparison on the commit that asks for it.
- **The timetable and one-row widgets grow with their box** (`WidgetGrowth`,
  MEL-370). Samsung One UI's cells are far taller than the 295 x 139 and
  292 x 79 the layouts were drawn for, and with fixed sizes the timetable had
  an empty band across it. Text and padding grow together, by the smaller of
  the box's gains across and down, so a layout that fits its design box fits
  any bigger one; the heading may follow the height a little further than the
  row. Padding the renderer grows is set in code (`spaceOut`), so a padding
  change in those two layouts has to be made there too. `WidgetHarness.SIZES`
  has One UI's sizes, measured off a Galaxy S20 FE.
- **A widget is drawn once per box its launcher reports** (`WidgetBoxes`,
  `WidgetRenderer.renderPlaced`), and the launcher picks as it turns or
  folds: from `OPTION_APPWIDGET_SIZES` on Android 12 and later, as a
  portrait/landscape pair before. Launchers work out the turned box even when
  the home screen never turns (the Pixel launcher's 4 x 1 is 396 x 117
  upright, 706 x 65 turned), so drawing once for the upright box clipped the
  turned one - the 4 x 2 lost its whole row - and drawing once for the
  smallest would cost Samsung its growth. Near-duplicate sizes fold together
  and at most four are drawn; the Sky pictures share one budget
  (`SkyPainter.MAX_PIXELS`), since they cross to the launcher in one
  transaction.
- **A box smaller than the design box lowers the font scale cap**
  (`WidgetGrowth.room`): the caps in `WidgetTextScale` were found in the
  design box. KISS gives every widget 375 x 83dp, and the turned Pixel 4 x 1
  is 65dp tall, not 79.
- **Every redraw logs the launcher's options** under the `PrayerWidget` tag
  (`WidgetSizeLog`), and a debuggable build keeps the last few and shows them
  at the bottom of the appearance screen as selectable text, for a tester to
  copy. A release build stores none. The sizes
  real launchers reported are in `WidgetBoxesTest` and `WidgetHarness`.
- **The Sky highlight is a solid block, white text on it**: darker than the
  sky, or lighter at night, where darker would not show
  (`WidgetConfig.accentDrawable`).
- **The date can be in two calendars** (MEL-394): the payload's `dates`,
  picked by each widget's Calendar choice. See "The Hijri date" - "On the
  widgets"; the tall widget lays it out differently from the wide one.
- **The emulator job builds `:app` only.** The root project's test APKs
  include Capacitor's own modules, and the Cordova plugins module does not
  assemble.

## iOS widgets

The iOS widgets follow the Android design: TypeScript decides everything
(`src/lib/widgetPayload.ts`), and the native side shows it. They are SwiftUI,
in a WidgetKit extension, `ios/App/PrayerWidgets`, which needs iOS 17; the app
itself still runs on 15.

- **Two widgets.** "Prayer times" for the home screen (small, medium, large)
  and "Next prayer" for the lock screen (rectangular, circular, inline).
  Their settings are App Intents (`PrayerWidgetIntents.swift`), which iOS
  shows as Edit Widget and stores per placed widget; each intent only builds
  a `WidgetSettings`. The app cannot open that sheet itself, so its settings
  screen shows a tip there instead of Android's "Widget appearance" row
  (`widgetSettingsRoute`).
- **The payload crosses an App Group**, `group.com.meltuhamy.londonsalah`
  (`ios/App/Shared/WidgetStore.swift`). `PrayerWidgetPlugin.swift` has the same
  JS name and `update` method as the Kotlin plugin, and `MainViewController`
  registers it - plugins inside the app are not in Capacitor's generated list.
  `SceneDelegate` is what creates that controller; the storyboard is not used.
  It once created Capacitor's own instead, so the plugin was never registered,
  the web layer's calls failed quietly, and every placed widget said "No
  times" - only the preview's real home screen showed it. `AppGroupTests`
  pins it now. The plugin and the extension log `PrayerWidget:` lines, and
  Debug builds print why a widget is empty under "No times".
  A simulator only grants entitlements to a signed app, so every simulator
  build that has to share data is signed ad hoc - `xcodebuild -xcconfig
  AdHocSigning.xcconfig`, from `ios/App` - never `CODE_SIGNING_ALLOWED=NO`.
- **No alarms.** WidgetKit draws a timeline of entries, one per prayer, from
  `PrayerTimeline`; the system ticks `Text(_, style: .timer)` in between.
  The minutes countdown has no live text style, so in that mode there is an
  entry a minute, capped per timeline.
- **The date can be in two calendars** (MEL-394), from the payload's
  `dates`: Edit Widget's Calendar, on both widgets, picks which
  (`WidgetSettings.calendar`, resolved against the payload's `hijriDates` in
  `PrayerTimeline`). See "The Hijri date" - "On the widgets".
- **The views take the family and colour scheme as parameters**
  (`PrayerWidgetContent`). Outside WidgetKit neither can be set through the
  environment, so a view that read them could only be tested one way.

Tests are `ios/App/PrayerWidgetsTests`, run on a simulator in ci.yml, and
like Android's they cannot run in this sandbox:

- `WidgetPayloadTests` and `PrayerTimelineTests` read
  `fixtures/widget-payload/*.json`, which `src/lib/widgetPayload.fixture.test.ts`
  writes with the real `buildWidgetPayload` and fails on when they are out of
  date (`UPDATE_FIXTURES=1 npx vitest run widgetPayload.fixture`). A change to
  the payload therefore reaches the Swift tests as a changed file. Both
  run again in three more zones in the same run: a subclass per zone at the
  foot of each file sets the zone in `setUp` (`useTimeZone`, Support.swift).
  A new test there runs in every zone by itself.
- `AppGroupTests` runs inside the app and checks it is entitled to the group.
- `WidgetFitTests` is `WidgetFitTest`'s counterpart: `fitProbe` records each
  text's given and natural width, at the Pro Max and SE sizes.
- `WidgetSnapshotTests` compares against `__Snapshots__`, recorded on the
  runner by `[record screenshots]` exactly as on Android. The countdown is
  held at the entry's own moment (`countdownFrozenAt`, which `WidgetFrame`
  sets; `Text(timerInterval:pauseTime:)`), never the real clock: a live timer
  reads the clock whenever it is drawn, and Sea's picture took long enough
  to paint that a snapshot came out a second short now and then.
- Everything uses 15 January; `PrayerEntry.sample` - the gallery and
  placeholder - uses 15 February.

The targets were added by `scripts/ios/add-widget-targets.rb`.

## CI and pull requests

`ci.yml` runs on every push, but the native tests only when they can tell
something (MEL-424): iOS - the slowest job by far - once there is something
to finish, and both phones' tests only when the pull request changes what
they read. Its Plan job decides, and says why in the run's summary.

- **A draft pull request gets the fast lane**: lint, typecheck, unit tests in
  every zone, the browser tests, and the APK, with Android's widget tests if
  the pull request changes anything they read. A few minutes.
- **What the native tests read** is `scripts/ci/touches.mjs`: `android/` or
  `ios/`, the payload and sky fixtures (`fixtures/`, which is how a
  TypeScript change to what the widgets are given reaches them), the
  packages, `capacitor.config.ts`, and the CI that runs them. It is the
  pull request's whole diff against its base, not the last push. A change
  to the widgets' TypeScript that does not change a fixture does not reach
  the native tests - which is why the fixture tests fail when a fixture is
  out of date.
- **iOS and the emulator tests** (`android-device-tests.yml`) run on a pull
  request that is ready for review and changes what they read. Marking a
  pull request ready, or labelling it, is not a push, so `ci.yml` also runs
  on those `pull_request` events, doing iOS alone.
- **Everything runs, whatever changed,** with the `ci:full` label, on
  `release/*`, on master (inside `release.yml`), and when run by hand. A
  push with no pull request yet, which has no base to compare, runs every
  test but iOS. The label is for a draft that wants the full check early,
  or a change the paths miss; labelling a draft runs iOS and Android's
  widget tests.
- **Open pull requests as drafts, and mark them ready when the work is
  done.** Ready means finished: iOS has to pass before a merge, and merging
  ships to testers.
- The iOS job starts its simulator booting before anything else
  (`scripts/ios/boot-simulator.sh start`, then `ready`): a fresh runner's
  first boot takes 4 to 9 minutes. It builds once, `build-for-testing`, and
  every test run after that is `test-without-building`.
- Nothing is required by branch protection, so a skipped job holds nothing up.

### Proof on a pull request

There are no preview screenshots from CI any more; they went with
`previews.yml` in MEL-424. An agent proves its own change: it runs the
verification skill (`.claude/skills/verify-london-prayer-times`, a link to
the copy in `.cursor/skills` that Cursor reads) and puts what it checked, and
its screenshots, on the pull request. GitHub has no API for uploading an
image into a comment, so screenshots are uploaded to the pull request's
Linear issue (`prepare_file_upload`) and linked from the description. The
web needs no images to be seen: every branch has its Cloudflare link (Web
previews, below). How the widgets look is reviewed through their committed
reference screenshots.

## Web previews

Every push of a branch puts the web app - the same bundle Capacitor ships -
on a private Cloudflare Pages project, `prayer-times`, at
`https://<branch>.prayer-times-aww.pages.dev`: a link per branch that always
shows its latest push, in under a minute. Cloudflare Access lets only the
owner in, on the main address and every branch's.

- **One command does it**, `npm run preview:deploy`
  (`scripts/preview/deploy.mjs`): `vite build` with the commit baked in
  (`-dirty` for uncommitted work), then `wrangler pages deploy`, which
  uploads only the files that changed. It prints the branch's link and some
  scenario links, and writes them to the run's summary in CI. wrangler is run
  through `npx` at a pinned version, not installed: it brings Cloudflare's
  whole local runtime, which no other job needs, so its install scripts are
  skipped.
- **CI's Web preview job** runs it beside the tests, not after them. It
  needs the repository secrets `CLOUDFLARE_API_TOKEN` (Account > Cloudflare
  Pages > Edit) and `CLOUDFLARE_ACCOUNT_ID`, and does nothing without them:
  Dependabot's and forks' pull requests, and master, whose CI `release.yml`
  calls without secrets.
- **Not from a Claude session, through the proxy.** The token can be a
  network secret on the cloud environment, which the proxy adds to every
  request to `api.cloudflare.com` - and that breaks wrangler's upload, which
  sends a short-lived upload token in the same `Authorization` header, so
  the proxy swaps it for the API token and Cloudflare refuses it
  ("Authorization failed", on `/pages/assets/check-missing`). Reading the
  project works; deploying does not.
- **Scenario links** open the app onto the day card preview
  (`/settings/debug/day-card?location=istanbul&theme=skyV2&at=...`). Pages
  serves the app for any path, so the link loads as it is, and sets the app
  up as it says (Settings from a link, below).

## Settings from a link

On a browser or install that has never been set up, a link that names a
place - `?location=london` on any path - skips setup and sets the app up
from the link (`setupFromLink`, `src/lib/scenarioLink.ts`): the defaults,
that place, and any other setting the link names by its own name in
`AppSettings`: `theme`, `asrMethod`, `timeFormat`, `hijriDates`,
`hijriCalendar`, `hijriDayStart`, `hijriAdjustment`, and `true`/`false` for
`notify`, `keepAwake`, `showTimesInDeviceZone` and `timeZoneNoticeSeen`
(true unless the link says otherwise, so a link opens on what it shows).
Each is checked against the values it can take, and anything else is
ignored. It is only ever a first setup: a link does not change settings
already made. The browser tests set the app up this way (`completeSetup`),
and `e2e/scenario-link.spec.ts` covers it.

## The once-a-second re-render

`App` dispatches a tick every second for the countdown, so every screen
re-renders that often — and `@ionic/react` re-assigns *every* prop to the
underlying custom element on *every* render, without comparing to the previous
value. Anything with a value that lives on the element between renders will be
clobbered about once a second.

That is why the reminder slider holds its in-flight value in
`PrayerReminderEditor` state while a drag is in progress: `ionChange` only fires on release, so
without it the knob was being yanked back to the stored value mid-drag. It is
also why `SetupPage` uses a functional state update. Bear it in mind before
adding another control that has to hold state while being interacted with.

## System text size

Text follows the phone's text size (MEL-105) through one number,
`--text-scale` on `<html>`, capped at 2: `src/lib/textScale.ts`.

- **Where it comes from.** iOS: Dynamic Type, read by measuring a probe in
  `-apple-system-body` against its 17px default. Android: `TextSizePlugin`'s
  font scale - MainActivity sets the WebView's `textZoom` to 100, because
  left alone it zoomed every font, px included, with no cap. The web: the
  browser's font size (`medium`). The e2e specs set that through Chrome's
  `Page.setFontSizes`, which is how `e2e/text-size.spec.ts` gets 2x.
- **What reads it.** The root font size is set inline from it, so rem grows,
  and the app's own px sizes are written `calc(Npx * var(--text-scale, 1))`.
  Inline because Android's WebView drops Ionic's `font:
  var(--ion-dynamic-font, ...)` rule, which left every rem at 16px. A new
  font size in px wants the same calc.
- **Layouts that cannot just grow measure whether they fit** (`useMeasured`)
  rather than switching at a scale: the day card's strip goes to two rows of
  three, the place and date leave the card for a centred line under it
  (measured against the widest countdown, "23h 59m", so the minute's tick
  cannot flip it, and against the widest date - the widest weekday and month
  in the formatter's own words, en-GB's "Sept" included - so the day cannot
  either, MEL-359), the month screen's table scrolls sideways. Measure content widths, which the
  layout chosen does not change, or it flips back and forth. Settings' selects
  put their label above their value from 1.3 (`useLargeText`, `text-large` on
  `<html>`). Toolbar titles never wrap (`PageTitle`): they grow to 28px,
  then shrink to the room the toolbar leaves, measured against a probe of
  the same words, and only then end in an ellipsis; "Prayer Times" broke
  over four lines at 2x on a 308dp phone. The toolbar's icons, the lantern
  and the cog, stop growing at 1.2x (`theme/text-size.css`).
- **Widgets have caps of their own**, the largest size at which nothing is
  cut off: `WidgetTextScale` on Android (written in dp, so the launcher does
  not scale them again; `WidgetFontScaleTest` runs the fit check at 2x) and
  `WidgetFamily.largestTypeSize` on iOS (`WidgetFitTests` up to
  accessibility5). A layout change that leaves less room fails those.

## Keep screen awake

The lantern beside the settings cog (`KeepAwakeButton`, MEL-356) keeps the
screen on while the app is open: `settings.keepAwake`, applied by
`useKeepAwake` in `App` through `KeepAwakePlugin` on both phones and the
Screen Wake Lock API on the web (`src/lib/keepAwake.ts`).

- **A tap says what happened, then settles.** The button opens into a pill
  reading "Screen always on" or "Screen normal", and after `SAY_MILLIS`
  folds to the lit lantern on its tinted circle, or the plain icon.
- **The pill floats.** Its slot in the toolbar is only ever the circle; the
  pill is pinned to the slot's right edge and opens leftwards over the title
  when there is not room, on a solid layer of the toolbar's own colour. So the
  title never moves or wraps, at any text size.
- **Animated with Motion** (`motion/react`, motion.dev), loaded lazily:
  `KeepAwakeMotion.tsx` is its own chunk, imported once the app is idle after
  its first paint or at the first touch, so Motion (about 33KB gzipped) is
  not in the main bundle. Until it arrives `KeepAwakeButton` draws the same
  pill without animation, and it holds all the state, so the swap changes
  nothing but the motion. Only the pill's width moves: the lantern is pinned
  to its right edge and the words are always laid out beside it, clipped by
  the pill. Motion's `layout` animation, which moves the children instead,
  was tried first and let the words sit on the lantern while the pill
  opened. The widths are measured, never guessed; animating CSS `max-width`
  to a round number spent the start of the curve on width nobody could see.
- **Transitions and keyframes are module constants**, so the once-a-second
  re-render hands Motion the same objects and nothing restarts.
- `e2e/keep-awake.spec.ts` samples every frame of the animation and fails if
  the lantern moves or the words reach it, checks reduce motion, the still
  pill with the chunk blocked, and the pill over the title at 2x text.
- **Screenshots and `pinDate` do not mix with Motion.** Playwright's clock
  moves `performance.now()` ahead of `document.timeline` after a reload, and
  Motion starts its opacity animations at `performance.now()`, so they sit
  at their first frame: the open pill shows no words. Phones are not
  affected. Take screenshots of the animation without pinning the clock; the
  specs read computed styles, which are right either way.

## Next 7 days and the month screen

Home has the day card and, under it, Next 7 days (`NextDaysCard`, MEL-363):
today and the six days after it, every column, with today always the first
row so it is on screen on the 31st as on the 1st. `src/lib/nextDays.ts` lays
out the days and the dividers before a new month ("January 2027" when the
year turns too), from the timetable's calendar date. The whole month is its
own screen, `/month` (`MonthPage`), behind the card's Month button, with a
48 x 48 round arrow either side of the month and year, the arrows crossing
years. That row is a second toolbar in the header (MEL-397), so it never
scrolls away and the table's header row sticks right under it; there is no
copy under the table any more. The month and year are native `<select>`s laid invisibly
over their own words (`MonthPicker`), so the phone's own picker opens and the
button is only as wide as its words; a wheel picker of our own came first and
was laggy. A Today button in the toolbar returns to the current month,
scrolls today's row into view and pulses it (`MonthPrayerTable__row--flash`).
Opening the screen does the same, once the page has slid in
(`useIonViewDidEnter`) - without resetting the month, so one chosen during
the slide stays. Choosing a month - the arrows, the selects, or the other
calendar while today is not on show - starts it at its top (MEL-407). The header is flat until the page scrolls, as on home.

- **Matching cards.** Every card has the day card's 24px corners and 16px
  side margins. Today, in both tables, is a faint wash of the accent with no
  outline and semibold times, not a solid bar - quieter than the design on
  purpose, as is the Month button (no fill). Ionic's md card greys its text, so these
  cards set `color` back to `--ion-text-color`, which the light palette leaves
  unset - hence the `#000` fallbacks.
- **Fit is measured.** Seven columns, a tighter seven, or each day as a
  block of six labelled times three across (two across if even that does not
  fit, as at 2x on 320pt): hidden probes hold the widest time and name in
  each layout's fonts, so the answer never depends on the layout chosen. The
  month screen keeps its sideways scroll; its scroller stops the header row
  sticking, so then `MonthPrayerTable` moves the header down with the page
  itself, keeping it under the month controls.
- **The month screen's calendar is its own** (MEL-397): a Gregorian / Hijri
  pill at the top right, remembered under its own Preferences key,
  `monthCalendar` (`src/lib/monthCalendar.ts`), and never written to
  `hijriDates`, so Home does not follow it. Until it is first used the
  screen opens on the calendar Show dates puts first. (MEL-392 made it the
  setting; MEL-397 took that back.) Switching while today is on show opens
  the other calendar on today's month and points at today, as the Today
  button does; otherwise each calendar keeps its own place. On an engine
  without Umm al-Qura there is no pill, and no second date anywhere on the
  screen.
- **A Hijri month is not a Gregorian one**, so `src/lib/monthView.ts` builds it
  from the timetable's own days: `hijriMonthSpan` in `hijri.ts` finds the
  Gregorian day its 1st falls on and how many days it has (29 or 30). It
  therefore spans two Gregorian months, and now and then three, with a
  separator where the Gregorian month turns - as the Gregorian month gets one
  where the Hijri month does. Each day's cell is the weekday, the day of the
  calendar on show, then the other calendar's day under it, the crescent
  always marking the Hijri one. The month select follows the pill.
- **Landscape** on a phone (short and wide, `HomePage.css`) puts the two
  cards side by side; a tablet keeps one centred column.
- e2e: `nextDaysRows` and `openMonth` in `e2e/support/app.ts`;
  `e2e/next-days.spec.ts` pins the 31st, `e2e/month-table.spec.ts` the month
  screen's own, and `e2e/hijri-month.spec.ts` the toggle and the Hijri
  months (Rajab 1448 runs from 10 December 2026 to 8 January 2027, across the
  Gregorian year).

## The day card

`PrayerDayCard` is one card, laid out like the home screen widget: the
countdown and where and when across the top, the day's six times along the
bottom with the next one on a frosted pane, and open sky in between. It is tall
on purpose - in the Sky theme the sun travels that space and the stars fill it.
The Sky theme's colours, sun position and highlight panes (`--sky-glass`) all
come from `skyProperties` in `src/lib/sky.ts`; the card squeezes the sun's arc
into the open band so it never sits on the countdown, while most widgets draw
sky.ts's arc as it is - the wide (Android) and medium (iOS) ones squeeze it
above their prayer row (`SunArc`, MEL-354). The stars are `StarField`: a new random scatter
(`src/lib/starfield.ts`) every time the card mounts, painted once into a canvas
and turned slowly about the middle of the card's top edge - made on mount, not
on render, or the once-a-second tick would reshuffle them. They sit at three
depths, each its own layer; tipping the phone (`tilt.ts`) moves each layer by a
different amount (`STAR_LAYERS`), written onto the elements and eased a
frame at a time by `createTiltEaser`, with a top speed - not by a CSS
transition, which every reading restarted at full speed. The tilt is measured
on which way is up (`upFor`), never on `beta`/`gamma` directly: those Euler
angles flip by up to 180 degrees as a phone passes upright, which threw the
stars across the card now and then (MEL-352). Springs, with overshoot, were
tried and taken out: plain easing felt better.
By day there is a faint lens flare (`LensFlare`): ghosts on the line from the
sun through the card's middle, which the tilt shifts a little, so the line drifts about
the sun. It fades with `--sky-sun-on`. The stars and the flare share one tilt
listener's logic, `useTilt`, which also asks iOS for the readings.

The sun is a bloom, never a disc (MEL-366): a white-hot core fading through
the sun's colour (`--sky-sun-core-bg`, a whole gradient from `sunCore` in
sky.ts) inside a wide, faint wash, screen-blended so it only brightens the
sky. During Duhr's and Asr's adhan moments, and no other, it gets turning rays
(`src/lib/sunRays.ts`): three layers of streaks, turned by CSS animations
whose strings never change, at a strength worked out from the clock each
second - in within six seconds with a swell, out over the moment's last
minute. Reduce motion stops the turning, not the rays.

The card's sun is strictly from Shuruq (`--sky-sun-on`, rising in over three
minutes) to ten minutes after Maghrib, though sky.ts's arc has it up 45
minutes either side; the widgets draw their sun at the same strength. Before Shuruq the card shows
first light instead: a warm glow on the horizon at the left, where the sun
will come up (`--sky-dawn`, `PrayerDayCard__dawn`).

Fajr has a moment of its own on the Sky card, the white thread of dawn in a
haze (`fajrThread` in sky.ts, designed in the "Fajr moments" canvas): a soft
band of pale light gathers on the horizon over the hour before Fajr, with a
soft line of light inside it for the last 25 minutes. As Fajr comes in the
line brightens once (`PrayerDayCard__fajr-line--arriving`, keyed on Fajr's
adhan moment), then breathes; between Fajr and Shuruq the light warms to
peach, drifts left and hands over to the dawn glow, and by Shuruq it has
gone. sky.ts writes whole `radial-gradient`s (`--sky-fajr-haze-bg`,
`--sky-fajr-line-bg`) since old iOS cannot mix colours in CSS. The line is a
blurred glow a few px tall, never a 1px stroke, which read as a cut across
the card. The widgets draw it too, still (see Sky widgets).

Two Ionic details to know, both handled in `PrayerDayCard.css`:

- **`ion-card` is a shadow host**, so `::before`/`::after` on it are never
  rendered; the sun and stars are real `<span>`s in a layer of their own.
- **Text inside a card needs its class doubled up** (`.PrayerDayCard .X`):
  Ionic styles it as `.card-content-md p`, which outweighs a single class of
  ours and flattens every line to the same size.

For five minutes after a prayer comes in its adhan is being called, and the
card says "It's time for Asr" with the adhan icon calling, then "Maghrib is
in …"; Asr stays highlighted, and the strip
stays on that prayer's day. `src/lib/adhanMoment.ts` decides, never for
Shuruq. It also covers the moment after a prayer's time when `next` is still
that prayer, before the app has fetched the one after - the card used to go
blank there - and a prayer's exact second, which the `prev`/`next` lookups
count as neither. The highlight is one pane behind the cells that glides from
column to column, and each new headline rises in as the old one drifts out
(`HeadlineSlot`); the outgoing copy has its test ids stripped. The countdown
rounds its seconds up, as a countdown does: rounded down, the last
part-second was "0s", which prints nothing, and the card said only "Fajr in"
(MEL-351).

`e2e/support/app.ts`'s `paintedHighlight` asks the page what is actually drawn
at the highlighted cell, via `elementFromPoint`, so a cell clipped by the
card's corners does not pass on its box alone.

The strip is a window six columns wide onto a row of one day, or overnight
two (`src/lib/prayerStrip.ts`, days fetched by `usePrayerStrip`). When Isha's
five minutes end the row slides one column left, so the evening's prayers move
over and the next day's Fajr comes in on the right, highlighted; it stays so
until Fajr. As Fajr comes in the row slides five more, back to the start of
the day, the highlight gliding with Fajr at the same pace, and the evening's
timeline line slides off with it, fading. When Fajr's moment ends the row
becomes that day alone - the same six in the same places - and is keyed by its
first day so it is redrawn where it stands rather than sliding. Only the six
on show carry `strip-cell`; the rest are `aria-hidden`. The timeline is
clipped at the card's edges rather than the strip's, so overnight the line
runs off the left edge. At large text sizes (two rows of three) the six on
show are laid out without sliding. There is no "Tomorrow" badge: overnight
the date is the reader's own, turning over at their midnight. The widgets
show the same six (MEL-373): `buildWidgetPayload` writes each night's strip
as a display row after the calendar days, from `stripCells` and
`stripOffset`, and the coming Fajr's `day` points at it, so the card is the
one source of where each prayer sits. The row's date is the card's too: the
evening's, and from the reader's midnight the new day's (`dateAfter`), at
which Android sets its redraw alarm (`nextRedrawAfter`) and iOS adds a
timeline entry.

## Full screen

The round glass button on the today card opens it over the whole screen
(MEL-444): `FullScreenCard.tsx`, whose CSS file holds that layout too.

- **It is a second `DayCard`** (`onClose` set), in a portal on `ion-app`, over
  the pages rather than one of them, so it works from Home and from the day
  card preview. The page behind is `inert`; its own card's sky stops being
  drawn (`covered`). `src/lib/fullScreenCard.ts` tells the rest of the app:
  `App` keeps the screen awake while it is open, never touching
  `settings.keepAwake`, and `HomePage` does not exit on Android's back
  until it has gone.
- **It opens the way the phone is held.** Only "Rotate to landscape" turns
  it (`src/lib/screenRotation.ts`; `ScreenRotationPlugin` on both phones,
  the Swift file added by `scripts/ios/add-screen-rotation-plugin.rb`), and
  closing gives the orientation back. The button is upright only, folds to
  its icon after five seconds, and is not there at all where the screen
  cannot be turned: iPads, big Android screens, split screen, Safari on
  iPhone and desktop browsers. So an iPhone's web preview never shows it.
- **Sizes are the design's**, at 393 x 852 and 852 x 393, placed from the safe
  areas. Read those as `--inset-*`, set on `.FullScreenCard`: `ion-card`
  sets `--ion-safe-area-left` and `-right` to 0 on itself, which put the
  times under the iPhone's cutout. The countdown shrinks to the room there is
  (`countdownFit`), and on its side the times are always one row.
- **Sea looks further up and less far down**: `fullScreenField` and
  `fullScreenSea` in `realSky.ts`, with a navy tint over the daytime sea
  that the words are judged through (`tintSea`). The shader is the same, so
  the widgets are not affected.
- **A turned screen outlives the page**: Android and the Swift plugin keep it
  when the system ends the app or reloads the web view, so `App` gives it,
  and the status bar, back when it starts.
- **A widget notice's tap closes it** (`closeFullScreen`, from `HomeLink`):
  the question it opens is on Home, behind.
- **`&fullscreen=true`** on a day card preview link opens it there, once.
- `e2e/full-screen.spec.ts` stands in for the wake lock and
  `screen.orientation.lock`. That a real phone turns with its rotation lock
  on can only be checked on one.

## The Hijri date

Home, the Hijri date screen and settings show a Hijri date beside the
Gregorian one (MEL-391). `src/lib/hijri.ts` decides it; nothing is
generated but Diyanet's few deltas.

- **The calendar is Umm al-Qura, live from `Intl`**: `formatToParts` on
  `en-GB-u-ca-islamic-umalqura`, in UTC, read as numbers. Chrome 24 and
  Safari 10 added it. A check, not a belief: `supportsHijri` reads a known
  date, 10 December 2026 = 1 Rajab 1448, because an engine can name the
  calendar and count the Gregorian one. Intl's month names are not used
  ("Dhuʻl-Qiʻdah", with "AH"): `HIJRI_MONTH_NAMES` has the designs' own
  ("Dhu al-Qaʿdah", "Shaʿban").
- **Diyanet's calendar is a sparse table of deltas against Umm al-Qura**:
  `{ "1448-06": -1 }` means Diyanet's Jumada II 1448 begins a day earlier.
  Diyanet's own month starts are in
  `scripts/timetables/data/diyanet-hijri.json`, read off its Dini Günler
  lists (the URLs are in MEL-391); `scripts/timetables/diyanet-hijri.mjs`
  checks each month is 29 or 30 days, diffs them against `Intl` and writes
  `src/lib/hijriDiyanetDeltas.ts`. Never edit either by hand: run the
  script, and `--check` (which `npm test` covers) fails when it is stale.
  Past 1457-11, and before 1443-06, there is no data and both calendars
  agree.
- **Istanbul is Diyanet's, London and Belfast are Umm al-Qura's**
  (`defaultHijriCalendar`), until a calendar is chosen on the Hijri date
  screen. Settings' ±2 days move the Gregorian day before either lookup
  (`hijriAdjustment`), as the designs' "+1 day" shows the next day's date.
- **The date turns at the place's Maghrib** (`hijriDay`): one of the
  timetable's days, read from the times already on hand in the app's state,
  in `timetableZoneFor` - never `UK_TIME_ZONE`, and never the display zone:
  shown in New York's, London's evening lost its turn from London's
  midnight to New York's. At midnight, chosen on the Hijri date screen,
  it does not turn at all. Only that day's own Maghrib counts, so one in the
  morning does not turn a second time. The Next 7 days card's rows and the
  month's never turn: they are the day's own, daytime date.
- **Announcements follow the place, not the calendar** (MEL-393,
  `src/lib/announcements.ts`). London and Belfast are sighting; Istanbul is
  calculated. At Maghrib on the 29th of Sha'ban, Ramadan and Dhu al-Qaʿdah a
  sighting place is asked once, until the next Maghrib. Yes or No stores one
  month-start delta (`hijriAnnouncements`, read by `hijri.ts` on top of
  Diyanet's own). The months on either side keep their starts, unless that
  would leave a month of 28 or 31 days: then the next start is carried along
  (`startOf`), or a Ramadan announced late would end after 28 days with no
  29th to ask on. The 29th is the one the reader sees, so Settings' ±days
  moves the question and the greetings with the date. No answer
  stores nothing, and the calendar's date stands. Undo returns to the
  question until that next Maghrib; after it, the answer is changed or
  cleared on the Hijri date screen, which drops a later answer that the
  change leaves impossible. Calculated places are never asked.
  From Maghrib on the eve until Maghrib on the day, every place shows
  Ramadan Mubarak or Eid Mubarak. A Yes that lands on that eve has Undo in
  place of the dismiss; otherwise the greeting is dismissed with ×. Eid
  al-Adha is 10 Dhu al-Hijjah, so the 29 Dhu al-Qaʿdah buttons name that
  date, and the greeting comes back on the eve of the 10th. Every one of
  these moments is the debug day preview's clock. Nothing of this shows on
  an engine without Umm al-Qura.
- **No Umm al-Qura, no Hijri date**: nothing on the day card, no divider on
  Next 7 days, no Hijri section in settings, and `/settings/hijri` redirects
  to settings (`e2e/hijri.spec.ts` stubs the engine to check it). Stored
  settings are kept, so the date appears if a WebView update adds it.

### On the widgets

Every timetable widget and the lock screen's Next prayer show the Hijri date
too (MEL-394), from text in the payload: no Hijri maths in Kotlin or Swift.

- **The payload's `dates`**, on each row of `days`, from payload version 6: the
  row's dates in both calendars as finished text in parts (`weekday` "Tue",
  `gregorian` "1 Dec", `gregorianYear` "2026", `hijri` "22 Jumada II",
  `hijriYear` "1448"), the first from the row's start and each after it from
  its `from`. A new
  stretch starts wherever either calendar turns while the row is on show:
  the place's Maghrib (`hijriDay`, as the day card), the place's midnight
  when set to turn then, a night row's Gregorian date at the reader's
  midnight. Android redraws at each (`nextRedrawAfter`) and iOS adds an
  entry. No Umm al-Qura, no `hijri` or `hijriYear`, and the widgets show
  the Gregorian date alone. A version 5 payload, which is still read, has no
  `dates`: its `dateLabel` ("Tue 1 Dec") is shown as it is.
- **Notices**, payload version 7 (MEL-393): `notices` is
  `[{ from, to, text, kind, link }]`, `kind` `ask` or `greeting`, decided
  entirely in `buildWidgetPayload`. While the app is asking, the Hijri
  date's line reads "Eid tomorrow? ›" (or "Ramadan tomorrow? ›", "Dhul Hijjah
  tomorrow? ›") on a frosted pill, and a tap opens Home. On Sky and Sea the
  words are white and the pill is the glass highlight; other palettes use
  their own highlight. A notice lasts until the next Maghrib, so on a pale
  daytime sky Android puts the darker block behind the white words, and iOS
  has the sky's black words on stronger glass. From Maghrib on the eve until Maghrib on the day the
  same line reads "Eid Mubarak" or "Ramadan Mubarak", with the crescent on the
  home screen. An ask is two notices, "tomorrow?" until the place's midnight
  and "today?" from it, as the card's title is: still saying "tomorrow" the
  next morning, a truthful Yes put Eid a day early. The
  line replaces the Hijri date on every widget that shows one — Android wide
  and tall, iOS small, medium and large, and the lock screen's rectangular
  and inline — whichever Calendar is chosen, Gregorian included. The
  one-row, the one-column and the tile show no date, so nothing changes
  there. An answer rewrites the payload without the ask. Android adds each
  `from` and `to` to `nextRedrawAfter`; iOS adds a timeline entry at each.
  A version 6 payload is still read, with no notices. The fit checks hold
  "Dhul Hijjah tomorrow? ›" to the same bar as the widest Hijri date.
- **The Calendar choice** is the widget's own: Match the app, Gregorian,
  Hijri (the default), Both - on Android's appearance screen
  (`WidgetCalendar`, hidden with no Hijri dates or no date) and in iOS's
  Edit Widget (`CalendarOption`, both intents). Match the app follows
  `hijriDates`, the payload's copy of Settings' Show dates; Both takes the
  app's order. With no Hijri text, Hijri shows the Gregorian date. Tests
  about the Gregorian date over a day choose Gregorian rather than lean on
  the default.
- **Show day and Show year**, both off by default, on Android's appearance
  screen (under Date, `WidgetConfig.showDay`/`showYear`) and the home screen
  widgets' Edit Widget: the weekday before the first line, whichever
  calendar it is in, and each calendar's year after its own date - "Thu 26
  Rajab 1447" over "15 Jan 2026" at most (`WidgetDates.lines` on both). The
  lock screen keeps the bare Hijri date. That much does not fit beside the
  countdown or the city, so the date gives way: Android lays the widget out
  in process and shrinks the date lines until the heading fits
  (`WidgetRenderer.fitDates`, only with a weekday or year on, down to 60%),
  and iOS's date lines are `shrinkable` (60%, the small widget 50%) with the
  countdown at a higher layout priority.
- **The tall widget gives the Hijri date a line of its own** (above the
  place when first, below when second): "London" and "30 Dhu al-Qaʿdah" do
  not fit its 138dp. That line costs its rows height, so with it the cap is
  `WidgetTextScale.TALL_TWO_DATES_CAP`, and the Sea horizon moves down
  (`seaHorizon`'s `extraDateLine`).
- **The lock screen** shows the Hijri date only, since its clock already
  says the Gregorian one: "Fajr 6:32 · 22 Jumada II" inline, beside the city
  on the rectangular one.
- The fit checks draw the widest dates - "Wed", "30 Sept", "30 Dhu
  al-Qaʿdah" - with the weekday and years, in each order
  (`PayloadFixture.forJan15Dates(widest = true)`, `Fixture.entry(widestHijri:)`).

Settings has a Hijri calendar section, between Prayer time settings and
Notifications: "Show dates" (Gregorian only, Gregorian first, Hijri first -
Gregorian first for an upgrade and a new install) and the Hijri date row,
which names today's date and its calendar. It is not on setup, which keeps
its answers local and starts on Gregorian first.

`HijriDatePage` (`/settings/hijri`) is today's date, in English and Arabic,
with −/+ to adjust it by up to two days, the calendar (only Diyanet and Umm
al-Qura), each answered month boundary (changed or cleared), and "New day
begins at".
The Arabic is `arabicHijriDate`: `٢٢ جمادى الآخرة ١٤٤٨`.

The day card measures its Hijri line with the MEL-359 probes, as wide as
"30 Dhu al-Qaʿdah 1448", and only when one is shown: beside the widest
countdown it does not fit on a 390pt phone, so there the place and dates go
under the card, while Gregorian only keeps the room it had.

Tests: `src/lib/hijri.test.ts` pins a dozen of Umm al-Qura's published
month starts, runs every month start in Diyanet's data through the app's own
lookup, runs the script's `--check`, and checks every month of three years
comes out 29 or 30 days. Run `npm run test:zones` after touching the date,
and the e2e suite with its clock pinned: the month starts and the Maghrib
turn in `e2e/hijri.spec.ts`.

Whether the phones' engines count Umm al-Qura at all is asked on real
systems: `UmmAlQuraDeviceTest` evaluates the same check in a system WebView
on the emulator (android-device-tests.yml, logged under `PrayerHijri`), and
`AppGroupTests.testTheJavaScriptEngineCountsUmmAlQura` in JavaScriptCore on
the simulator (ci.yml).

## Hidden test notification

Long-pressing the alarm icon on the Prayer Notifications row schedules a
notification a few seconds out, so the reminder path can be checked without waiting for a
prayer time. There is deliberately no visible affordance. `sendTestNotification`
in `src/lib/notifications.ts` uses id 9999, clear of the prayer reminders,
which use ids 0 up to `notificationLimit` in `src/lib/reminderSchedule.ts`
(181 on Android, 64 elsewhere). The test day's notifications use 9900 up;
a reschedule leaves every id from 9900 alone.

## Version and debug mode

Settings ends with a Version row (`VersionRow`, `src/components/DebugSettings.tsx`):
the store version and build, read back from the native app (`App.getInfo`;
the files say 0.0.0 on purpose), or "Web", and the short commit the bundle
was built from - `__APP_COMMIT__`, defined in `vite.config.ts` from
`git rev-parse` (`APP_COMMIT` overrides it).

- **Seven taps on it, then a press held for seven seconds, turns debug mode
  on** (`src/lib/debugUnlock.ts`, tested against a made-up clock). Nothing on
  screen gives it away until it has. A long press there must not select text
  or open a callout, hence `settings-list__version`.
- **Debug mode** (`src/lib/debugMode.ts`) is its own Preferences key, not a
  setting: nothing migrates or syncs it. It adds a Debug section at the foot
  of settings (`DebugSection`) - the place for any tool not meant for
  everyone; each is a screen under `/settings/debug` - and a row to turn it
  off.
- **Day card preview** (`/settings/debug/day-card`, `DayCardPreviewPage`):
  the day card for any place, theme and moment, on a clock of its own
  (`src/lib/previewClock.ts`): a time slider, a date, speeds up to a day in
  40 seconds, and for each prayer a jump to a minute before, two seconds
  before (to watch it come in) and a minute after its adhan moment. It
  changes nothing real: the card reads the chosen place and theme through
  `SettingsOverride` (useSettings.ts, read-only), the app paints the theme
  and moment through `themePreview.ts` while the screen is open (useTheme
  stays the only thing touching the palette), and reminders and widgets go on
  from the stored settings and the real clock. No global clock is patched.
  A link opens it onto a scenario on the web, debug mode or not:
  `/settings/debug/day-card?location=istanbul&theme=skyV2&at=2026-11-27T17:44&speed=0`
  (`at` is the place's wall clock, or any ISO instant; `speed` is preview
  seconds per second).
- e2e: `e2e/debug-mode.spec.ts`. Ionic keeps the home page, and its card,
  in the DOM behind the preview, so the spec tells the two cards apart.
- **Sun size** (MEL-405, a prototype): the preview's last controls, presets
  and a slider for each of Shuruq, Duhr, Asr and Maghrib. Unlike the rest of
  the screen it is saved, as `settings.sunSize`, so Home and the widgets draw
  it too; `?sun=<preset>` on a link shows a preset on the preview alone.
  The default is Huge at the horizon (`DEFAULT_SUN_SIZE`, 3x rising and
  setting, 2x through the day) with the 5-minute plunge
  (`DEFAULT_SUN_SINK`); Normal is the size it always was, and only it is
  left out of the payload (`isNormalSunSize`). The widget fixtures, both
  phones', carry the default, so the Sea references show the huge sun.
  `src/lib/sunSize.ts` eases between the prayers (`sunScaleAt`). It is
  Sea's alone: the Sky theme's sun, card and widgets, keeps its size. Sea
  scales the disc's
  angular radius (`sunRadiusFor`) and places it (`discElFor`) so that at
  every size its upper edge breaks the horizon the second Shuruq comes in
  and has gone the second Maghrib does - a big sun just rises and sets more
  slowly. The shader's glint and glare follow the radius, and the glare
  only shows as far as the disc is up, so nothing of the sun is left in the
  sky after Maghrib. The payload carries `sunSize` only when it is not 1 everywhere,
  and the widgets port the easing (`WidgetSunSize` on both phones) into
  Sea's `SkyMoment.sunRadius`. `e2e/sun-size.spec.ts`.
- **Sunset on Sea** (MEL-405, a prototype, `src/lib/sunSink.ts`): under the
  sun size, how the disc sets - kept wholly above the sea through the
  afternoon (`maghribLift`, growing as the square of the time from Duhr so
  the disc never goes back up), then sinking over the last 10 s to 5 min
  (default 5 min, plunge), smooth, steady, plunge or linger, gone the second Maghrib
  comes in. Saved as `settings.sunSink`; `?sink=60&ease=plunge` (or
  `sink=off`) on a link. With a sink set, Shuruq mirrors it (`shuruqRise`):
  the disc breaks the horizon on time and eases up over the same length -
  a quarter of the way in the first minute, half a smoothstep and half an
  ease-out - rather than leaping clear in the first minute, and keeps
  its lift until Duhr - given back any sooner it outpaced the sun near noon
  and a big disc crept back down. The widgets place the disc the same way
  (the payload's `sunSink`, written whenever the sink is on;
  `WidgetSunSink` and `RealSky.discElFor` on both phones, held to
  `fixtures/real-sky/sink.json`) and, since they cannot animate, are
  redrawn a minute at a time through the rise and the sink: Android's sky
  tick becomes an exact non-waking alarm then (`sunStepAfter`), and iOS
  adds an entry a minute (`sunStep(after:)`). Without them the huge disc
  had gone under a minute before Maghrib on the widgets while the card
  still showed it whole, and leapt clear at Shuruq.
- **The disc's arc is squeezed under a ceiling** (`ceilingFor`,
  `underCeiling`, every size): `SUN_CEILING` (0.75) of the card's sky, from
  the horizon to its top, so the sun's path is a function of the time and
  the card's size alone. Below a knee a couple of degrees over its radius
  the disc is where it always was, so Shuruq and Maghrib do not move; above
  it the arc is compressed towards the ceiling, never reaching it. The
  disc passes behind the words at noon on a phone, on purpose. Ceilings
  measured from the words came first - a hard cap that ran the disc flat
  and pinned it, then the lowest word's foot - and held the sun too low and
  jumped whenever the text changed. The sky is lit from the real sun, but
  its glow is centred on the squeezed disc (`glowEl`, the shader's `uGlow`,
  worked out at the sky's minute so the atmosphere still redraws once a
  minute): the sun moved down whole turned the morning sky to sunset, and
  left alone the glow was a second sun. The Sea widgets squeeze the same
  way, under `SUN_CEILING` of each box's own sky, horizon to top
  (`RealSky.inBox` on both phones, applied per box before either painter
  or the shader), and centre their glow on the disc likewise
  (`SkyMoment.squeeze`): a widget's sky is a few degrees to a few tens,
  so the true arc left it by mid-morning. `underCeiling` is ported, held
  to `fixtures/real-sky/ceiling.json`.
  On a link, `?ceiling=0.6` tries another share and `?squeeze=off` draws
  the true arc. The canvas writes the disc's height to `data-disc` every
  frame; `sun-glide.spec.ts` (real clock: a pinned one stops the frame
  loop) plays Duhr at ten minutes a second and fails on a step.
- **The disc is round on the card** (`sunLight` in the shader): its edge and
  glare are measured in the card's own degrees, laid straight by pixels, not
  as an angle in the sky, which the card draws 1/cos(height) wider than tall
  - a high disc came out squashed flat.

## Prayer reminders

Settings has one switch, Prayer Notifications (`notify`), and under it a
Notification Settings row (the adhan icon, `AdhanIcon`) that opens
`/settings/notifications`. From there each prayer has its own screen
(`/settings/notifications/prayer/<key>`, or `all` for every prayer at once)
and there is the test day (`/settings/notifications/test`).

- **`settings.reminders`** holds, per prayer, `{ on, offset, sound }`:
  `src/lib/prayerReminders.ts`. `offset` is minutes from the prayer, -30 to
  +30, so a reminder can come after its prayer. New installs get 5 minutes
  before on every prayer with the default sound. `migrateReminders` turns the
  old single `notifyMinutes` (and the first version's `notifySound` /
  `fajrSound`) into the same values on every prayer, so an upgrade changes
  nothing.
- **Both schedulers read it.** `buildReminderPayload` (Android) and
  `planReminders` (iOS) skip a prayer that is off, and decide by the
  reminder's time, not the prayer's - a reminder after a prayer that has just
  passed is still ahead. Both sort by time, since offsets can cross. The
  body is `reminderBody(offset)`: "In 10 minutes", "Prayer time now",
  "10 minutes ago".
- **Android never posts a reminder early, or twice.** A Xiaomi delivered
  exact alarms a minute or two early, and a reminder posted early was still
  ahead of the clock, so the next replan armed it again and it came a second
  time. A broadcast more than `EARLY_TOLERANCE_MILLIS` (5s) early is not
  posted and the reminder is armed again for its time; `PostedReminders`
  remembers the last few posted so a re-armed one is skipped
  (`ReminderAlarmsTest`).
- **`PrayerReminderEditor`** is the one editor, used on a prayer's screen and
  in the test day's sheet: switch, slider, and a sound list where tapping a
  row chooses it and only its speaker button plays it (`soundPreview.ts`).
  The slider's bubble says "+5" or "−5", since words do not fit in it, and
  the times line under it is a function of the offset so it follows a drag.
  A prayer's screen also has "Apply to all prayers", which copies its
  on/off, timing and sound to the other five after a confirmation.
  `onChange` gets only the field that was touched, never a whole reminder.
  That matters on "All prayers" (`remindersForAll`): a field the prayers
  differ on is passed in `mixed` and shows nothing chosen, so any choice
  there is written to all six, Fajr's own value included. Diffing a whole
  reminder against Fajr's used to drop exactly those choices.
- **The default sound** has no file, so the page cannot play it. The apps
  can: `PrayerReminders.playDefaultSound` plays Android's notification sound,
  and on iOS (`PrayerRemindersPlugin.swift`, the plugin's only methods there)
  the standard tone, since iOS will not play the user's chosen one. The web
  shows no speaker for it (`canPreview`). The Swift file was added to the
  target by `scripts/ios/add-reminders-plugin.rb`.
- **The test day** (`TestRemindersPage`, maths in `testDay.ts`) plays today's
  prayers in about 30 seconds on a timeline that is not to scale: six equal
  slots, the half hour either side of each prayer spread across most of its
  slot. Dragging, tapping or the arrow keys snap to a prayer, stopping 31
  minutes before it so all its reminders are still ahead. At a reminder it
  posts a real notification (`showPreviewNotification`; on the web it plays
  the sound in the page instead) and waits `SOUND_SECONDS` for the sound to
  end, since the app cannot hear when it does. Only the web, which has no
  notifications, shows a drawn stand-in (`test-day-banner`); on a phone a
  second banner would sit beside the real one. On Android it posts on the
  prayer's own channel, so it pops up or not exactly as that prayer's
  reminders will. The notification is posted at once, not scheduled
  (a schedule goes through Android's alarm manager and arrived after the
  day had stopped), permission and channels are readied when play is
  pressed (`preparePreviewNotifications`), and the wait is timed from when
  the post completes. Each one is removed from the notification centre when
  its wait ends, and all of them on leaving the screen; one still being
  posted then is taken down when it arrives. `tick` runs in the first
  render's closure, so it reads everything, today's times included, from
  `latest`. It times itself with `performance.now()`, so e2e specs that pin
  `Date` still play.

### Reminder sounds

- **The adhans are numbered, never named**, in the picker. Each is the opening takbir of a longer recording, cut to 30
  seconds or less, which is iOS's limit for a notification sound.
- **Each one ships three times**: `public/sounds/adhan-N.mp3` (played in the
  app), `android/app/src/main/res/raw/adhan_N.ogg` and
  `ios/App/App/Sounds/adhan-N.caf`. `reminderSound.test.ts` fails if one is
  missing. Adding one means all three files, a line in `REMINDER_SOUNDS` and
  `SOUND_SECONDS`, `ReminderSounds.ADHAN_COUNT`, and
  `ruby scripts/ios/add-reminder-sounds.rb`.
- **Android: one channel per prayer** (`ReminderChannels.kt`), named Fajr to
  Isha, so how each prayer appears - pop-up, vibration, lock screen - is the
  user's choice in Android's settings. The app does not model it: each
  prayer's screen has an Appearance row (`ReminderAppearanceRow`) that reads
  the channel's importance back and opens its settings page, and refreshes on
  resume. A channel's sound cannot change once it exists, so a prayer whose
  sound changes gets a new channel under a fresh id (`prayer-<key>-<n>`),
  created with the old one's settings, and the old one is deleted; which id
  is current, and its sound, is in the `reminder_channels` SharedPreferences.
  - **Reminders are banners by default** (`DEFAULT_IMPORTANCE`, high). A new
    install starts there. The first time on an upgrade, each prayer's channel
    is copied from the per-sound channel it used before (`default`, `silent`,
    `adhan-N`); one still at the level the app gave it (default, or low for
    silent) is raised to a banner, and anything the user set themselves is
    kept. Android cannot say which a level is, so the old default counts as
    unchosen. Then the per-sound channels are deleted, except `default`,
    which carries the "reminders stop here" prompt, the hidden test
    notification, and any reminder armed by an older version.
  - The payload carries `prayer` on each entry and `channels` (every
    prayer's sound, including ones that are off). `sound` is still there,
    only when not the default, for Android 7, which has no channels.
  - **Android 7 reads `sound` as a raw resource name**, `adhan_N` with an
    underscore (`androidSoundName`). iOS's `adhan-N.caf` finds nothing there,
    and the plugin quietly falls back to the default sound, so anything
    posted from JS picks the name by platform (`notificationSoundName`).
  - Every sync, and `PrayerReminders.ensureChannels({ sounds })` (the
    Appearance row, and the test day before each notification), brings the
    channels up to the current sounds.
  - `ReminderChannelsTest` pins the copying, the migration and the deletion.
- **iOS: the sound is a file name** at the root of the app bundle. Leaving
  `sound` out is silence, which is how every iOS reminder used to arrive;
  `"default"`, a name with no file, is the system sound.

## Theming

One setting, `theme`, with five values: `system`, `light`, `dark`, `sky`,
`skyV2` (shown as "Sea"). `skyV2` is a new install's default (`getDefaultSettings`); someone
who chose `sky` keeps it, and settings saved without a theme migrate to
`system`, which was the default when they were written, so an upgrade does
not change the look. There used to be a `maghrib`
("Dark after Maghrib"); Sky goes dark at Maghrib too, and `migrateSettings`
moves it there. `src/lib/theme.ts` decides; `useTheme` in `App.tsx` is the only
thing that touches the palette class, and it puts Ionic's `.ion-palette-dark`
on `<html>`.

`theme/variables.css` holds the app's own colours, which are *not* Ionic 8's
defaults, and it must be imported **before** `palettes/dark.class.css`. Both
land on `<html>` with equal specificity, so source order decides the winner;
the other way round leaves the light palette in force in dark mode, which
looks fine until you notice the striped rows in the month table are white.

Setup keeps its answers local until Done, so it reports the theme up to
`App` via `onThemePreview` — otherwise the picker looks dead on that screen.

### Sky

The Sky theme paints the countdown card as the sky for the moment, and tints
the rest of the app from it. `src/lib/sky.ts` decides everything and is pure:
ten colour points built from the day's own prayer times (the six prayers, plus
Fajr − 60, Shuruq + 90, Maghrib − 25 and Isha + 90), blended in OKLab. The
widgets will draw the same sky from it (MEL-336), so colours belong there and
nowhere else.

- **`useTheme` applies it**, as custom properties on `<html>` plus the
  `sky-theme` class, and only when the minute changes - not on the
  once-a-second tick. `theme/sky.css` re-points Ionic's palette at them and
  is imported after `dark.class.css`, at the same specificity as its most
  specific rule. Tints are computed in TypeScript because the oldest iOS the
  app runs on has no `color-mix()`.
- **Dark follows `maghrib`'s rule.** The tint changes all day, but the
  palette only flips at Maghrib and Shuruq, so the page's text colour is
  never caught between the two.
- **Text on the card is black or white, at full strength.** Any colour reads
  at 4.58:1 or better against one of the two. Where the sky turns from dark to
  light, a straight blend leaves the top of the card dark while its middle is
  already light, and no text colour reads against both. So `blend` bends the
  middle and horizon to cross over at the instant the top does. `sky.test.ts`
  checks every five minutes of a year, and every minute of the clock-change
  days. Do not fade the card's secondary lines in this theme: the contrast
  only holds at full opacity.
- **The tone is judged on the painted gradient** (`toneForSky`, MEL-371),
  sampled in sRGB the way CSS and the widget bitmaps paint it, not on the
  stops alone: sRGB's middle can be darker than either end, which left
  black text under AA on the dusky sky. One tone covers the whole card and
  every widget; `WidgetSky.kt` and `WidgetPayload.swift` port it with the
  widgets' 60% mid stop (the card's is 62%).
- **Setup has no times yet**, so `useTheme` stands London's day in for the
  preview.
- **The day bar runs midnight to midnight in the timetable's zone**
  (`timetableZoneFor`), so Istanbul's day starts at Istanbul's midnight.
- The sun and stars are a decorative layer inside the card, clipped on its
  own: the card itself keeps `overflow`/`contain` undone for the tail.

### Sky widgets

The widgets have a Sky palette too, drawn from the same module. The sky
changes all day but the payload is only written when the app runs, so this is
the one calculation the native side does itself:

- **The payload carries the inputs, not the answers**: each day's ten point
  times (`WidgetDay.sky`) and the ten points' colours (`skyColours`).
  `WidgetSky.kt` and the `WidgetSky` enum in `WidgetPayload.swift` are
  line-by-line ports of `skyAtTimes`/`skyAtDays`. A change to the blend in
  `sky.ts` has to be made in both.
- **`fixtures/widget-payload/sky-london-2026-01-15.json` holds them to it**:
  TypeScript writes over 500 samples of its own answer (every ten minutes for
  two days, every minute through dawn and into sunset), and `WidgetSkyTest`
  and `SkyTests` check the ports against them, a channel's rounding apart.
  Regenerate with `UPDATE_FIXTURES=1 npx vitest run widgetPayload.fixture`.
- **Android draws the sky as a bitmap** (`SkyPainter`) into an ImageView,
  `sky_background`, which every widget layout now has behind its content in
  a FrameLayout - RemoteViews cannot set a gradient at runtime. The picture
  is kept under about 470KB: a RemoteViews crosses processes in one binder
  transaction, which fails above about 1MB.
- **Android redraws a Sky widget every quarter hour** with a plain RTC
  alarm (`WidgetAlarms.scheduleSkyTick`), which does not wake the phone:
  while the screen is off it waits, so the sky costs nothing until someone
  could see it. The prayer boundary's exact alarm is separate and unchanged.
- **iOS gives a Sky timeline an entry every quarter hour**, each with its
  own `PrayerEntry.sky`. Sixty entries is about fifteen hours.
- **The sun is the card's bloom, and the card's lens flare is drawn still**
  on every home screen widget (`SkyPainter`, `SunBloom` and `LensFlare` in
  `PrayerWidgetView.swift`), on the line from the sun through the widget's
  middle, scaled by `clamp(min(w, h) / 200, 0.35, 1)`. The sun's diameter is
  12% of the shorter side, 26 to 40 (`sunDiameterDp`); the one-row and
  column widgets keep 20. No rays: those are the card's alone.
- On the sky, text is black or white at full strength and the next prayer's
  highlight is frosted glass, whatever highlight colour was chosen.
- **The light on the sky is ported too**: the sun's strength, the dawn glow
  and Fajr's thread (`skyLightAtTimes` in sky.ts, `SkyState.light` in
  `WidgetSky.kt` and `WidgetPayload.swift`), worked out from the same point
  times. The samples fixture carries `light` at every sample and both native
  sky tests check it. `SkyPainter` and `SkyBackground` draw it as still
  pictures - a widget cannot animate, so the card's breathing line is just
  a line there - with the haze shallower on short widgets. The screenshot
  tests have a Sky frame before Fajr and one before sunrise.

### Sea widgets

Sea follows the app's theme on the widgets too (MEL-377): the Sky palette
draws the real sky and its sea when the app is on `skyV2`.

- **The payload says which sky**: `skyStyle` is `sea` when the app is on
  `skyV2` and `sky` otherwise, and `place` carries the timetable's reference
  point. Both arrived in payload version 5; a version 4 payload - what a
  placed widget holds until the app is next opened - is still read, as Sky.
- **The default follows the app.** A widget no one has chosen colours for is
  Sky on Sea and the phone's colours otherwise (`WidgetConfig.defaultPalette`
  on Android, which the appearance screen starts on; iOS's "Match the app",
  `WidgetSettings.Palette.app`, the Background default, resolved per
  payload in `PrayerTimeline.build`). So a new install's widgets match the
  app, and no one else's change.
- **The model is ported, not re-invented**: `RealSky.kt` and `SeaSky.swift`
  port `src/lib/realSky.ts`, held to `fixtures/real-sky/*.json` by
  `WidgetRealSkyTest` and `SeaTests`; the text rule (APCA, `givenWay`,
  `chooseTone`, `giveNeeded`) is `SeaText` on both, held to
  `fixtures/real-sky/text.json` by `SeaTextTest` and `SeaTests`. A change to
  `realSky.ts` has to be made natively too, and those tests say so.
- **Android draws it with the card's own shader** (`SeaGl.kt`): the GLSL is
  generated into `android/app/src/main/assets/real-sky` by
  `scripts/widgets/real-sky-shaders.mjs` (`realSkyShader.test.ts` fails when
  it is stale), compiled in an offscreen EGL context when a widget redraws,
  and read back. Both passes are drawn once, the fades settled and the water
  still. About 800ms the first time in a cold process - the compile - and
  60-400ms a box after that on the emulator's software GPU. No GLES 3, or the
  JVM tests' stubbed GL, falls back to the CPU painter. `SeaGlWidgetTest`
  (a device test) checks the shader drew it, at five fixed moments.
- **iOS draws it with the same shader in Metal** (`SeaMetal.swift`): the
  fragment shader turned into MSL by text (`scripts/widgets/real-sky-metal.mjs`,
  written into `SeaShaderSource.swift` by the same script as the GLSL, and
  held to it by `realSkyShader.test.ts`). The whole shader goes into a C++
  struct, its uniforms members, and a compute kernel runs both passes; only
  `mod`, two-argument `atan`, `pow` of a negative base and texture rows
  differ, and those are spelled out there. It is compiled from source at
  run time (about 0.7s, once a process), so no build machine needs Metal's
  toolchain. Drawn at the screen's scale, disc and glare included, a few ms
  a picture; it matched WebGL to 1/255 on four moments. Then the painter's
  stars, the words' judgement and the view's lens flare, as on Android.
  **WidgetKit refuses a timeline whose archive is too big** ("too large
  timeline archive" in chronod's log: 10.2MB passed on the simulator, 11.0MB
  did not). Apple publishes no limit and another phone's could be lower, so
  the cap is 7MB, not the most that passed. Entries that show the same
  picture share one copy of it, so what counts is pictures, plus about 13KB
  an entry: a Sea timeline is cut where that passes the cap
  (`SeaPainter.entriesThatFit`) and reloads at its end. iOS allows a widget
  about 40 to 70 reloads a day and then stops answering, so on the minutes
  countdown, with its entry a minute, the sky is held from one quarter hour
  (or step of the sun) to the next. With a picture a minute a large widget
  reloaded every eight minutes and its countdown froze (MEL-419); now it is
  about 23 reloads a day, and fewer on the smaller ones, which
  `PrayerTimelineTests` pins. The archives are the `.chrono-timeline` files
  in the simulator's `SystemData/com.apple.chrono/timelines`. The picture
  cache keeps four: holding a whole timeline's took the extension past
  100MB.
- **Android's fallback, and iOS's, paint it on the CPU** (`SeaPainter.kt`,
  `SeaPainter` in `SeaSky.swift`): the same single scattering, dawn, shafaq
  and sea. Android's works it out at most 96 pixels wide and scales it up;
  iOS's draws every pixel at up to 2x (`maxPixels`), the atmosphere looked
  up from a grid of directions (`SkyTable`), its pixel loop SIMD with what
  is the same across a picture worked out once (`SeaLight`). Both add the
  card's bloom for the disc they do not draw, and the painter's stars over
  it (the GL and Metal pictures get the same stars: on the card they are a
  layer of their own, not the shader's).
- **Sea's lens flare is its own** (`SeaFlare.kt`, `SeaLensFlare` in
  `PrayerWidgetView.swift`), drawn after the words are judged, over the
  give-way: fewer, blurred ghosts sized from the widget, and on the GL and
  Metal pictures the disc's core again, solid white with a short soft
  edge that warms low down, above the horizon only. No glow about the sun: tried,
  it looked fake. The give-way darkens
  the whole sky, and left under it the disc was a flat grey. Sky's flare
  (`SkyPainter`, `LensFlare`) is unchanged.
- **One geometry**: degrees straight by pixels, as the shader maps the card,
  the card's 130 degrees across unless that would look more than 55 degrees
  up (`RealSky.degreesPerPixel`), as the one-column widget would - over the
  zenith and down the other side. The sea has a scale of its own down the
  picture (`RealSky.seaDegreesPerPixel`, the shader's `uSeaDegPx`, which the
  card sets to `uDegPx`): never more than 25 degrees down, about what the
  card shows. A tall widget's sea used to look nearly straight down - black
  water by day, and a seam where the view crossed the nadir - and capping
  the shared scale instead squeezed the sky to a white band. The painters
  and the shader must agree, or the fallback is a different sky.
- **On Sea the tall widget packs its rows at the foot** (`tallPackDp`, a top
  padding on `prayer_list`): six rows of 40dp, grown with the text, and the
  space left above them is two thirds sky, a third sea, so the horizon is
  no longer the rows' top there. Other palettes still spread the rows.
- **On Sea the iOS large widget is the day card** (`SeaLargeContent`): the
  six as two rows of three on the horizon, at 34% up, with open sky above
  for the sun. As a list over the sea, the sea took two thirds of it and
  the sun's path on the water ran down through every row. Other palettes
  keep the list.
- **The horizon is the top of the prayers' row**, or each layout's
  equivalent (`WidgetRenderer.seaHorizon`, `SeaPainter.horizon(for:)`): the
  timetable's grows with the box (WidgetGrowth), the one row's runs between
  names and times, the column's is behind its last row. A RemoteViews cannot
  be measured, so `SeaHorizonTest` holds each to the laid-out widget at every
  harness size; move a layout's row and that test says where to. It also
  holds the tall widget's packing on Sea, at the Pixel's and the Samsung's
  2 x 4.
- **The words are judged on the picture drawn** (`SeaText.settle`), in two
  groups - on the sky above the horizon and on the sea below it - in one
  colour, and the sky gives way behind each group with the shader's formula
  only as far as that group needs, up to `GIVE_CAP`. The prayers that are not
  next fade as the card's do on Sea, by `dimFor` of the weaker group's
  contrast (`Judgement.dim`, `SkyState.stripFade`), where every other
  palette fades them to the card's 0.6. The row on dark water
  is why there are two groups. On iOS the background and the words ask for
  the same cached picture (`SeaPainter.picture`), the words through
  `settledSky` with the widget's content margins added back.
- **Snapshots**: the Sky tests keep the painted sky (the Android fixture's
  plain payload; on iOS `Fixture.entry(painted: true)`), and Sea has its own
  frames - before Fajr, after Shuruq, midday, the red twilight and Isha -
  recorded on the runner with `[record screenshots]` as usual.

### Sea (Sky V2)

Sea - `skyV2` in settings and code, where it was first called Sky V2
(MEL-376, from the "Real sky" prototype of MEL-375) - is Sky everywhere
but the day card: the same tints and dark rule (`isSkyTheme`), and on the
card the real sky, drawn by a physical atmosphere - single scattering,
Rayleigh, Mie and ozone - lit by the real sun over the timetable's place
(`SKY_PLACES`), with a sea below the horizon.

- **`src/lib/realSky.ts` decides; the shader draws.** The sun's position,
  how it is kept to the timetable, the view's bearing, exposure, the dawn's
  and dusk's timing, the text-colour rule and the give-way mask are plain
  TypeScript; `realSkyShader.ts` is GLSL that only draws what it is told. The
  widgets will port realSky.ts (MEL-377), and are checked against
  `fixtures/real-sky/*.json`, written by `realSky.fixture.test.ts`
  (`UPDATE_FIXTURES=1 npx vitest run realSky.fixture`).
- **The sun is kept to the timetable.** Its height is the real one plus an
  offset that runs straight between anchors: -18 at Fajr, the disc's upper
  edge on the horizon at Shuruq and Maghrib, -17 at Isha (`shownSun`), with
  the night's ends from the neighbouring days (`useSkyTimes`). For Istanbul,
  whose Diyanet table uses those angles, the offset is under a degree. For
  London and Belfast in summer it reaches about 8: their twilight never gets
  to 18 degrees, so the sky is the timetable's night, not the sky's. At
  Shuruq the disc alone lifts clear of the line for the hour after
  (`shuruqLift`). The view turns so the sun stands over each prayer's dot at
  its time (`viewBearing`); only its direction changes, never its scale.
- **The horizon is measured**: the middle of the timeline's row, or the top
  of the times when two rows of three hide the timeline. The card writes it
  to `data-real-sky-horizon`. The dots' places across the card come from
  the strip's fixed grid (`stripColumns`), never from the dots: they slide
  with their row, and measured mid-slide as Fajr came in they swung the view
  about 100 degrees, the dawn from one side of the card to the other, for
  the rest of the moment. When a slide ends the card measures and judges
  its words again, where they have come to rest. The card writes its
  bearing to `data-real-sky-bearing`; `sky-v2.spec.ts` samples it through
  Fajr.
- **Text is two colours**: the words on the sky, and the strip on the sea
  (`data-real-sky-tone`, `data-real-sky-strip-tone`), judged from the pixels
  drawn, in **APCA** lightness contrast (`apca`, Lc, APCA's own luminance),
  not WCAG 2's ratio, which is known to be wrong on mid tones: it called for
  near-black on a midday sky that pale text reads far better on. Each group
  is first dark or light (`chooseTone`), each word against the worst 5% of
  the pixels under it as the sky will be once it has given way behind that
  colour (`givenWay`, at the strength the blurred mask has under the word,
  `maskUnder`) - judged on the raw sky, the sun's bloom beside the countdown
  ruled pale text out. Then a tint (`tintFor`): the background's hue, as
  light as dark text can be or as dark as pale text can be while still
  reaching Lc 64 with half the give-way (`TINT_GIVE`), saturated enough that
  deep text reads as navy, not black. Then the sky gives way behind each
  word only as much as that word needs (`giveNeeded`, the mask's strength
  per patch), and in one band behind the whole strip as much as its neediest
  word needs; so words with contrast to spare have no haze. Each word is held
  to its own target (`targetFor`): Lc 60, and APCA's Lc 45 for the large
  countdown. The give-way stops at `GIVE_CAP` and the halo at `HALO_CAP`:
  beside the sun a word can need everything, and at full strength the sky
  darkened to a heavy smudge behind the words; past the caps a word is left
  a little short. Only the sky's words get a halo; the strip never does. The
  card writes `data-real-sky-contrast` (the weakest word's Lc),
  `data-real-sky-weakest` and `data-real-sky-words` (every word's).
- **Drawn with three.js**, in the main bundle (`realSkyRenderer.ts` is the
  only module that imports three), so the sky is made as soon as the card
  mounts: a chunk loaded later left the card on the painted sky with the
  wrong text colour for a moment at every start. Until its words are judged
  the card keeps its place on the plain sky gradient with them hidden
  (`PrayerDayCard--real-sky-waiting`, at most `REAL_SKY_WAIT_MS`), and the
  phones' splash screen waits for that too (`src/lib/firstPaint.ts`,
  `HomePage`), at most `CARD_WAIT_MS`. Where WebGL 2 is missing or the
  shader will not build, the card shows the Sky theme's painted sky.
- **Nothing steps.** The atmosphere is drawn into one of two half-resolution
  render targets when `skyClock` moves on - once a minute, every five
  seconds around Fajr - and fades in over the last one (`SKY_FADE_MS`).
  Every frame the sun's disc and the view's bearing are worked out from the
  clock to the millisecond (`viewAt`), and each atmosphere frame is read
  panned by the difference between the bearing it was drawn at and the one
  now, so the sky turns smoothly between redraws. The give-way mask fades to
  each new one (`MASK_FADE_MS`), in step with the text's colour transition.
- **One frame loop** (RealSky.tsx) draws the water and any fade still under
  way, only while the card is on screen and the page visible. The water is
  drawn every frame the screen draws, slowing to 30, 15 and 8 if the page's
  frames come later than 50ms, and speeding up again after about five
  seconds on time (`nextWaterPace`); with reduce motion it is still, but
  fades still run. Late is a fixed gap on purpose: judged against the
  shortest gap seen, a phone moving its screen between 120 and 60 Hz looked
  late on every 60 Hz frame, and the water stopped for good. Where WebGL is
  drawn by the CPU (`renderer.software`: SwiftShader, llvmpipe - headless
  Chrome, so CI and this sandbox) it goes no faster than 15: every frame of
  water there is processor time the rest of the page needs, and at the
  screen's rate it starved the keep-awake pill's animation on CI. The day
  card preview shows the water's frames a second, its cap and the GPU's
  name (`data-water-fps`, `data-water-cap`, `data-gpu`).
- **The sea** is five trains of ripples, 20 m to about 1 m, which become
  a smooth sheen (roughness, for the glint) well before they are a pixel
  fine, over a slow swell of 18 to 50 m waves whose crests wander, so the
  light on the water is seen to roll in without a regular pattern. The
  noise's hash has no `sin()`: sin of a large number loses precision on a
  phone's GPU and the sea turned to repeating blocks. At night it reflects at
  least the card's night floor; reflecting the real night sky left it flat.
- **The text is judged on a small copy of a frame**, drawn off screen at the
  card's CSS size and read back with `readRenderTargetPixelsAsync`, so the
  minute's judging does not stall the GPU. A software GPU still logs "GPU
  stall due to ReadPixels"; a phone's does not stall.
- **The day card preview** hands the card its own clock (`clock`, read every
  frame) and, from a minute a second, `racing`: the atmosphere at a quarter
  resolution, no fades, the text judged at most twice a second.
- three counts vertices from an attribute named `position`: a full-screen
  triangle with any other name draws nothing, silently.
- **The once-a-second render** hands RealSky a new `now`; the frame loop and
  the rays' CSS animations do not restart. Halos are put back on words
  React redrew, each second.
- e2e: `e2e/sky-v2.spec.ts`. `playwright.config.ts` launches Chrome with
  `--enable-unsafe-swiftshader`, without which newer headless Chrome has no
  WebGL.

### Watching a day: `scripts/sky-capture/capture.mjs`

For reviewing a change to how the sky looks: for one place and date it
writes a one-minute time-lapse of the whole day, and for each prayer a still
a minute before, a clip from 2 s before to 7 s after in real time, and a
still a minute after its adhan moment. Playwright's clock, settings planted
rather than set up, ffmpeg for the videos; it starts Vite on 5174 unless
given `--base-url`. Output goes to `sky-capture/` (ignored) unless `--out`
says otherwise. In this sandbox, with `CHROMIUM_PATH` as for e2e, the
time-lapse takes about 15 minutes: software WebGL redraws the atmosphere
every frame.

## Prayer data

The files in `src/prayer_data/` are the single source of truth for which
years exist: `PrayerTimeData.ts` builds `prayerDataLoaders` from every
`<location>-<year>.json` there, so adding a year means adding its file and
nothing else. It used to be a hardcoded list that silently fell out of step
with the files, which meant London users were served the 2024 timetable
throughout 2025 and 2026.

London after 2026 has no files: `src/lib/londonCalculation.ts` calculates
it on the device with adhan-js's `CalculationMethod.LondonUnified()` at
Charing Cross, which reproduces the London Unified Prayer Timetable
([technical page](https://londonsalahtimes.com/technical/)) to the minute.
`getPrayerData` calculates any London year past the last file, so years
after 2076 work too.

- `londonCalculation.test.ts` pins the calculation to a hash of the 2027 to
  2076 files as they were at 03f7f53, the last commit that had them: all seven
  times, every day. It is what proves an adhan-js upgrade still matches.
- `node scripts/timetables/compare-london.mjs [from] [to]` is the loop for
  working on it: in about a second it diffs the calculation against those
  files (read back from git) and prints how many days each time differs on,
  with the first few. Run it after any change to the calculation.
- Do not re-import 2027 onwards with `lupt-to-utc-json.js`: a file for a year
  takes over from the calculation for that year.

### Istanbul

Istanbul has no files at all: `src/lib/istanbulCalculation.ts` calculates
every year with adhanfork's `CalculationMethod.Diyanet()` at 41.014, 28.972,
the reference point fitted to Diyanet's table (Turkey's Presidency of
Religious Affairs, namazvakitleri.diyanet.gov.tr, district 9541), which is
what Istanbul's mosques follow. `chooseYear` calculates every year for a
location with no files.

- **It is exact for 2026.** The method alone matches 2183 of the year's 2190
  times; the other 7, each within a second of the half minute, are listed in
  adhanfork's `src/Diyanet.ts`. Later years get the method alone (99.6% on
  days it was not fitted on, never more than a minute off) until their table
  is checked.
- **When Diyanet publishes a year** (it shows only the current calendar
  year), save its yearly table as
  `scripts/timetables/data/diyanet-istanbul-<year>.json`, in the 2026 file's
  shape, add it to adhanfork's fixture with any days it rounds the other way,
  release adhanfork, and extend `istanbulCalculation.test.ts`.
- **Times are Istanbul's**, `Europe/Istanbul`, UTC+3 with no clock changes;
  every place that reads the timetable's calendar uses `timetableZoneFor`,
  never `UK_TIME_ZONE`.
- **One Asr.** Diyanet publishes a single Asr, the earlier (shadow as long as
  the object), so `printedAsr` is the earlier, as for Belfast; the later is
  worked out from it and labelled adjusted (`createPrayerTimes`, MEL-429).
  Turkey is Hanafi; settings deliberately says nothing about madhab rather
  than label Diyanet's Asr "Shafi'i".

### Authority places: "Nearest to me"

Besides the three timetables, a location can be a place with its own local
authority's times: `<authority>:<key>`, such as `saudi:74` (Jeddah) or
`diyanet:9560` (Izmir). They come from `prayer-places`, vendored as
`vendor/prayer-places-<version>.tgz` next to adhanfork and released with it,
at the same version, by the same repo (`packages/prayer-places` in
`meltuhamy/adhanfork`; MEL-429). Its peer dependency names that exact
adhanfork, so update the two together. It has 2,368 places of 18
authorities: Turkey's Diyanet districts, Saudi Arabia's Umm al-Qura calendar,
Egypt, Morocco, Algeria, Tunisia, Indonesia, Pakistan (Banuri), Iran, the
Gulf states, Jordan and Palestine, Kazakhstan, the Maldives, Brunei, and
Albania. It also has 31 Kosovo towns (`kosovo:<GeoNames id>`) sharing the Islamic Community of
Kosovo's one yearly Takvim (a few towns a minute or two apart), 118 Bosnia and Herzegovina towns
(`bosnia:<GeoNames id>`) on the Islamic Community of Bosnia and Herzegovina's yearly vaktija (Sarajevo's table
plus whole minutes that change by month; 11 of the towns are in the Sandzak, in Serbia and Montenegro), 48 Bulgarian towns (`bulgaria:<GeoNames id>`) on the Chief Mufti's Office of Bulgaria's monthly times (Sofia's table moved by whole minutes all year), 19 Belgian places (`belgium:<GeoNames id>`) on the Executive of the Muslims of Belgium's yearly booklet (one table for Brussels, Antwerp and Charleroi, moved by whole minutes all year for the rest; its summer Fajr and Isha, eased by hand, come from the corrections), 20 Cypriot districts (`cyprus:<GeoNames id>`) on Diyanet's own tables (namazvakitleri.diyanet.gov.tr, from 23 Dec 2026), 292 Malaysian towns (`malaysia:<GeoNames
id>`), each in its JAKIM zone, every town of a zone sharing the zone's
published table (e-solat.gov.my), 55 Sri Lankan towns (`srilanka:<GeoNames id>`), each in its ACJU zone, every town of a zone sharing the zone's published table (acju.lk/prayer-times), 10 Singapore towns
(`singapore:<GeoNames id>`) sharing MUIS's one table (data.gov.sg), 9 Bahrain towns
(`bahrain:<GeoNames id>`) sharing the Bahrain ministry's one table (from the MyGov app), 147
Bangladeshi towns (`bangladesh:<GeoNames id>`) in the Islamic Foundation Bangladesh's 64 districts
(Hanafi Asr; its timetable is permanent, so every year is Official), 126 Uzbek towns (`uzbekistan:<GeoNames id>`) in the Muslim Board of
Uzbekistan's region tables (Hanafi Asr), and 344 Kerala towns (`kerala:<GeoNames id>`) in AzanTimes Kerala's
140 constituency tables (CC0 1.0, Shafi'i Asr). It also has 465 UK cities (`uk:<GeoNames id>`), 184
Pakistani towns beyond Jamia Banuri's places (`pakistan:<GeoNames id>`), and 3,105 mainland Indian
towns (`india:<GeoNames id>`), which have no authority: the UK's are calculated with the
Moonsighting Committee's method, and Pakistan's and mainland India's with the University of Islamic
Sciences, Karachi's (Hanafi Asr), shown as "Calculated" rather than "Official" (`isMethodOnly`).
Nigeria has no list of places: a phone on Nigeria's clock (`Africa/Lagos`) gets a place at its own point,
`nigeria:<latitude>,<longitude>` to two decimals (prayer-places' `pointPlaceAt`), named "Nigeria" and
calculated with the Muslim World League's method as Prayer Times Nigeria gives it (Shafi'i Asr, rounded
down), also "Calculated". It is found only through Current location and "Nearest to me", not the search.
Ethiopia likewise has no list of places: a phone on Ethiopia's clock (`Africa/Addis_Ababa`) gets
`ethiopia:<latitude>,<longitude>`, named "Ethiopia", calculated with the Muslim World League's method as the
Addis Ababa Majlis's own calculator sets it (Shafi'i Asr, nearest minute), also "Calculated".
Sudan likewise has no list of places: a phone on Sudan's clock (`Africa/Khartoum`) gets
`sudan:<latitude>,<longitude>`, named "Sudan", calculated with the Sudan Islamic Fiqh Academy's method
(Fajr 18°, Isha 18°, Shafi'i Asr, rounded down, Dhuhr +3), also "Calculated".
Iraq likewise has no list of places: a phone on Iraq's clock (`Asia/Baghdad`) gets
`iraq:<latitude>,<longitude>`, named "Iraq", calculated with the Sunni Endowment Diwan's method
(Fajr 18°, Isha 17°, Shafi'i Asr, nearest minute, Sunrise −1, Dhuhr +5, Asr +3, Maghrib +3), also "Calculated".
Lebanon likewise has no list of places: a phone on Lebanon's clock (`Asia/Beirut`) gets
`lebanon:<latitude>,<longitude>`, named "Lebanon", calculated with the method that fits the Beirut table Dar
al-Fatwa's Quran radio shows (Fajr 19.5°, Isha 17.5°, Shafi'i Asr, the sun 15 hours early, Maghrib +5), also
"Calculated".
Niger likewise has no list of places: a phone on Niger's clock (`Africa/Niamey`) gets
`niger:<latitude>,<longitude>`, named "Niger", calculated with the method of the Bureau of Islamic
Translations' (BUTIN) Niamey calendar (Fajr 18°, Isha 75 minutes after sunset, Shafi'i Asr, nearest minute),
also "Calculated".
Afghanistan likewise has no list of places: a phone on Afghanistan's clock (`Asia/Kabul`) gets
`afghanistan:<latitude>,<longitude>`, named "Afghanistan", calculated with the method nearest the Ministry of
Guidance, Hajj and Endowments' permanent Kabul table (Fajr and Isha 18°, Hanafi Asr, nearest minute, Fajr +1,
Dhuhr +1, Maghrib +4), also "Calculated". That table is uneven in itself (Asr stays 4:35 for 13 days), so
86% of its times are within a minute, not all. A new no-pack country with Hanafi Asr goes in
`LATER_ASR_AUTHORITIES`; `printedAsr.test.ts` checks it.

China likewise has no list of places and no national timetable: a phone on China's clocks (`Asia/Shanghai` or
`Asia/Urumqi`) gets `china:<latitude>,<longitude>`, named "China", calculated with the Muslim World League's 18°/17°,
Hanafi Asr and Dhuhr +5 (what the large apps and norislam.com use there), also "Calculated" and in
`LATER_ASR_AUTHORITIES`. Its extent meets Afghanistan's in the Wakhan corridor: the clock decides.

Syria likewise has no list of places: a phone on Syria's clock (`Asia/Damascus`) gets `syria:<latitude>,<longitude>`,
named "Syria", calculated with the method that fits the Ministry of Endowments' Masjidak region tables (18°/17°,
Shafi'i Asr worked out a day and a half early, Dhuhr +1, Maghrib +2), also "Calculated". Near Jordan, Turkey and
Lebanon a Syrian clock keeps Syria's point rather than a foreign place within 100 km.

Tanzania likewise has no list of places and no official timetable: a phone on Tanzania's clock
(`Africa/Dar_es_Salaam`) gets `tanzania:<latitude>,<longitude>`, named "Tanzania", calculated with the Muslim World
League's 18°/17° and Shafi'i Asr, also "Calculated". Kenya and Uganda share its UTC+3 but not its clock name.

Mali likewise has no list of places and no official timetable: a phone on Mali's clock (`Africa/Bamako`) gets
`mali:<latitude>,<longitude>`, named "Mali", calculated with the Muslim World League's 18°/17° and Shafi'i Asr, also
"Calculated". Two mosques' calendars use 15°/15°; the earlier 18° Fajr was chosen on purpose.

Senegal likewise has no list of places: a phone on Senegal's clock (`Africa/Dakar`) gets `senegal:<latitude>,<longitude>`,
named "Senegal", calculated with the method that fits CERFI's tables for 152 cities (Fajr 77 minutes before sunrise,
Isha 60 minutes after Maghrib, Shafi'i Asr, every time 1.3 minutes later), also "Calculated".

Russia has two point authorities and no list of places. A phone on Moscow time inside Tatarstan gets
`tatarstan:<latitude>,<longitude>`, named "Tatarstan", with DUM RT's method (Fajr 18°, Isha 15°, Hanafi Asr, so it is
in `LATER_ASR_AUTHORITIES`; 2 hours before sunrise and 1 h 30 after sunset when there is no 18° dawn). Anywhere else on a
Russian clock gets `russia:<latitude>,<longitude>`, named "Russia", with DUM RF's Moscow method (Shafi'i Asr). A phone
on Moscow time inside Dagestan gets `dagestan:<latitude>,<longitude>`, named "Dagestan", with the method that fits the
Dagestan muftiate's tables (Fajr 17.5°, Isha 15°, Shafi'i Asr). All "Calculated".

Somalia, Burkina Faso and Côte d'Ivoire likewise have no list of places and no official timetable: a phone on each
one's clock (`Africa/Mogadishu`, `Africa/Ouagadougou`, `Africa/Abidjan`) gets `somalia:`, `burkinafaso:` or
`cotedivoire:<latitude>,<longitude>`, calculated with the Muslim World League's 18°/17° and Shafi'i Asr. Guinea
(`Africa/Conakry`) gets `guinea:<latitude>,<longitude>` with a method fitted to its religious affairs office's 2026
Conakry Ramadan table (Fajr, sunrise, Maghrib and Isha within a minute; its Dhuhr and Asr are congregation times, so
start times are shown). All "Calculated".

Libya (`Africa/Tripoli`) gets `libya:<latitude>,<longitude>` with a method fitted to the Awqaf's 122 city tables:
Fajr at 18° in most of the country, at the true dawn (15°) where the nearest city's table moved it (Benghazi, Sabha
and most of the east and south). Azerbaijan (`Asia/Baku`) gets `azerbaijan:<latitude>,<longitude>` with the Caucasus
Muslims Board's method fitted to Baku's tables (Fajr 16°, Maghrib 3.5°, Isha 15°, Hanafi Asr). Tajikistan
(`Asia/Dushanbe`) gets `tajikistan:<latitude>,<longitude>` with the Muslim World League's 18°/17° and Hanafi Asr: its
Islamic Centre's table is a congregation schedule. All "Calculated"; Azerbaijan and Tajikistan print the later Asr.

Kyrgyzstan (`Asia/Bishkek`) gets `kyrgyzstan:<latitude>,<longitude>` with a method fitted to the muftiate's Bishkek
table (Fajr 18°, Isha 16°, Hanafi Asr, Maghrib 7 minutes after sunset), "Calculated", printing the later Asr.

Chad (`Africa/Ndjamena`), the Philippines (`Asia/Manila`), Sierra Leone (`Africa/Freetown`), Mauritania
(`Africa/Nouakchott`), the Gambia (`Africa/Banjul`) and Turkmenistan (`Asia/Ashgabat`) publish no timetable that could
be found: each gets `<country>:<latitude>,<longitude>` (`chad`, `philippines`, `sierraleone`, `mauritania`, `gambia`,
`turkmenistan`) with the Muslim World League's 18°/17°, "Calculated"; Turkmenistan prints the later (Hanafi) Asr.

France (`Europe/Paris`) has no shared national timetable: a phone there gets `france:<latitude>,<longitude>` with the
Muslim World League's 18°/17° (a seventh of the night where twilight lasts all night). The Lyon area gets
`lyon:<latitude>,<longitude>`, a method fitted to the shared calendar of the Rhône imams' theological council (CTIR).
Both "Calculated".

Italy (`Europe/Rome`) has no shared timetable either: a phone there gets `italy:<latitude>,<longitude>`, the Muslim
World League's 18°/17° that the Union of Islamic Communities of Italy (UCOII) gives, "Calculated".

Every other country and territory (201 of them, from Kenya to Canada) has a fallback until it is looked at: a phone
on one of its clocks gets `world-<cc>:<latitude>,<longitude>` (`world-ke` for Kenya), named for the country, with the
Muslim World League's 18°/17°, "Calculated" (`isMethodOnly`). That includes countries whose authority has places
but no point row (Serbia, Montenegro, Egypt, Turkey): their places win within 100 km, the fallback beyond.

The United States (`America/New_York`, `America/Chicago` and the country's other clocks) has no shared national or
area timetable: a phone there gets `unitedstates:<latitude>,<longitude>` with ISNA's method (Fajr and Isha 15°,
Shafi'i Asr, Dhuhr a minute after noon), "Calculated".

Palestine publishes no timetable that could be found: a phone on the West Bank's or Gaza's clock (`Asia/Hebron`,
`Asia/Gaza`) gets `palestine:<latitude>,<longitude>` with the Jordanian ministry's method, its horizon set by height
(hills, Jordan Valley, Gaza's coast), "Calculated". Within 20 km of Jerusalem it gets Jerusalem's own place
(`jordan:33`, the ministry's published table): a place on a clock the phone's country doesn't keep only stands for
its own town (`nearestPlaceTo`, BORDER_KM). A phone on Israel's clock (`Asia/Jerusalem`) is treated the same, as
`palestine:<latitude>,<longitude>`: the Islamic Council for Fatwa gives the Arab towns Jerusalem's times, which match
that method.

Germany has 150 cities (`germany:<Diyanet's city id>`, Berlin `germany:11002`) on the shared calendar of its mosque
associations (DITIB, IGMG and others), as published per city on namazvakitleri.diyanet.gov.tr: "Official" from
22 Dec 2026 to the end of 2027, the fitted method alone after that. Asr is the earlier one.

Yemen has six cities (`yemen:1` to `yemen:6`: Aden, Al Houta, Al Mukalla, Seiyun, Marib, Al Ghaydah), each with
its own method fitted to the Ministry of Endowments and Guidance's 2026 table (within a minute every day; the
tables themselves are all rights reserved, so none is shipped). Beyond 100 km of them, Sanaa included, a phone
on Yemen's clock (`Asia/Aden`) gets `yemen:<latitude>,<longitude>` with the nearest city's method. All of
Yemen is "Calculated".
Every covered country works the same way beyond 100 km of any of its places (Iran beyond its 31
provincial capitals, Kazakhstan's steppe, Albania's south, Shetland): a point place
`<authority>:<latitude>,<longitude>` (prayer-places' `pointPlaceAt`, `isPointPlace`) with the authority's
method alone, shown as "Calculated" (`isCalculatedPlace`), named for the country.
London's and Belfast's timetables cover their cities: inside the M25
(prayer-places' `insideM25`, the area London Salah Times says its timetable is
for) and within 10 km of Belfast's point, "Nearest to me" is the timetable
even where a calculated town is nearer (`nearbyPlace.ts`). Near a border, a
place in the phone's own country (by its time zone) within 20 km wins over a
nearer one across it (prayer-places' `BORDER_KM`): Woodlands is Singapore's,
not Johor Bahru's.

- **Chosen by "Nearest to me"** in the location picker (`nearbyPlace.ts`):
  the coarse location only, read when asked, and the nearest place within
  100 km. Farther than that, the picker says how far the nearest is and keeps
  what was chosen. The chosen place is listed in the picker while it is
  chosen.
- **Times are instants, not rows.** `AuthorityPrayerTimes` asks the library
  for the day in the place's own zone; there are no `src/prayer_data` files
  and no `PrayerDataRow`s, because east of UTC+5 Fajr falls on the UTC day
  before and a row of UTC clock strings cannot say so. A day is asked for at
  its midday in the place's own zone (`middayOn`, `shiftZonedDay` take the
  zone): UTC's midday is already the next day in New Zealand, Fiji or
  Kamchatka.
- **Exact where checked.** Each authority's method is in the library, and
  each year's corrections are in its pack, so the times are its printed table
  to the minute on the days the tables were read for (the library's
  `tools/verify.ts`); other days are the method alone. Egypt has no
  corrections: its survey authority does not allow its tables to be copied.
- **One printed Asr** everywhere but London (`printedAsr`: the later for
  `LATER_ASR_AUTHORITIES`, the earlier elsewhere). The other is that one moved
  by the day's gap between the two shadows (`createPrayerTimes`), shown as
  adjusted. Stored and linked Asrs are `earlier` and `later`; the `shafi` and
  `hanafi` of settings saved before MEL-429 are read as those
  (`asrMethodFrom`).
- **Turkey's districts behave like Istanbul** (`isTurkish`): Diyanet's Hijri
  calendar by default, and calculated month starts, no questions.
- `PrayerLocation` is the three timetable names plus `` `${string}:${string}` ``.
  Use `locationName`, `locationTimeZone` and `skyPlaceFor`, never a table
  indexed by location. `isKnownLocation` checks a stored or linked one;
  settings drop a place the installed library does not know.
- Links can name one: `?location=saudi:74`.

### The vendored adhan-js: `adhanfork`, and `prayer-places`

The calculation library is `adhanfork`, not the npm `adhan` package. It is
`vendor/adhanfork-<version>-fork.<n>.tgz`, built by the private repo
`meltuhamy/adhanfork` (renamed from `adhan-london`), a Turborepo workspace
whose `packages/adhanfork` is upstream adhan-js
`develop` plus the London Unified method (`SolarModel.Noon`, per-day
`fajrInterval`/`ishaInterval`, `methodDailyAdjustments`,
`CalculationMethod.LondonUnified()`), Diyanet's method for Istanbul
(`solarPositionHour`, `SolarEphemeris`, `CalculationMethod.Diyanet()`), the
settings other authorities' programs need (`authority-methods`: the iterated
and first-guess sun models, rounding down and per prayer, and others, all off
by default; prayer-places uses them), and that repo's own build plumbing.

The same repo's `packages/prayer-places` is released with it as
`vendor/prayer-places-<same version>.tgz` (see "Authority places" above).
Everything below holds for both files.

- **Never edit or rebuild the tarballs here.** Builds come only from that
  repo's Sync workflow (`london-sync.yml`), which rebases onto upstream, runs
  both packages' tests (including exact published-times fixtures for London
  and Istanbul, and prayer-places' checks) and releases both tarballs there. The lockfile's `integrity` is the
  release's sha512, so `npm ci` refuses anything else.
- **Dependabot does not see it** - `file:` dependencies are skipped. Updates
  are done by hand, now and then, as below.
- There is only ever one tarball of each in `vendor/`; history keeps the old
  ones.
- If upstream adhan-js ever ships both methods, go back to the npm package
  and archive `adhanfork`.

Updating it. The repo is private, so this needs a machine signed in to
GitHub as meltuhamy - from a cloud session, attach the user's Mac, which has
`gh` and a clone at `~/dev/adhan-london` (`LONDON.md` there explains it):

1. `gh workflow run london-sync.yml -R meltuhamy/adhanfork`, then
   `gh run watch` it. It does nothing if upstream `develop` has not moved and
   the last release is the branch's head (`-f force=true` rebuilds anyway). If it fails it opens an issue there
   and releases nothing; a rebase conflict is resolved by hand in the clone,
   `london-unified` pushed, and the workflow run again.
2. `gh release download v<version> -R meltuhamy/adhanfork` for the new
   `adhanfork-<version>.tgz` and `prayer-places-<version>.tgz`, and get them
   into this checkout. A cloud session cannot download them, but `npm pack`
   is reproducible: building the same commit (`npm ci --ignore-scripts`,
   `npx turbo run build`, `npm version --no-git-tag-version --workspaces
   <version>`, `npm pkg set --workspace prayer-places
   peerDependencies.adhanfork=<version>`, `npm pack --workspaces`) gives the
   same bytes, so tarballs made elsewhere are fine once their sha512s match
   the release's (`openssl dgst -sha512 -binary <file> | base64`).
3. Here: `git rm vendor/adhanfork-*.tgz vendor/prayer-places-*.tgz`, put the
   new files in `vendor/`, point `package.json` at them, `npm install
   --ignore-scripts`, and check the lockfile's `integrity` for
   `node_modules/adhanfork` and `node_modules/prayer-places` are those
   sha512s.
4. `node scripts/timetables/compare-london.mjs` must say 0 for every time,
   then `npm run test:zones` and the e2e suite. `londonCalculation.test.ts`
   and `istanbulCalculation.test.ts` are the checks that matter: they fail on
   any London day from 2027 to 2076, or any Istanbul time of Diyanet's
   tables, that moves.
5. Commit, push, and hand back the APK as usual. It is an app change for
   releases: `vendor/` and the lockfile's `adhanfork` and `prayer-places`
   entries all count.

The London files that remain are generated, so regenerate rather than
editing them by hand:

- **2026** comes from the official timetable,
  `node scripts/timetables/lupt-to-utc-json.js 2026 2026`, which downloads the
  .xlsx from londonsalahtimes.com/downloads into
  `scripts/timetables/data/lupt` (not committed). It only has a 12-hour
  sheet, which the script turns back into 24-hour times, and the script
  refuses a sheet that does not change its clocks on the real dates.
- **2022 to 2025** come from the CSVs in `scripts/timetables/data`, through
  `scripts/timetables/spreadsheet-to-utc-json.js`. 2025's sheet moves its
  clocks on 1 April and 28 October, not on the real dates, so that script
  converts each row with the offset the sheet itself is using, read off its
  own hour jumps. Converting with the calendar's offset left days each spring
  and autumn an hour out.

Every number the tests pin is read out of these files, so a re-import moves
them; 2026's official times differ from the old ones by a minute on most
days.
`prayerDataFiles.test.ts` fails on any day-to-day jump of more than half an
hour in any file, and `e2e/clock-change.spec.ts` checks the two 2026 changes
on screen.
