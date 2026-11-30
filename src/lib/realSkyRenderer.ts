import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  RGBAFormat,
  RawShaderMaterial,
  Scene,
  Texture,
  UnsignedByteType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  WebGLRenderer,
} from "three";
import { FRAGMENT_SHADER, VERTEX_SHADER } from "./realSkyShader";
import { Pixels, SKY_LOOK, ShownSun } from "./realSky";

/*
  three.js is only imported from here, and this module only from RealSky.tsx,
  by a dynamic import: three is a chunk of its own, and not in the main
  bundle.
*/

const RAD = Math.PI / 180;

/** The atmosphere is drawn at this share of the canvas's resolution, normally. */
export const SKY_SCALE = 0.5;
/** How long a new frame of the atmosphere takes to fade in over the last. */
export const SKY_FADE_MS = 2000;
/** How long the give-way mask takes to move to the words' new places and colour. */
export const MASK_FADE_MS = 500;

/** The atmosphere's inputs: what pass 0 is drawn from, about once a minute. */
export type SkyScene = {
  sun: ShownSun;
  bearing: number;
  exposure: number;
  fajrAge: number;
  dusk: number;
  /** The horizon, in CSS px up from the card's bottom edge. */
  horizon: number;
};

/** Where the card faces and where the disc is, this frame. */
export type SkyView = { discEl: number; az: number; bearing: number };

function direction(el: number, az: number, out: Vector3): Vector3 {
  const e = el * RAD;
  const a = az * RAD;
  return out.set(Math.cos(e) * Math.sin(a), Math.sin(e), -Math.cos(e) * Math.cos(a));
}

/** A one-pixel texture: no mask, and the stand-in for a sky not drawn yet. */
function blank(): DataTexture {
  const t = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
  t.needsUpdate = true;
  return t;
}

const ease = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/**
 * Draws Sky V2 into a canvas with three.js: one full-screen triangle and the
 * shaders in realSkyShader.ts, used as they are (a RawShaderMaterial).
 *
 * - The atmosphere (pass 0) is drawn into one of two render targets when the
 *   scene changes, at half the canvas's resolution. The other keeps the last
 *   one, and the new one fades in over it (SKY_FADE_MS), so a redraw never
 *   shows as a step.
 * - Each frame (pass 1) reads them back, panned to where the card faces now
 *   (setView), with the disc where it is now; then the sea, and the sky
 *   giving way behind the words, through a mask that fades to each new one.
 * - The text colour is judged on a small copy of a frame, drawn off screen
 *   and read back without stalling the GPU (judgeFrame).
 *
 * `create` returns null where three cannot start WebGL 2 or the shader will
 * not build. If the GPU takes the context away, drawing pauses, and three
 * rebuilds what it needs when it is given back.
 */
export class RealSkyRenderer {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera();
  private readonly material: RawShaderMaterial;
  /** The atmosphere's frames: [the one fading in, the one before]. */
  private sky: [WebGLRenderTarget, WebGLRenderTarget];
  private readonly judgeTarget: WebGLRenderTarget;
  /** A full-resolution frame, for the widget image generator's snapshots. */
  private readonly captureTarget: WebGLRenderTarget;
  private readonly standIn = blank();
  private mask: DataTexture = blank();
  private maskPrev: DataTexture = blank();
  private current: SkyScene | null = null;
  private view: SkyView | null = null;
  private skyKey = "";
  private skyDrawn = false;
  private skyBearing = 0;
  private skyFadeFrom = -Infinity;
  /** The horizon, in device px, the frame on show was drawn for. */
  private skyHorizon = NaN;
  private maskFadeFrom = -Infinity;
  private skyScale = SKY_SCALE;
  private fadeMs = SKY_FADE_MS;
  private lost = false;
  /** Set by dispose: nothing is drawn or read back after it. */
  private disposed = false;
  /**
   * Whether WebGL is drawn by the CPU here (SwiftShader, llvmpipe and the
   * like: headless browsers, and the odd phone without a working GPU
   * driver), where every frame of water is processor time taken from
   * everything else.
   */
  readonly software: boolean;
  /** The GPU's name as WebGL reports it, for the day card preview's readout. */
  readonly gpu: string;

