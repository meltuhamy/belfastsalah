#!/usr/bin/env node
/**
 * Writes the Sea shader's two GLSL strings, the same text the web card draws
 * with (src/lib/realSkyShader.ts), into the Android app's assets, where
 * SeaGl compiles them natively; and the fragment shader turned into Metal
 * (real-sky-metal.mjs) into the iOS widgets, where SeaMetal compiles it.
 *
 * They are generated rather than hand-copied: src/lib/realSkyShader.test.ts
 * fails when these files are out of date, so a change to the shader reaches
 * the widgets as a changed file.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { swiftSource } from "./real-sky-metal.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const source = readFileSync(resolve(root, "src/lib/realSkyShader.ts"), "utf8");

function literal(name) {
  const match = source.match(
    new RegExp(`export const ${name} = \`([\\s\\S]*?)\`;`)
  );
  if (!match) throw new Error(`realSkyShader.ts has no ${name}`);
  return match[1];
}

const out = resolve(root, "android/app/src/main/assets/real-sky");
mkdirSync(out, { recursive: true });
for (const [name, file] of [
  ["VERTEX_SHADER", "vertex.glsl"],
  ["FRAGMENT_SHADER", "fragment.glsl"],
]) {
  writeFileSync(resolve(out, file), literal(name));
}
console.log(`wrote ${out}`);

const swift = resolve(root, "ios/App/PrayerWidgets/SeaShaderSource.swift");
writeFileSync(swift, swiftSource(literal("FRAGMENT_SHADER")));
console.log(`wrote ${swift}`);
