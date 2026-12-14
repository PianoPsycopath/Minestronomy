import * as THREE from "three";
import { cos } from "../../core/math.js";
import { COMET_BASE } from "../../config/index.js";
import { LABEL_HEIGHT, NDC_PER_VH } from "./solarSettings.js";

const LABEL_CANVAS_HEIGHT = 64;
const MIN_LABEL_CANVAS_WIDTH = 256;
const LABEL_FONT = "700 28px 'M PLUS Rounded 1c', sans-serif";

const COMET_COMA_URL = new URL("../../../base/textures/environment/comet_coma.png", import.meta.url).href;
const COMET_TAIL_URL = new URL("../../../base/textures/environment/comet_tail.png", import.meta.url).href;

const pixelTextureCache = new WeakMap();
const croppedSunCache = new WeakMap();
const moonPhaseAtlasCache = new WeakMap();
const customComaTextureCache = new WeakMap();
const fallbackMoonPhaseCache = new Map();

let sharedGlowTexture = null;
let fallbackPlanetTexture = null;
let fallbackSunTexture = null;
let sharedCometComaSlot = null;
let sharedCometTailSlot = null;
let sharedSkyCometTailSlot = null;

function configurePixelTexture(tex) {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function configureSmoothTexture(tex) {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export function getPixelTexture(image) {
  let tex = pixelTextureCache.get(image);
  if (!tex) {
    tex = configurePixelTexture(new THREE.Texture(image));
    pixelTextureCache.set(image, tex);
  }
  return tex;
}

function cropImageToCanvasTexture(image, sx, sy, sw, sh, size = 16) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  g.drawImage(image, sx, sy, sw, sh, 0, 0, size, size);
  return configurePixelTexture(new THREE.CanvasTexture(c));
}

function makeFallbackPlanetTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 16;
  const g = c.getContext("2d");
  for (let i = 1; i < 15; i++) {
    const d = Math.abs(i - 7.5);
    const a = Math.max(0, 1 - d / 7.5);
    g.fillStyle = `rgba(255, 255, 255, ${(a * a).toFixed(3)})`;
    g.fillRect(7, i, 2, 1);
    g.fillRect(i, 7, 1, 2);
  }
  const core = g.createRadialGradient(8, 8, 0, 8, 8, 4.2);
  core.addColorStop(0, "rgba(255, 255, 255, 1)");
  core.addColorStop(1, "rgba(255, 255, 255, 0)");
  g.fillStyle = core;
  g.fillRect(3, 3, 10, 10);
  return configurePixelTexture(new THREE.CanvasTexture(c));
}

function makeFallbackSunTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 16;
  const g = c.getContext("2d");
  g.fillStyle = "#ffcf48";
  g.fillRect(4, 4, 8, 8);
  g.fillStyle = "#ffe878";
  g.fillRect(5, 5, 6, 6);
  g.fillStyle = "#ffffd9";
  g.fillRect(6, 6, 4, 4);
  return configurePixelTexture(new THREE.CanvasTexture(c));
}

function makeFallbackMoonPhaseTexture(phaseIndex) {
  const cached = fallbackMoonPhaseCache.get(phaseIndex);
  if (cached) return cached;
  const c = document.createElement("canvas");
  c.width = c.height = 16;
  const g = c.getContext("2d");
  // Phase 0 is full moon (elong = 180), phase 4 is new moon (elong = 0).
  const elong = ((phaseIndex * 45 + 180) % 360);
  const k = cos(elong);
  const wax = elong < 180;
  g.fillStyle = "#252b3a";
  g.fillRect(4, 4, 8, 8);
  g.fillStyle = "#e8e6df";
  for (let y = 4; y < 12; y++) {
    for (let x = 4; x < 12; x++) {
      const nx = (x + 0.5 - 8) / 4;
      const term = -k;
      if (wax ? nx >= term : nx <= -term) g.fillRect(x, y, 1, 1);
    }
  }
  const tex = configurePixelTexture(new THREE.CanvasTexture(c));
  fallbackMoonPhaseCache.set(phaseIndex, tex);
  return tex;
}

export function getPlanetSpriteTexture(particleLoader, texturePath = "textures/environment/planet") {
  const img =
    particleLoader?.textures?.[texturePath] ??
    particleLoader?.textures?.["textures/environment/planet"];
  if (img) return getPixelTexture(img);
  fallbackPlanetTexture ??= makeFallbackPlanetTexture();
  return fallbackPlanetTexture;
}

