import React, { useLayoutEffect, useRef } from "react";
import { IonTitle } from "@ionic/react";

/**
 * A toolbar's title, always on one line.
 *
 * It follows the system text size (MEL-105) up to `.PageTitle`'s cap in
 * theme/text-size.css, then shrinks to the room the toolbar leaves it, and
 * only past `MIN_FIT` is it cut off with an ellipsis. At 2x on a narrow phone
 * a wrapping title broke mid-word over four lines ("Praye / r / Time / s")
 * and took a fifth of the screen.
 *
 * The probe is the same words at the capped size, never shrunk, so what is
 * measured does not change with the answer.
 */
const MIN_FIT = 0.6;

const PageTitle: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const box = useRef<HTMLSpanElement>(null);
  const probe = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const outer = box.current;
    const words = probe.current;
    if (outer == null || words == null) return;
    const update = () => {
      const room = outer.clientWidth;
      const natural = words.getBoundingClientRect().width;
      if (room === 0 || natural === 0) return;
      // A pixel short, and rounded down: shrunk to the exact width, text
      // rounding left it a pixel too wide and its ellipsis showed.
      const fit = Math.max(
        MIN_FIT,
        Math.min(1, Math.floor(((room - 1) / natural) * 1000) / 1000)
      );
      outer.style.setProperty("--page-title-fit", fit.toFixed(3));
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(outer);
    observer.observe(words);
    return () => observer.disconnect();
    // Once: the observer watches the probe, which resizes when the words
    // change. Keyed on `children`, a title built from parts is a new array
    // every render, and the once-a-second tick rebuilt the observer.
  }, []);

  return (
    <IonTitle>
      <span className="PageTitle" ref={box}>
        <span className="PageTitle__text">{children}</span>
        <span className="PageTitle__probe" ref={probe} aria-hidden="true">
          {children}
        </span>
      </span>
    </IonTitle>
  );
};

export default PageTitle;
