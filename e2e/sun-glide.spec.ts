import { test, expect } from "@playwright/test";

// The disc on Sea is worked out every frame (MEL-405), so this spec keeps
// the real clock: Playwright's, which the others pin, stops the card's frame
// loop. The preview runs on a clock of its own, from the link, and a link
// that names a place sets a fresh browser up.

test("on Sea the disc glides through Duhr at speed, never jumping as the words change", async ({ page }) => {
  // Istanbul's Duhr on 25 February 2027 is 13:22. Ten minutes a second from
  // 13:19: the headline turns to "It's time for Duhr" and then to "Asr in",
  // and the countdown changes width with every digit. The disc's ceiling
  // under the words eases rather than following them.
  await page.goto(
    "/settings/debug/day-card?location=istanbul&theme=skyV2&at=2027-02-25T13:19&speed=600&sun=horizon-huge&sink=300&ease=plunge"
  );
  const disc = page.locator("[data-testid=day-card-preview-card] canvas[data-disc]");
  await expect(disc).toHaveCount(1, { timeout: 30_000 });
  const steps = await disc.evaluate(
    (c) =>
      new Promise<number[]>((done) => {
        const values: number[] = [];
        const start = performance.now();
        const sample = () => {
          values.push(Number((c as HTMLElement).dataset.disc));
          if (performance.now() - start < 4000) requestAnimationFrame(sample);
          else done(values.slice(1).map((v, i) => Math.abs(v - values[i])));
        };
        requestAnimationFrame(sample);
      })
  );
  expect(steps.length).toBeGreaterThan(10);
  // A frame here is a few seconds of the sun's, a fraction of a degree
  // even on CI's software GPU; a jump was two degrees at once.
  expect(Math.max(...steps)).toBeLessThan(0.75);
});