// sunAstrum.png is 32x32 with an 8x8 pixel-art sun at [12..19, 12..19].
// Cropping [8..23, 8..23] frames it identically to the 16x16 spyglass planet sprites.
export function getSunSpriteTexture(particleLoader) {
  const cfg = particleLoader?.configs?.sun;
  const img = cfg?.image ?? particleLoader?.textures?.["textures/environment/sunAstrum"];
  if (!img) {
    fallbackSunTexture ??= makeFallbackSunTexture();
    return fallbackSunTexture;
  }
  let tex = croppedSunCache.get(img);
  if (!tex) {
    const w = img.width || 32;
    const h = img.height || 32;
    tex = cropImageToCanvasTexture(img, w * 0.25, h * 0.25, w * 0.5, h * 0.5, 16);
    croppedSunCache.set(img, tex);
  }
  return tex;
}

// moon_phasesASTRUM.png is a 4x2 atlas of 32x32 cells, each holding an 8x8 moon at [12..19, 12..19].
export function getMoonPhaseTexture(particleLoader, phase) {
  const idx = ((phase % 8) + 8) % 8;
  const cfg = particleLoader?.configs?.moon;
  const img = cfg?.image ?? particleLoader?.textures?.["textures/environment/moon_phasesASTRUM"];
  if (!img) return makeFallbackMoonPhaseTexture(idx);

  let phases = moonPhaseAtlasCache.get(img);
  if (!phases) {
    const cols = cfg?.atlasCols || 4;
    const rows = cfg?.atlasRows || 2;
    const cellW = (img.width || 128) / cols;
    const cellH = (img.height || 64) / rows;
    phases = Array.from({ length: 8 }, (_, i) => {
      const cx = (i % cols) * cellW;
      const cy = Math.floor(i / cols) * cellH;
      return cropImageToCanvasTexture(img, cx + cellW * 0.25, cy + cellH * 0.25, cellW * 0.5, cellH * 0.5, 16);
    });
    moonPhaseAtlasCache.set(img, phases);
  }
  return phases[idx];
}

export function getSpyglassTexture(particleLoader, entry) {
  const path = entry?.hires?.texture;
  if (!path) return null;
  const img = particleLoader?.textures?.[path];
  if (img) return getPixelTexture(img);
  particleLoader?.loadTextureImage?.(path);
  return null;
}

const COMA_TEX_SIZE = 256;
const TAIL_TEX_WIDTH = 256;
const TAIL_TEX_HEIGHT = 1024;

// Premultiplies RGB by sRGB alpha and sets A=255 so additive blending in Three.js's linear working space + Bloom toSrgb()
// preserves smooth 8-bit artist alpha falloff down to 1/255 without boosting low-alpha outer pixels into a visible ring.
function premultiplyAdditiveSrgb(g, w, h) {
  const imgData = g.getImageData(0, 0, w, h);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a === 0) {
      d[i] = 0;
      d[i + 1] = 0;
      d[i + 2] = 0;
    } else if (a < 255) {
      d[i] = ((d[i] * a + 127) / 255) | 0;
      d[i + 1] = ((d[i + 1] * a + 127) / 255) | 0;
      d[i + 2] = ((d[i + 2] * a + 127) / 255) | 0;
    }
    d[i + 3] = 255;
  }
  g.putImageData(imgData, 0, 0);
}

function paintAdditiveImageOntoCanvas(canvas, source, flipX = false) {
  const w = canvas.width;
  const h = canvas.height;
  const g = canvas.getContext("2d");
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, w, h);
  if (flipX) {
    g.translate(w, 0);
    g.scale(-1, 1);
  }
  g.drawImage(source, 0, 0, w, h);
  g.restore();
  premultiplyAdditiveSrgb(g, w, h);
}

function makeFallbackComaCanvas() {
  const c = document.createElement("canvas");
  c.width = c.height = COMA_TEX_SIZE;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 96);
  gr.addColorStop(0, "rgba(255, 255, 255, 1)");
  gr.addColorStop(0.2, "rgba(255, 255, 255, 0.8)");
  gr.addColorStop(0.55, "rgba(255, 255, 255, 0.16)");
  gr.addColorStop(1, "rgba(255, 255, 255, 0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, COMA_TEX_SIZE, COMA_TEX_SIZE);
  premultiplyAdditiveSrgb(g, COMA_TEX_SIZE, COMA_TEX_SIZE);
  return c;
}

function makeFallbackTailCanvas() {
  const c = document.createElement("canvas");
  c.width = TAIL_TEX_WIDTH;
  c.height = TAIL_TEX_HEIGHT;
  const g = c.getContext("2d");
  // Matches comet_tail.png (256x1024): bright root near y=512 extending upward toward y=96.
  const lenGrad = g.createLinearGradient(128, 536, 128, 92);
  lenGrad.addColorStop(0, "rgba(255, 255, 255, 0)");
  lenGrad.addColorStop(0.08, "rgba(255, 255, 255, 0.95)");
  lenGrad.addColorStop(0.45, "rgba(255, 255, 255, 0.4)");
  lenGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
  g.fillStyle = lenGrad;
  g.beginPath();
  g.moveTo(120, 536);
  g.lineTo(136, 536);
  g.lineTo(172, 92);
  g.lineTo(84, 92);
  g.closePath();
  g.fill();
  premultiplyAdditiveSrgb(g, TAIL_TEX_WIDTH, TAIL_TEX_HEIGHT);
  return c;
}

