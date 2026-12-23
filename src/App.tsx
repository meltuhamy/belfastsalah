import React, { useContext, useEffect, useRef, useState } from "react";
import { Route, useHistory } from "react-router-dom";
import { IonApp, IonRouterOutlet, IonToast } from "@ionic/react";
import { IonReactRouter } from "@ionic/react-router";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import { getDeviceTimeZone } from "./lib/timeZone";
import {
  formatClockTime,
  uses24Hour as resolveUses24Hour,
} from "./lib/timeFormat";
import { useDeviceUses24Hour } from "./lib/useTimeFormat";
import { locationTimeZone, timetableZoneFor } from "./lib/PrayerTimeData";
import HomePage from "./pages/HomePage";
import FollowLocation from "./components/FollowLocation";
import { takeFollowMove } from "./lib/followMove";
import PlacesPage from "./pages/PlacesPage";
import AddPlacePage from "./pages/AddPlacePage";
import PlaceMethodPage from "./pages/PlaceMethodPage";
import MonthPage from "./pages/MonthPage";
import SettingsPage from "./pages/SettingsPage";
import HijriDatePage from "./pages/HijriDatePage";
import NotificationSettingsPage from "./pages/NotificationSettingsPage";
import PrayerReminderPage from "./pages/PrayerReminderPage";
import TestRemindersPage from "./pages/TestRemindersPage";

/* Core CSS required for Ionic components to work properly */
import "@ionic/react/css/core.css";

/* Basic CSS for apps built with Ionic */
import "@ionic/react/css/normalize.css";
import "@ionic/react/css/structure.css";
import "@ionic/react/css/typography.css";

/* Optional CSS utils that can be commented out */
import "@ionic/react/css/padding.css";
import "@ionic/react/css/float-elements.css";
import "@ionic/react/css/text-alignment.css";
import "@ionic/react/css/text-transformation.css";
import "@ionic/react/css/flex-utils.css";
import "@ionic/react/css/display.css";

/* This app's own colours, which are not Ionic 8's defaults. */
import "./theme/variables.css";

/* Ionic's dark palette, applied by adding .ion-palette-dark to <html>. This
   used to be a hand-copied fork of Ionic's pre-8 dark theme.

   Imported after variables.css and not before: Ionic puts its mode class on
   <html>, so .ion-palette-dark and the :root block above land on the same
   element with equal specificity, and whichever comes last wins. The other
   order silently leaves the light palette in force in dark mode. */
import "@ionic/react/css/palettes/dark.class.css";
/* After the dark palette, which it overrides when the Sky theme is on. */
import "./theme/sky.css";
/* Labels that wrap rather than being cut off at a large text size. */
import "./theme/text-size.css";
import { useSettings } from "./lib/useSettings";
import { AppContext } from "./State";
import { usePrayerDay } from "./lib/usePrayerDay";
import { LocalNotificationSchema } from "@capacitor/local-notifications";
import { useInterval } from "./lib/useInterval";
import { createPrayerTimes, prayerToString } from "./lib/PrayerTimes";
import { useTheme } from "./lib/useTheme";
import { useKeepAwake } from "./lib/keepAwake";
import { Theme } from "./lib/theme";
import {
  addUpdateNotifyListener,
  clearAndSetNotifications,
  removeUpdateNotifyListener,
} from "./lib/notifications";
import {
  notificationLimit,
  planReminders,
  REMINDERS_ENDED_BODY,
  REMINDERS_ENDED_TITLE,
  reminderTitle,
} from "./lib/reminderSchedule";
import { syncAndroidReminders } from "./lib/nativeReminders";
import { iosSoundName } from "./lib/reminderSound";
import { prayerKey, reminderBody, soundForPrayer } from "./lib/prayerReminders";
import {
  addSaveListener,
  getDefaultSettings,
  removeSaveListener,
} from "./lib/settings";
import { refreshWidgets } from "./lib/widgets";
import {
  closeFullScreen,
  setStatusBarHidden,
  useFullScreenOpen,
} from "./lib/fullScreenCard";
import { releaseRotation } from "./lib/screenRotation";
import { useThemePreview } from "./lib/themePreview";
import { setupFromLink } from "./lib/scenarioLink";
import DayCardPreviewPage from "./pages/DayCardPreviewPage";
import DayPreviewPage from "./pages/DayPreviewPage";
import PlacesDebugPage from "./pages/PlacesDebugPage";
import FullPageSpinner from "./components/FullPageSpinner";
import { DebugDayPreviewHost } from "./components/DebugDayPreviewHost";
import SetupPage from "./pages/SetupPage";

import { setupIonicReact } from "@ionic/react";
setupIonicReact();

