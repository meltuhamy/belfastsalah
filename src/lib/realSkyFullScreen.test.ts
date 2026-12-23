import {
  GLASS_BRIGHTNESS,
  SEA_TINT,
  SKY_LOOK,
  fullScreenField,
  fullScreenSea,
  luminancesUnder,
  seaTint,
  seaTintAt,
  tintSea,
} from "./realSky";
import { fullScreenFromLink } from "./fullScreenCard";

// What Sea does differently over the whole screen (MEL-444).

const white = (width: number, height: number) => ({
  width,
  height,
  data: new Uint8ClampedArray(width * height * 4).fill(255),
});

describe("the view, full screen", () => {
  // Past the zenith the sky would come down the other side.
  it.each([
    ["a phone upright", 393, 638],
    ["a phone on its side", 852, 250],
    ["a tablet upright", 768, 800],
    ["a tablet on its side", 1180, 600],
  ])("never looks far past straight up on %s", (_, width, sky) => {
    const field = fullScreenField(width, sky);
    expect((field / width) * sky).toBeLessThanOrEqual(97.5 + 1e-9);
    expect(field).toBeLessThanOrEqual(SKY_LOOK.fieldOfView);
  });

  it("is about 60 degrees across upright, and the card's own on its side", () => {
    expect(fullScreenField(393, 638)).toBeCloseTo(60, 0);
    expect(fullScreenField(852, 250)).toBe(SKY_LOOK.fieldOfView);
  });

  it("never looks more than 25 degrees down into the sea", () => {
    expect(fullScreenSea(0.153, 214) * 214).toBeCloseTo(25, 5);
    expect(fullScreenSea(0.01, 214)).toBe(0.01);
  });
});

describe("the sea's tint", () => {
  it("is only there while the sun is well up", () => {
    expect(seaTint(-10, false)).toBe(0);
    expect(seaTint(3, false)).toBe(0);
    expect(seaTint(30, false)).toBeCloseTo(0.38);
    expect(seaTint(30, true)).toBeCloseTo(0.3);
  });

  it("only thins on the way down", () => {
    for (const strength of [0, 0.05, 0.3, 0.38]) {
      let last = Infinity;
      for (let down = 0; down <= 1; down += 0.05) {
        const at = seaTintAt(strength, down);
        expect(at).toBeLessThanOrEqual(last);
        last = at;
      }
    }
  });

  it("darkens the pixels below the horizon and leaves the sky", () => {
    const pixels = tintSea(white(2, 10), 4, 0.38);
    const red = (y: number) => pixels.data[y * 2 * 4];
    expect(red(5)).toBe(255);
    expect(red(6)).toBeCloseTo(255 + (SEA_TINT[0] - 255) * 0.38, -1);
    expect(red(9)).toBeGreaterThan(red(6));
  });
});

it("judges words on the glass by what the glass leaves", () => {
  const box = { left: 0, top: 0, right: 4, bottom: 4 };
  const [plain] = luminancesUnder(white(4, 4), box, 0.16);
  const [glass] = luminancesUnder(white(4, 4), box, 0.16, GLASS_BRIGHTNESS);
  expect(glass).toBeLessThan(plain);
});

it("opens from a link only when it says so", () => {
  expect(fullScreenFromLink("?location=london&fullscreen=true")).toBe(true);
  expect(fullScreenFromLink("?fullscreen=false")).toBe(false);
  expect(fullScreenFromLink("")).toBe(false);
});