// Paints onto the fixed-dimension canvas rather than replacing tex.image so WebGL2 immutable texStorage2D never mismatches.
function createCometTextureSlot(canvas, url, flipX = false) {
  const tex = configureSmoothTexture(new THREE.CanvasTexture(canvas));
  const slot = { canvas, tex, paintedSource: null, flipX };
  if (typeof Image !== "undefined") {
    const img = new Image();
    img.onload = () => {
      if (!slot.paintedSource) {
        slot.paintedSource = img;
        paintAdditiveImageOntoCanvas(slot.canvas, img, slot.flipX);
        slot.tex.needsUpdate = true;
      }
    };
    img.src = url;
  }
  return slot;
}

function syncCometSlotFromSource(slot, source) {
  if (source && slot.paintedSource !== source) {
    slot.paintedSource = source;
    paintAdditiveImageOntoCanvas(slot.canvas, source, slot.flipX);
    slot.tex.needsUpdate = true;
  }
  return slot.tex;
}

export function getCometComaTexture(particleLoader = null, customImage = null) {
  const defaultImg = particleLoader?.textures?.[COMET_BASE.texture] || null;
  if (customImage && customImage !== defaultImg) {
    let customTex = customComaTextureCache.get(customImage);
    if (!customTex) {
      const c = document.createElement("canvas");
      c.width = customImage.width || COMA_TEX_SIZE;
      c.height = customImage.height || COMA_TEX_SIZE;
      paintAdditiveImageOntoCanvas(c, customImage, false);
      customTex = configureSmoothTexture(new THREE.CanvasTexture(c));
      customComaTextureCache.set(customImage, customTex);
    }
    return customTex;
  }
  sharedCometComaSlot ??= createCometTextureSlot(makeFallbackComaCanvas(), COMET_COMA_URL, false);
  return syncCometSlotFromSource(sharedCometComaSlot, defaultImg);
}

export function getCometTailTexture(particleLoader = null) {
  const tailImg = particleLoader?.textures?.[COMET_BASE.tailTexture] || null;
  sharedCometTailSlot ??= createCometTextureSlot(makeFallbackTailCanvas(), COMET_TAIL_URL, false);
  return syncCometSlotFromSource(sharedCometTailSlot, tailImg);
}

// Viewed from inside the sky sphere, Bedrock's emitter_transform_xz faces outward (+Y), mirroring U horizontally.
export function getSkyCometTailTexture(particleLoader = null) {
  const tailImg = particleLoader?.textures?.[COMET_BASE.tailTexture] || null;
  sharedSkyCometTailSlot ??= createCometTextureSlot(makeFallbackTailCanvas(), COMET_TAIL_URL, true);
  return syncCometSlotFromSource(sharedSkyCometTailSlot, tailImg);
}

export function makeLabel(text, color) {
  const c = document.createElement("canvas");
  c.height = LABEL_CANVAS_HEIGHT;
  const g = c.getContext("2d");
  g.font = LABEL_FONT;
  c.width = Math.max(MIN_LABEL_CANVAS_WIDTH, Math.ceil(g.measureText(text).width + 28));

  g.font = LABEL_FONT;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineWidth = 5;
  g.lineJoin = "round";
  g.strokeStyle = "rgba(4, 10, 22, 0.85)";
  g.strokeText(text, c.width / 2, LABEL_CANVAS_HEIGHT / 2);
  g.fillStyle = color;
  g.fillText(text, c.width / 2, LABEL_CANVAS_HEIGHT / 2);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false })
  );
  const aspect = c.width / LABEL_CANVAS_HEIGHT;
  sprite.center.set(0.5, -0.35);
  sprite.scale.set(LABEL_HEIGHT * aspect * NDC_PER_VH, LABEL_HEIGHT * NDC_PER_VH, 1);
  sprite.renderOrder = 12;
  return sprite;
}

export function getGlowTexture() {
  if (sharedGlowTexture) return sharedGlowTexture;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, "rgba(255, 236, 170, 0.95)");
  gr.addColorStop(0.25, "rgba(255, 190, 80, 0.45)");
  gr.addColorStop(1, "rgba(255, 150, 40, 0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  sharedGlowTexture = tex;
  return tex;
}