/** A widget notice's tap. `belfastsalah://home` opens Home, where the card is. */
const HomeLink: React.FC = () => {
  const history = useHistory();
  useEffect(() => {
    const open = (url: string) => {
      if (!url.startsWith("belfastsalah://home")) return;
      // The full screen card would hide what was tapped for.
      closeFullScreen();
      // Not a second Home on top of the one already open, for Back to undo.
      if (history.location.pathname !== "/") history.push("/");
    };
    const pending = CapacitorApp.addListener("appUrlOpen", (event) => open(event.url));
    if (typeof CapacitorApp.getLaunchUrl === "function") {
      void CapacitorApp.getLaunchUrl()
        .then((launch) => {
          if (launch?.url != null) open(launch.url);
        })
        .catch(() => {});
    }
    return () => {
      void pending.then((handle) => handle.remove()).catch(() => {});
    };
  }, [history]);
  return null;
};

const App: React.FC = () => {
  const [settings, setSettings, hydrated] = useSettings();
  // A link that names a place - a web preview's scenario link - opens on
  // what it shows on a browser that has never set the app up, rather than
  // on setup (scenarioLink.ts). Worked out once, from the link it opened on.
  const [linkSetup] = useState(() => setupFromLink(window.location.search));
  const settingUpFromLink = hydrated && settings == null && linkSetup != null;
  useEffect(() => {
    if (settingUpFromLink) void setSettings(linkSetup, { now: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingUpFromLink]);
  const { dispatch } = useContext(AppContext);
  const [{ next, today }] = usePrayerDay();
  const [showSettingsSavedToast, setShowSettingsSavedToast] = useState(false);
  const [showNotifyToast, setShowNotifyToast] =
    useState<Array<LocalNotificationSchema> | null>([]);

  // fire the ticker
  useInterval(() => {
    dispatch({ type: "setTick", payload: null });
  }, 1000);

  // One owner of the palette. Before setup completes there are no stored
  // settings to read, so the setup screen reports its choice up here rather
  // than applying it itself - two components toggling the class would fight.
  const [setupTheme, setSetupTheme] = useState<Theme>(
    getDefaultSettings().theme
  );
  // The day card preview, in debug mode, paints its own theme and moment
  // while it is open (themePreview.ts).
  const preview = useThemePreview();
  useTheme(
    preview?.theme ?? settings?.theme ?? setupTheme,
    preview != null ? preview.nextPrayer : next === null ? null : next.prayer,
    preview != null ? preview.today : today,
    preview?.timeZone ?? timetableZoneFor(settings?.location ?? null),
    preview?.now
  );

  // Every screen, not just home: the setting is about the app being open.
  // And always while the today card is full screen, whatever the setting.
  const fullScreen = useFullScreenOpen();
  useKeepAwake((settings?.keepAwake ?? false) || fullScreen);

  // The phone holds a turned screen, and iOS a hidden status bar, for longer
  // than the page lives: the system can end the app, or reload its page, with
  // the today card full screen. Nothing is full screen yet, so give them back.
  useEffect(() => {
    void releaseRotation();
    void setStatusBarHidden(false);
  }, []);

  const location = settings == null ? null : settings.location;
  const showTimesInDeviceZone =
    settings == null ? null : settings.showTimesInDeviceZone;
  const asrMethod = settings == null ? null : settings.asrMethod;
  const method = settings?.method ?? "official";
  const notificationsEnabled = settings == null ? null : settings.notify;
  const reminders = settings == null ? null : settings.reminders;
  // The effect below re-runs on a change of value, not of object identity.
  const remindersKey = reminders === null ? null : JSON.stringify(reminders);
  // The System setting resolved against the phone's own switch, kept current
  // by the native plugin. Everything that prints a clock time reads this.
  const timeFormat = settings == null ? null : settings.timeFormat;
  const deviceUses24Hour = useDeviceUses24Hour();
  const uses24Hour = resolveUses24Hour(
    timeFormat ?? "system",
    deviceUses24Hour
  );

  // The effect below closes over one render, but a follow-up can run after
  // settings have moved on. Read these at the start of each run.
  const reminderInputs = useRef({
    location,
    showTimesInDeviceZone,
    asrMethod,
    method,
    notificationsEnabled,
    reminders,
    timeFormat,
    uses24Hour,
  });
  reminderInputs.current = {
    location,
    showTimesInDeviceZone,
    asrMethod,
    method,
    notificationsEnabled,
    reminders,
    timeFormat,
    uses24Hour,
  };

  const remindersInFlight = useRef<Promise<void> | null>(null);
  // Silent flag for the one follow-up, or null when nothing is waiting.
  // A second run beside the first would cancel what the first just wrote.
  const reminderRerun = useRef<boolean | null>(null);

  async function applyReminders(silent: boolean) {
    const inputs = reminderInputs.current;
    if (
      inputs.location === null ||
      inputs.asrMethod === null ||
      inputs.notificationsEnabled === null ||
      inputs.reminders === null
    ) {
      return;
    }
    const prayerReminders = inputs.reminders;
    const prayerTimes = createPrayerTimes(inputs.location, inputs.asrMethod, inputs.method);

    const notificationZone = inputs.showTimesInDeviceZone
      ? getDeviceTimeZone()
      : locationTimeZone(inputs.location);

    // The real clock, not the debug day preview: pinning a moment must not
    // schedule reminders for it.
    const now = new Date();

    if (Capacitor.getPlatform() === "android") {
      // The plugin's batch runs out. Android writes years of reminders and
      // rearms two days at a time, including when these are turned off.
      await syncAndroidReminders(
        {
          notify: inputs.notificationsEnabled,
          reminders: prayerReminders,
          location: inputs.location,
          asrMethod: inputs.asrMethod,
          method: inputs.method,
          showTimesInDeviceZone: inputs.showTimesInDeviceZone === true,
          timeFormat: inputs.timeFormat ?? "system",
        },
        now,
        silent
      );
      return;
    }

    if (!inputs.notificationsEnabled) {
      // Scheduling is the only thing that ever cancelled, so turning
      // reminders off used to leave every already-scheduled one in place and
      // the phone kept buzzing for the next ten days. An empty list clears
      // what is pending and schedules nothing.
      await clearAndSetNotifications([], silent);
      return;
    }

    const slots = await planReminders(
      notificationLimit(Capacitor.getPlatform()),
      now,
      (from) => prayerTimes.getNext(from),
      (prayer) => {
        const reminder = prayerReminders[prayerKey(prayer)];
        return reminder.on ? { offset: reminder.offset } : null;
      }
    );
    const notificationsToSchedule: Array<LocalNotificationSchema> = slots.map(
      (slot) => {
        if (slot.prayer === null || slot.prayerTime === null) {
          return {
            // The pending batch ends here: about ten days on iOS, which will
            // not hold more than 64. Nothing refills it until the app is opened.
            title: REMINDERS_ENDED_TITLE,
            body: REMINDERS_ENDED_BODY,
            id: slot.id,
            schedule: { at: slot.at },
            sound: iosSoundName(soundForPrayer(null, prayerReminders)),
            actionTypeId: "",
            extra: null,
          };
        }
        return {
          // Must use the same clock the app shows, or the lock screen and
          // the app disagree about when the prayer is.
          title: reminderTitle(
            prayerToString(slot.prayer),
            // AM and PM stay in a notification, read on its own on the lock
            // screen, as in Android's titles (reminderPayload.ts).
            formatClockTime(
              slot.prayerTime,
              notificationZone,
              inputs.uses24Hour,
              { withPeriod: true }
            )
          ),
          body: reminderBody(slot.offset),
          id: slot.id,
          schedule: { at: slot.at },
          // iOS only: Android posts its own reminders (nativeReminders.ts).
          sound: iosSoundName(soundForPrayer(slot.prayer, prayerReminders)),
          actionTypeId: "",
          extra: null,
        };
      }
    );
    await clearAndSetNotifications(notificationsToSchedule, silent);
  }

  function scheduleReminders(silent: boolean) {
    if (remindersInFlight.current) {
      // Silent only if every request it stands for was: a settings change
      // queued behind a foreground event still gets its toast and may ask.
      reminderRerun.current = (reminderRerun.current ?? true) && silent;
      return;
    }
    remindersInFlight.current = (async () => {
      let silentRun = silent;
      try {
        do {
          reminderRerun.current = null;
          try {
            await applyReminders(silentRun);
          } catch (error) {
            console.warn("Could not schedule prayer reminders", error);
          }
          if (reminderRerun.current !== null) {
            silentRun = reminderRerun.current;
          }
        } while (reminderRerun.current !== null);
      } finally {
        remindersInFlight.current = null;
      }
    })();
  }

  useEffect(() => {
    if (
      location === null ||
      asrMethod === null ||
      notificationsEnabled === null ||
      remindersKey === null
    ) {
      return;
    }

    // A move made by following the phone reschedules silently.
    scheduleReminders(takeFollowMove());

    // `resume` fires for the same transition, so listening for both would
    // schedule twice. HomePage only handles the Android back button.
    const pendingHandle = CapacitorApp.addListener(
      "appStateChange",
      (state) => {
        if (!state.isActive) {
          return;
        }
        scheduleReminders(true);
      }
    );

    return () => {
      void pendingHandle.then((handle) => handle.remove());
    };
    // scheduleReminders reads the latest settings from reminderInputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    location,
    asrMethod,
    method,
    notificationsEnabled,
    remindersKey,
    showTimesInDeviceZone,
    timeFormat,
  ]);

  // The phone's own switch changing is a refresh the user did not ask for
  // here - it arrives when they come back from the system settings, or when
  // the native read lands just after launch - so it reschedules silently:
  // no toast and no permission prompt. Only System follows the switch.
  const deviceFormatSeen = useRef(false);
  useEffect(() => {
    if (!deviceFormatSeen.current) {
      deviceFormatSeen.current = true;
      return;
    }
    if (timeFormat === "system") {
      scheduleReminders(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deviceUses24Hour]);

  // Same dependencies as the reminder scheduling above: anything that changes
  // which times are shown changes what the widgets should say. The theme too:
  // the payload's skyStyle is whether they draw Sea (MEL-377). And the Hijri
  // settings: the payload carries each row's Hijri date, worked out from
  // them, and Show dates for "Match the app" (MEL-394). And the sun size
  // prototype and the sunset, which the payload carries (MEL-405): by value,
  // so saving the same ones again does not redraw them.
  const announcementsKey = JSON.stringify(settings?.hijriAnnouncements ?? null);
  const sunSizeKey = JSON.stringify(settings?.sunSize);
  const sunSinkKey = JSON.stringify(settings?.sunSink);
  useEffect(() => {
    refreshWidgets(settings, undefined, uses24Hour);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    location,
    asrMethod,
    method,
    showTimesInDeviceZone,
    timeFormat,
    uses24Hour,
    settings?.theme,
    settings?.hijriDates,
    settings?.hijriCalendar,
    settings?.hijriDayStart,
    settings?.hijriAdjustment,
    announcementsKey,
    sunSizeKey,
    sunSinkKey,
  ]);

  useEffect(() => {
    function handleSavedEvent() {
      setShowSettingsSavedToast(true);
    }
    addSaveListener(handleSavedEvent);
    return function cleanup() {
      removeSaveListener(handleSavedEvent);
    };
  });

  useEffect(() => {
    function handleNotifyUpdateEvent(
      notifications: Array<LocalNotificationSchema>
    ) {
      setShowNotifyToast(notifications);
    }
    addUpdateNotifyListener(handleNotifyUpdateEvent);
    return function cleanup() {
      removeUpdateNotifyListener(handleNotifyUpdateEvent);
    };
  });
  let contents = null;

  if (!hydrated || settingUpFromLink) {
    contents = <FullPageSpinner />;
  } else if (!settings) {
    contents = <SetupPage onThemePreview={setSetupTheme} />;
  } else {
    contents = (
      <IonReactRouter>
        <HomeLink />
        <FollowLocation />
        <IonRouterOutlet>
          <Route path="/" component={HomePage} exact={true} />
          <Route path="/month" component={MonthPage} exact={true} />
          <Route path="/settings" component={SettingsPage} exact={true} />
          <Route
            path="/settings/hijri"
            component={HijriDatePage}
            exact={true}
          />
          <Route
            path="/settings/debug/day-card"
            component={DayCardPreviewPage}
            exact={true}
          />
          <Route
            path="/settings/debug/day"
            component={DayPreviewPage}
            exact={true}
          />
          <Route
            path="/settings/debug/places"
            component={PlacesDebugPage}
            exact={true}
          />
          <Route path="/settings/places" component={PlacesPage} exact={true} />
          <Route path="/settings/places/add" component={AddPlacePage} exact={true} />
          <Route path="/settings/place/:id" component={PlaceMethodPage} exact={true} />
          <Route
            path="/settings/notifications"
            component={NotificationSettingsPage}
            exact={true}
          />
          <Route
            path="/settings/notifications/test"
            component={TestRemindersPage}
            exact={true}
          />
          <Route
            path="/settings/notifications/prayer/:prayer"
            component={PrayerReminderPage}
            exact={true}
          />
        </IonRouterOutlet>
      </IonReactRouter>
    );
  }

  return (
    <IonApp>
      {contents}
      <DebugDayPreviewHost />
      <IonToast
        isOpen={showSettingsSavedToast}
        onDidDismiss={() => setShowSettingsSavedToast(false)}
        message="Your settings have been saved"
        duration={1000}
      />
      <IonToast
        isOpen={showNotifyToast !== null && showNotifyToast.length > 0}
        onDidDismiss={() => setShowNotifyToast(null)}
        message={
          showNotifyToast !== null && showNotifyToast.length > 0
            ? "Notifications updated"
            : ""
        }
        duration={1000}
      />
    </IonApp>
  );
};

export default App;
