import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { FRAGMENT_SHADER, VERTEX_SHADER } from "./realSkyShader";
// @ts-expect-error - a plain .mjs script, without types
import { swiftSource } from "../../scripts/widgets/real-sky-metal.mjs";

/**
 * The widgets compile these files natively - the GLSL on Android (SeaGl.kt),
 * the fragment shader turned into Metal on iOS (SeaMetal.swift); the web
 * draws with the strings themselves. Written by scripts/widgets/real-sky-shaders.mjs
 * - run it after changing either, or the widgets draw a sky the card does not.
 */
describe("the Sea shaders the widgets compile", () => {
  const assets = "android/app/src/main/assets/real-sky";

  it.each([
    ["vertex.glsl", VERTEX_SHADER],
    ["fragment.glsl", FRAGMENT_SHADER],
  ])("%s is the shader the web draws with", (file, source) => {
    expect(readFileSync(resolve(assets, file), "utf8")).toBe(source);
  });

  it("SeaShaderSource.swift is the fragment shader in Metal", () => {
    expect(
      readFileSync(resolve("ios/App/PrayerWidgets/SeaShaderSource.swift"), "utf8")
    ).toBe(swiftSource(FRAGMENT_SHADER));
  });
});
