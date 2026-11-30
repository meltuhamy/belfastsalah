import React, { useEffect, useRef, useState } from "react";
import { IonContent, IonPage } from "@ionic/react";
import { RealSkyRenderer } from "../lib/realSkyRenderer";
import { SKY_PLACES, skyMoment, stripColumns } from "../lib/realSky";
import { usePrayerDay } from "../lib/usePrayerDay";
import { useSkyTimes } from "../lib/useSkyTimes";
import { useSettings } from "../lib/useSettings";
import { saveWidgetSnapshot } from "../lib/widgets";

/**
 * Draws the Sea sky as the widget will show it, and saves it as an image.
 *
 * The widget does not run WebGL: this page draws one frame at three times the
 * wide widget's size, and the native side crops that to the box it is in.
 * Proof of the architecture: one snapshot of one moment, no timeline.
 */
const WidgetSnapshotPage: React.FC = () => {
  const [{ today }] = usePrayerDay();
  const times = useSkyTimes(today);
  const [settings] = useSettings();
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<RealSkyRenderer | null>(null);
  const started = useRef(false);
  const [status, setStatus] = useState("Waiting for the day's times…");

  useEffect(() => {
    const el = canvas.current;
    if (el == null) return;
    const made = RealSkyRenderer.create(el);
    renderer.current = made;
    if (made == null) setStatus("This device could not draw the sky.");
    return () => {
      made?.dispose();
      renderer.current = null;
    };
  }, []);

  useEffect(() => {
    const r = renderer.current;
    if (r == null || times == null || settings?.location == null || started.current) return;
    started.current = true;
    const place = SKY_PLACES[settings.location];
    const now = Date.now();
    // The wide widget's box here, at twice its size.
    const width = 449;
    const cssHeight = 512;
    const moment = skyMoment(now, times, place, stripColumns(0, width, width));
    r.setQuality(1, 0);
    r.setMask(null);
    r.setScene({
      sun: moment.sun,
      bearing: moment.bearing,
      exposure: moment.exposure,
      fajrAge: moment.fajrAge,
      dusk: moment.dusk,
      horizon: cssHeight * 0.55,
    });
    r.setView({
      discEl: moment.sun.discEl,
      az: moment.sun.az,
      bearing: moment.bearing,
    });
    setStatus("Drawing the sky…");
    requestAnimationFrame(() => {
      requestAnimationFrame(async () => {
        const dataUrl = await r.captureFrame(6, 0);
        if (dataUrl == null) {
          setStatus("Could not draw the sky.");
          started.current = false;
          return;
        }
        try {
          await saveWidgetSnapshot(dataUrl);
          setStatus("Saved.");
        } catch (error) {
          console.warn("Could not save the widget snapshot", error);
          setStatus("Could not save the image.");
          started.current = false;
        }
      });
    });
  }, [times, settings]);

  return (
    <IonPage>
      <IonContent>
        <div style={{ padding: 16 }}>
          <p data-testid="widget-snapshot-status">{status}</p>
          <div style={{ width: 898, height: 512, overflow: "hidden" }}>
            <canvas ref={canvas} style={{ width: 898, height: 512 }} />
          </div>
        </div>
      </IonContent>
    </IonPage>
  );
};

export default WidgetSnapshotPage;