  private readonly uniforms = {
    uRes: { value: new Vector2() },
    uSkyScale: { value: SKY_SCALE },
    uSun: { value: new Vector3() },
    uDisc: { value: new Vector3() },
    uAzC: { value: 0 },
    uDegPx: { value: 1 },
    uHorizon: { value: 0 },
    uExposure: { value: 1 },
    uSunR: { value: SKY_LOOK.sunRadius as number },
    uHaze: { value: SKY_LOOK.haze as number },
    uBloom: { value: SKY_LOOK.bloom as number },
    uGive: { value: 0 },
    uWind: { value: SKY_LOOK.wind as number },
    uTime: { value: 0 },
    uFajrAge: { value: 0 },
    uDusk: { value: 0 },
    uPass: { value: 1 },
    uMask: { value: this.mask as Texture },
    uMaskPrev: { value: this.maskPrev as Texture },
    uMaskFade: { value: 1 },
    uSky: { value: this.standIn as Texture },
    uSkyPrev: { value: this.standIn as Texture },
    uSkyFade: { value: 1 },
    uAzSky: { value: 0 },
    uAzSkyPrev: { value: 0 },
  };

  static create(canvas: HTMLCanvasElement): RealSkyRenderer | null {
    try {
      return new RealSkyRenderer(canvas);
    } catch (error) {
      console.warn("Sky V2 cannot be drawn here:", error);
      return null;
    }
  }

