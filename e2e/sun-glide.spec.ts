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
  // Each frame's step against how long the frame took: CI's software GPU
  // draws few frames, and the sun moves on further between them.
  const frames = await disc.evaluate(
    (c) =>
      new Promise<Array<[number, number]>>((done) => {
        const values: Array<[number, number]> = [];
        const start = performance.now();
        const sample = (t: number) => {
          values.push([t, Number((c as HTMLElement).dataset.disc)]);
          if (t - start < 6000) requestAnimationFrame(sample);
          else done(values);
        };
        requestAnimationFrame(sample);
      })
  );
  expect(frames.length).toBeGreaterThanOrEqual(5);
  // The sun, and the ceiling's glide when a line of words changes width
  // ("Duhr was 59m ago" to "1h ago"), cover at most a few degrees a second
  // at this speed; a jump was two degrees in a frame of a tenth of a second.
  const over = frames
    .slice(1)
    .map(([t, v], i) => ({ step: Math.abs(v - frames[i][1]), allowed: 0.3 + 5 * ((t - frames[i][0]) / 1000) }))
    .filter(({ step, allowed }) => step > allowed);
  expect(over).toEqual([]);
});
