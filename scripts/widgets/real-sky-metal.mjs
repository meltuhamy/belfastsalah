/**
 * The Sea shader in Metal, for the iOS widgets: the web card's GLSL
 * (src/lib/realSkyShader.ts) turned into MSL by text, so there is one shader
 * and iOS draws the sky Android and the card do.
 *
 * Metal is C++, so the fragment shader goes into a struct whole: its uniforms
 * and textures become members, its functions member functions, and they read
 * one another as they did in GLSL. A compute kernel fills the struct from a
 * flat float buffer, sets gl_FragCoord for its pixel, calls main() and writes
 * gl_FragColor. The rest is names (vec3 is float3), and the few functions
 * whose GLSL meaning Metal does not share:
 *
 * - mod: GLSL's floors, Metal's fmod truncates.
 * - atan(y, x): GLSL's two-argument atan is Metal's atan2.
 * - pow: undefined for a negative base in both, but WebGL and Android square
 *   one (pow(x, 2.0)), and the shader leans on it; Metal does not.
 * - texture2D: GL's rows run bottom-up, a Metal texture's top-down.
 *
 * The widget compiles it at run time (SeaMetal.swift): the build machines
 * need no Metal toolchain, and the compile is once a process.
 */

const TYPES = [
  [/\bvec2\b/g, "float2"],
  [/\bvec3\b/g, "float3"],
  [/\bvec4\b/g, "float4"],
  [/\bsampler2D\b/g, "texture2d<float>"],
];

const SIZE = { float: 1, vec2: 2, vec3: 3 };

/** Every uniform the kernel fills, in buffer order, with its float offset. */
export function uniformsOf(glsl) {
  const out = [];
  let offset = 0;
  for (const [, type, names] of glsl.matchAll(/^uniform (\w+) ([^;]+);/gm)) {
    if (type === "sampler2D") continue;
    const size = SIZE[type];
    if (!size) throw new Error(`no Metal layout for uniform type ${type}`);
    for (const name of names.split(",").map((n) => n.trim())) {
      out.push({ name, type, size, offset });
      offset += size;
    }
  }
  return out;
}

function texturesOf(glsl) {
  return [...glsl.matchAll(/^uniform sampler2D (\w+);/gm)].map((m) => m[1]);
}

const HELPERS = `#include <metal_stdlib>
using namespace metal;

/* GLSL's functions where Metal's differ (scripts/widgets/real-sky-metal.mjs). */
inline float mod(float x, float y) { return x - y * floor(x / y); }
inline float2 mod(float2 x, float y) { return x - y * floor(x / y); }
inline float3 mod(float3 x, float y) { return x - y * floor(x / y); }
inline float atan(float y, float x) { return atan2(y, x); }
inline float gpow(float x, float y) { return y == 2.0 ? x * x : pow(x, y); }
inline float2 gpow(float2 x, float2 y) { return float2(gpow(x.x, y.x), gpow(x.y, y.y)); }
inline float3 gpow(float3 x, float3 y) { return float3(gpow(x.x, y.x), gpow(x.y, y.y), gpow(x.z, y.z)); }
`;

/** The fragment shader as Metal source: helpers, constants, the struct and the kernel. */
export function toMetal(glsl) {
  const uniforms = uniformsOf(glsl);
  const textures = texturesOf(glsl);
  const defines = [];
  const constants = [];
  const body = [];
  for (const line of glsl.split("\n")) {
    if (/^precision /.test(line) || /^uniform /.test(line)) continue;
    if (/^#define /.test(line)) defines.push(line);
    else if (/^const /.test(line)) constants.push(line.replace(/^const /, "constant "));
    else body.push(line);
  }
  let code = [...defines, ...constants, "", "struct SeaShader {",
    ...uniforms.map((u) => `  ${u.type} ${u.name};`),
    ...textures.map((t) => `  sampler2D ${t};`),
    "  float4 gl_FragCoord;",
    "  float4 gl_FragColor;",
    "  float4 texture2D(sampler2D t, float2 uv) {",
    "    constexpr sampler s(filter::linear, address::clamp_to_edge);",
    "    return t.sample(s, float2(uv.x, 1.0 - uv.y));",
    "  }",
    ...body,
    "};",
  ].join("\n");
  code = code.replace(/\bpow\(/g, "gpow(");
  for (const [from, to] of TYPES) code = code.replace(from, to);

  const fill = uniforms.map((u) =>
    u.size === 1
      ? `  s.${u.name} = u[${u.offset}];`
      : `  s.${u.name} = float${u.size}(${Array.from({ length: u.size }, (_, i) => `u[${u.offset + i}]`).join(", ")});`
  );
  const kernel = `
/*
  One pass of the shader into \`out\`: uPass 0 is the atmosphere, into a
  texture read as \`sky\` by pass 1. The pass that draws it binds a blank
  texture there instead, as SeaGl and the web do.
*/
kernel void seaPass(
  texture2d<float, access::write> out [[texture(0)]],
  texture2d<float> sky [[texture(1)]],
  texture2d<float> blank [[texture(2)]],
  constant float* u [[buffer(0)]],
  uint2 gid [[thread_position_in_grid]]
) {
  if (gid.x >= out.get_width() || gid.y >= out.get_height()) return;
  SeaShader s;
${fill.join("\n")}
${textures.map((t) => `  s.${t} = ${t === "uSky" || t === "uSkyPrev" ? "sky" : "blank"};`).join("\n")}
  s.gl_FragCoord = float4(float(gid.x) + 0.5, float(out.get_height() - gid.y) - 0.5, 0.0, 1.0);
  s.main();
  out.write(s.gl_FragColor, gid);
}
`;
  return `${HELPERS}\n${code}\n${kernel}`;
}

/** SeaShaderSource.swift: the Metal source, and where each uniform sits in the buffer. */
export function swiftSource(glsl) {
  const uniforms = uniformsOf(glsl);
  const metal = toMetal(glsl);
  if (metal.includes('"""#')) throw new Error("the shader would end the Swift string");
  return `// Generated by scripts/widgets/real-sky-shaders.mjs from src/lib/realSkyShader.ts.
// Do not edit: change the shader there and run the script.

enum SeaShaderSource {
    /** The Sea shader in Metal (scripts/widgets/real-sky-metal.mjs). */
    static let metal = #"""
${metal}
"""#

    /** Each uniform's float offset and length in the kernel's buffer. */
    static let uniforms: [String: (offset: Int, count: Int)] = [
${uniforms.map((u) => `        "${u.name}": (${u.offset}, ${u.size}),`).join("\n")}
    ]

    static let floats = ${uniforms.reduce((n, u) => n + u.size, 0)}
}
`;
}