  private constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: "low-power",
    });
    // Every pixel is drawn every time: nothing to clear.
    this.renderer.autoClear = false;
    // A shader this GPU cannot build is reported here rather than logged.
    let shaderError: string | null = null;
    this.renderer.debug.checkShaderErrors = true;
    this.renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
      shaderError =
        gl.getShaderInfoLog(fragment) ||
        gl.getShaderInfoLog(vertex) ||
        gl.getProgramInfoLog(program) ||
        "the shader did not build";
    };
    this.material = new RawShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
    });
    // One triangle over the whole canvas, in clip space; the camera is never
    // used. three counts the vertices to draw from the attribute named
    // `position`: under any other name it draws nothing, silently.
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      "position",
      new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)
    );
    geometry.setDrawRange(0, 3);
    const triangle = new Mesh(geometry, this.material);
    triangle.frustumCulled = false;
    this.scene.add(triangle);
    const target = () =>
      new WebGLRenderTarget(1, 1, {
        minFilter: LinearFilter,
        magFilter: LinearFilter,
        depthBuffer: false,
        generateMipmaps: false,
      });
    this.sky = [target(), target()];
    this.judgeTarget = target();
    this.captureTarget = target();
    // Build the shader now, so one this GPU cannot run is found here and the
    // card falls back, rather than drawing nothing.
    this.renderer.compile(this.scene, this.camera);
    if (shaderError != null) throw new Error(shaderError);
    const gl = this.renderer.getContext();
    if (gl.isContextLost()) throw new Error("no context");
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    this.gpu = name;
    this.software = /swiftshader|llvmpipe|software|softpipe/i.test(name);
    canvas.addEventListener("webglcontextlost", this.onLost);
    canvas.addEventListener("webglcontextrestored", this.onRestored);
  }

  private readonly onLost = () => {
    this.lost = true;
  };

  private readonly onRestored = () => {
    this.lost = false;
    // The atmosphere's frames went with the context.
    this.skyKey = "";
    this.skyDrawn = false;
  };

  /**
   * How the atmosphere is drawn: its share of the canvas's resolution, and
   * how long a new frame fades in. The day card preview lowers both at its
   * fast speeds, where a new frame is due every tenth of a second.
   */
  setQuality(skyScale: number, fadeMs: number): void {
    if (skyScale !== this.skyScale) {
      this.skyScale = skyScale;
      this.skyKey = "";
    }
    this.fadeMs = fadeMs;
  }

  setScene(scene: SkyScene): void {
    this.current = scene;
  }

  setView(view: SkyView): void {
    this.view = view;
  }

  /**
   * The give-way mask (realSky.ts giveWayMask), or null for none: RGBA, rows
   * top-down, stretched over the card. The last one fades into it.
   */
  setMask(mask: { data: Uint8Array; width: number; height: number } | null): void {
    this.maskPrev.dispose();
    this.maskPrev = this.mask;
    if (mask == null) {
      this.mask = blank();
    } else {
      // GL's rows run bottom-up.
      const rows = new Uint8Array(mask.data.length);
      const row = mask.width * 4;
      for (let y = 0; y < mask.height; y++) {
        rows.set(mask.data.subarray((mask.height - 1 - y) * row, (mask.height - y) * row), y * row);
      }
      this.mask = new DataTexture(rows, mask.width, mask.height, RGBAFormat, UnsignedByteType);
      this.mask.minFilter = LinearFilter;
      this.mask.magFilter = LinearFilter;
      this.mask.needsUpdate = true;
    }
    this.maskFadeFrom = performance.now();
  }

  /** Whether a fade - of the sky or the mask - is still under way, and wants frames. */
  settling(): boolean {
    const now = performance.now();
    return (
      (this.fadeMs > 0 && now - this.skyFadeFrom < this.fadeMs) ||
      now - this.maskFadeFrom < MASK_FADE_MS
    );
  }

  /** The canvas's size in device px, at up to 2 per CSS px, fitted to its CSS size. */
  private fit(): { w: number; h: number; scale: number } {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(this.canvas.clientWidth * ratio));
    const h = Math.max(1, Math.round(this.canvas.clientHeight * ratio));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(w, h, false);
    }
    return { w, h, scale: h / Math.max(1, this.canvas.clientHeight) };
  }

  /** Sets the uniforms that depend on the size drawn at. */
  private sized(w: number, h: number, cssScale: number): void {
    const u = this.uniforms;
    const scene = this.current!;
    u.uRes.value.set(w, h);
    u.uDegPx.value = SKY_LOOK.fieldOfView / w;
    u.uHorizon.value = scene.horizon * cssScale;
  }

  /** Draws the atmosphere again if its scene or the canvas has changed. */
  private refreshSky(w: number, h: number, scale: number): void {
    const scene = this.current!;
    const u = this.uniforms;
    const horizon = scene.horizon * scale;
    const key = [
      scene.sun.el, scene.sun.az, scene.bearing, scene.exposure, horizon, w, h,
      scene.fajrAge.toFixed(2), scene.dusk.toFixed(4), this.skyScale,
    ].join("|");
    if (key === this.skyKey) return;
    const sw = Math.max(1, Math.round(w * this.skyScale));
    const sh = Math.max(1, Math.round(h * this.skyScale));
    // A size change has nothing to fade from: both frames start again. Nor
    // has a new horizon: only the sky above the horizon is drawn, so a frame
    // drawn for a higher one is blank in between, and fading from it showed
    // a dark band across the card.
    const resized = this.sky[0].width !== sw || this.sky[0].height !== sh;
    if (resized) this.sky.forEach((t) => t.setSize(sw, sh));
    if (resized || horizon !== this.skyHorizon) this.skyDrawn = false;
    this.skyHorizon = horizon;
    // The frame on show becomes the one fading out; the new one is drawn
    // into the other.
    this.sky = [this.sky[1], this.sky[0]];
    u.uAzSkyPrev.value = this.skyBearing;
    this.sized(w, h, scale);
    u.uSkyScale.value = this.skyScale;
    direction(scene.sun.el, scene.sun.az, u.uSun.value);
    u.uAzC.value = scene.bearing;
    u.uExposure.value = scene.exposure;
    u.uFajrAge.value = scene.fajrAge;
    u.uDusk.value = scene.dusk;
    // Only the sky above the horizon, and a row or two under it for the
    // linear filter to blend with.
    const y0 = Math.max(0, Math.floor(horizon * this.skyScale) - 2);
    const target = this.sky[0];
    target.scissor.set(0, y0, sw, sh - y0);
    target.scissorTest = true;
    // Never sample a target while drawing into it.
    u.uSky.value = this.standIn;
    u.uSkyPrev.value = this.standIn;
    u.uPass.value = 0;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.skyBearing = scene.bearing;
    this.skyFadeFrom = this.skyDrawn ? performance.now() : -Infinity;
    this.skyDrawn = true;
    this.skyKey = key;
  }

  /** The frame's own uniforms: the view now, the fades, the water's clock. */
  private framed(time: number, give: number, maskFade?: number): void {
    const u = this.uniforms;
    const scene = this.current!;
    const view = this.view ?? { discEl: scene.sun.discEl, az: scene.sun.az, bearing: scene.bearing };
    const now = performance.now();
    u.uPass.value = 1;
    u.uSky.value = this.sky[0].texture;
    u.uSkyPrev.value = this.sky[1].texture;
    u.uAzSky.value = this.skyBearing;
    u.uSkyFade.value = this.fadeMs > 0 ? ease((now - this.skyFadeFrom) / this.fadeMs) : 1;
    u.uAzC.value = view.bearing;
    direction(view.discEl, view.az, u.uDisc.value);
    u.uExposure.value = scene.exposure;
    u.uMask.value = this.mask;
    u.uMaskPrev.value = this.maskPrev;
    u.uMaskFade.value = maskFade ?? ease((now - this.maskFadeFrom) / MASK_FADE_MS);
    u.uTime.value = time;
    u.uGive.value = give;
  }

  /**
   * Draws a frame on screen. `time` is the water's clock, in seconds; `give`
   * how far the sky gives way behind the words.
   */
  draw(time: number, give: number): void {
    if (this.current == null || this.lost || this.disposed) return;
    const { w, h, scale } = this.fit();
    this.refreshSky(w, h, scale);
    this.sized(w, h, scale);
    this.framed(time, give);
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * A full-resolution frame as a PNG data URL, for the widget image
   * generator. Drawn into the canvas's own resolution and read back, rows
   * flipped to the top-down order an image wants. No words are on the sky,
   * so no give-way mask is drawn.
   */
  async captureFrame(time: number, give: number): Promise<string | null> {
    if (this.current == null || this.lost || this.disposed) return null;
    const { w, h, scale } = this.fit();
    this.refreshSky(w, h, scale);
    if (this.captureTarget.width !== w || this.captureTarget.height !== h) {
      this.captureTarget.setSize(w, h);
    }
    this.sized(w, h, scale);
    this.framed(time, give, 1);
    this.renderer.setRenderTarget(this.captureTarget);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    const raw = new Uint8Array(w * h * 4);
    try {
      await this.renderer.readRenderTargetPixelsAsync(this.captureTarget, 0, 0, w, h, raw);
    } catch {
      return null;
    }
    if (this.disposed || this.lost) return null;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const context = canvas.getContext("2d");
    if (context == null) return null;
    const image = context.createImageData(w, h);
    const row = w * 4;
    for (let y = 0; y < h; y++) {
      image.data.set(raw.subarray((h - 1 - y) * row, (h - y) * row), y * row);
    }
    context.putImageData(image, 0, 0);
    return canvas.toDataURL("image/png");
  }

  /**
   * A frame as the text colour is judged on, drawn off screen at the card's
   * CSS size and read back without stalling the GPU: rows top-down, one
   * pixel per CSS px. With `settled`, the mask as it will be once its fade
   * is over, not as it is this instant.
   */
  async judgeFrame(time: number, give: number, settled = false): Promise<Pixels | null> {
    if (this.current == null || this.lost || this.disposed) return null;
    const { w, h, scale } = this.fit();
    this.refreshSky(w, h, scale);
    const jw = Math.max(1, this.canvas.clientWidth);
    const jh = Math.max(1, this.canvas.clientHeight);
    if (this.judgeTarget.width !== jw || this.judgeTarget.height !== jh) this.judgeTarget.setSize(jw, jh);
    this.sized(jw, jh, 1);
    this.framed(time, give, settled ? 1 : undefined);
    this.renderer.setRenderTarget(this.judgeTarget);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    const raw = new Uint8Array(jw * jh * 4);
    try {
      await this.renderer.readRenderTargetPixelsAsync(this.judgeTarget, 0, 0, jw, jh, raw);
    } catch {
      // The context was lost while the GPU finished: its fence fails, and
      // three rejects. Nothing to judge; the next minute tries again.
      return null;
    }
    // Disposed, or the context lost, while the read was under way.
    if (this.disposed || this.lost) return null;
    const data = new Uint8Array(jw * jh * 4);
    const row = jw * 4;
    for (let y = 0; y < jh; y++) {
      data.set(raw.subarray((jh - 1 - y) * row, (jh - y) * row), y * row);
    }
    return { data, width: jw, height: jh };
  }

  /**
   * Lets go of what it holds on the GPU. The context itself is left to the
   * canvas, which hands the same one to the next renderer made on it (React's
   * development double mount, for one): losing it here would leave that one a
   * dead context. A canvas already out of the document gets no next renderer,
   * so its context is let go at once rather than whenever the canvas is
   * collected: browsers keep only about sixteen, and lose the oldest - which
   * can be the home card's - when there are more (the day card preview makes
   * one each time it is opened or its place changes).
   */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    this.canvas.removeEventListener("webglcontextrestored", this.onRestored);
    this.sky.forEach((t) => t.dispose());
    this.judgeTarget.dispose();
    this.captureTarget.dispose();
    this.mask.dispose();
    this.maskPrev.dispose();
    this.standIn.dispose();
    this.material.dispose();
    if (!this.canvas.isConnected) this.renderer.forceContextLoss();
    this.renderer.dispose();
  }
}
