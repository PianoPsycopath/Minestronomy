import { cos, clamp, lerp } from "../../core/math.js";
import { BODY_SPRITE_HALF_PX } from "../../config/index.js";
import { applyMaterialBlending } from "./spriteCanvas.js";

const FALLBACK_BODY_RADIUS_PX = BODY_SPRITE_HALF_PX - 1;


const PLANET_HALO_ALPHA = 0.4;
const PLANET_GAIN = 3;
const PLANET_CORE_RADIUS = 9;
const PLANET_EMISSIVE_GAIN = 10;
const SUN_EMISSIVE_GAIN = 1;
const MOON_EMISSIVE_GAIN = 1;
const PLANET_PX = 64;
const PLANET_MAX_SCALE = 8;

function planetRect(img) {
  const w = img.width || 40;
  const h = img.height || 40;
  const k = Math.max(1, Math.floor(PLANET_PX / Math.max(w, h)));
  const dw = Math.min(w * k, PLANET_PX);
  const dh = Math.min(h * k, PLANET_PX);
  return { dx: Math.round(-dw / 2), dy: Math.round(-dh / 2), dw, dh };
}

// A hires texture needs more canvas pixels. The drawing code keeps its 64-unit coordinates.
function preparePlanetCanvas(layer, cfg) {
  const img = cfg?.hires ? cfg.image : null;
  const k = img ? clamp(Math.ceil(Math.max(img.width, img.height) / PLANET_PX), 1, PLANET_MAX_SCALE) : 1;
  const canvas = layer.g.canvas;
  if (canvas.width !== PLANET_PX * k) {
    canvas.width = canvas.height = PLANET_PX * k;
    layer.tex.dispose(); // the GPU texture has a fixed size
  }
  layer.g.setTransform(k, 0, 0, k, (PLANET_PX / 2) * k, (PLANET_PX / 2) * k);
}

const maskCache = new WeakMap();
function emissiveMask(mer) {
  if (maskCache.has(mer)) return maskCache.get(mer);
  let mask = null;
  try {
    mask = document.createElement("canvas");
    mask.width = mer.width;
    mask.height = mer.height;
    const mg = mask.getContext("2d");
    mg.drawImage(mer, 0, 0);
    const id = mg.getImageData(0, 0, mask.width, mask.height);
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      const e = d[i + 3] ? d[i + 1] : 0;
      d[i] = d[i + 1] = d[i + 2] = 255;
      d[i + 3] = e;
    }
    mg.putImageData(id, 0, 0);
  } catch {
    mask = null;
  }
  maskCache.set(mer, mask);
  return mask;
}

const SUN_CORONA_ALPHA = 0;
const MOON_HALO = 0;
export const SUN_GLOW_SCALE = 1;
export const MOON_GLOW_SCALE = 1;

function paintGlow(g, half, rgb, alpha, inner = half * 0.2, outer = half) {
  const gr = g.createRadialGradient(0, 0, inner, 0, 0, outer);
  gr.addColorStop(0, `rgba(${rgb},${alpha.toFixed(3)})`);
  gr.addColorStop(0.35, `rgba(${rgb},${(alpha * 0.35).toFixed(3)})`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr;
  g.fillRect(-half, -half, half * 2, half * 2);
}

export function drawMoon(moon, cfg, s, disc) {
  const g = moon.g;
  applyMaterialBlending(moon, cfg?.material || "particles_alpha");

  const half = BODY_SPRITE_HALF_PX;
  const r = FALLBACK_BODY_RADIUS_PX;
  const f = 1 - s.eclipse;
  g.setTransform(1, 0, 0, 1, half, half);
  g.clearRect(-half, -half, half * 2, half * 2);
  g.globalAlpha = lerp(s.dayA, 0.95, s.eclipse);

  const fullness = (1 - cos(s.elong)) / 2;
  g.save();
  g.scale(1 / MOON_GLOW_SCALE, 1 / MOON_GLOW_SCALE);

  if (cfg?.image) {
    const img = cfg.image;
    const cols = cfg.atlasCols || 4;
    const rows = cfg.atlasRows || 2;
    const cellW = img.width / cols;
    const cellH = img.height / rows;
    const phaseIndex = ((s.ph % 8) + 8) % 8;
    const sx = (phaseIndex % cols) * cellW;
    const sy = Math.floor(phaseIndex / cols) * cellH;

    g.save();
    g.imageSmoothingEnabled = false;
    g.drawImage(img, sx, sy, cellW, cellH, -half, -half, half * 2, half * 2);

    if (s.blood > 0.01) {
      g.globalCompositeOperation = "source-atop";
      g.fillStyle = `rgba(195, 38, 14, ${(s.blood * 0.68).toFixed(3)})`;
      g.fillRect(-half, -half, half * 2, half * 2);
    }

    if (s.eclipse > 0.01) {
      g.globalCompositeOperation = "source-atop";
      g.fillStyle = `rgba(8, 12, 22, ${(s.eclipse * 0.85).toFixed(3)})`;
      g.fillRect(-half, -half, half * 2, half * 2);
    }
    g.restore();
  } else {
    g.fillStyle = `rgb(${(27 * f) | 0},${(31 * f) | 0},${(42 * f) | 0})`;
    g.beginPath();
    g.arc(0, 0, r, 0, 7);
    g.fill();

    const k = cos(s.elong);
    const wax = s.elong < 180;
    const sg = wax ? 1 : -1;
    g.fillStyle = `rgb(${(235 * f) | 0},${((235 - s.blood * 150) * f) | 0},${((225 - s.blood * 170) * f) | 0})`;
    g.beginPath();
    g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, !wax);
    g.ellipse(0, 0, Math.abs(k) * r + 0.01, r, 0, Math.PI / 2, -Math.PI / 2, sg * k > 0);
    g.fill();
  }

  g.restore();

  g.globalCompositeOperation = "destination-over";
  if (MOON_HALO > 0) paintGlow(g, half, "200,215,255", MOON_HALO * (0.3 + 0.7 * fullness) * (1 - 0.5 * s.eclipse));
  g.globalCompositeOperation = "source-over";
  moon.tex.needsUpdate = true;
  return disc * MOON_GLOW_SCALE;
}

const extentCache = new WeakMap();
function contentHalfFrac(img) {
  if (extentCache.has(img)) return extentCache.get(img);
  let frac = 0.5;
  try {
    const N = 32;
    const c = document.createElement("canvas");
    c.width = c.height = N;
    const cg = c.getContext("2d");
    cg.drawImage(img, 0, 0, N, N);
    const d = cg.getImageData(0, 0, N, N).data;
    let x0 = N, y0 = N, x1 = -1, y1 = -1;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (d[(y * N + x) * 4 + 3] > 8) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    if (x1 >= 0) frac = Math.max(x1 - x0 + 1, y1 - y0 + 1) / (2 * N);
  } catch {
  }
  extentCache.set(img, frac);
  return frac;
}

let warnedNoSun = false;

export function drawSun(sun, cfg, disc, sunAlt = 45) {
  const g = sun.g;
  const half = BODY_SPRITE_HALF_PX;
  applyMaterialBlending(sun, "particles_alpha");
  sun.s.material.color.setScalar(1); // true texture color; the glow comes from the emissive layer

  g.setTransform(1, 0, 0, 1, half, half);
  g.clearRect(-half, -half, half * 2, half * 2);

  const low = clamp(1 - sunAlt / 25, 0, 1);
  const rgb = `255,${lerp(236, 150, low) | 0},${lerp(170, 70, low) | 0}`;
  if (!cfg?.image && !warnedNoSun) {
    warnedNoSun = true;
    console.warn("drawSun: no sun image in particle config, using fallback disc", cfg);
  }

  g.save();
  g.scale(1 / SUN_GLOW_SCALE, 1 / SUN_GLOW_SCALE);
  if (cfg?.image) {
    const img = cfg.image;
    const uv = cfg.uv;
    g.imageSmoothingEnabled = false;
    if (uv && uv.texture_width && uv.texture_height) {
      const sx = ((uv.uv?.[0] || 0) / uv.texture_width) * img.width;
      const sy = ((uv.uv?.[1] || 0) / uv.texture_height) * img.height;
      const sw = ((uv.uv_size?.[0] || uv.texture_width) / uv.texture_width) * img.width;
      const sh = ((uv.uv_size?.[1] || uv.texture_height) / uv.texture_height) * img.height;
      g.drawImage(img, sx, sy, sw, sh, -half, -half, half * 2, half * 2);
    } else {
      g.drawImage(img, -half, -half, half * 2, half * 2);
    }
  } else {
    const fill = g.createRadialGradient(0, 0, 0, 0, 0, FALLBACK_BODY_RADIUS_PX);
    fill.addColorStop(0, "#fff6d0");
    fill.addColorStop(1, "#ffd678");
    g.fillStyle = fill;
    g.beginPath();
    g.arc(0, 0, FALLBACK_BODY_RADIUS_PX, 0, 7);
    g.fill();
  }
  g.restore();

  g.globalCompositeOperation = "destination-over";
  const discPx = (half * 2) / SUN_GLOW_SCALE; // width of the drawn texture on this canvas
  const rc = cfg?.image ? contentHalfFrac(cfg.image) * discPx : FALLBACK_BODY_RADIUS_PX / SUN_GLOW_SCALE;
  if (SUN_CORONA_ALPHA > 0) paintGlow(g, half, rgb, SUN_CORONA_ALPHA, rc * 0.9, Math.min(half, rc * 4.5));
  g.globalCompositeOperation = "source-over";

  sun.tex.needsUpdate = true;
  return disc * SUN_GLOW_SCALE;
}

export function drawPlanet(planet, body, cfg, s, sunAlt) {
  const g = planet.g;
  applyMaterialBlending(planet, cfg?.material || body.material || "particles_add");

  const c = body.col;
  const emissive = Boolean(cfg?.image && cfg?.merImage && emissiveMask(cfg.merImage));
  preparePlanetCanvas(planet, cfg);
  g.clearRect(-32, -32, 64, 64);

  const disc = Boolean(cfg?.disc);
  if (cfg?.image) {
    g.globalCompositeOperation = "source-over";
    g.imageSmoothingEnabled = false;
    const { dx, dy, dw, dh } = planetRect(cfg.image);
    g.drawImage(cfg.image, dx, dy, dw, dh);
    // A detailed texture keeps its own colors. Only the normal shapes take the planet color.
    if (!cfg.hires) {
      // Multiply keeps the texture detail. source-in replaces it with one flat color.
      g.globalCompositeOperation = disc ? "multiply" : "source-in";
      g.fillStyle = `rgb(${c})`;
      g.fillRect(dx, dy, dw, dh);
      if (disc) {
        // Multiply also fills transparent pixels. Restore the texture outline.
        g.globalCompositeOperation = "destination-in";
        g.drawImage(cfg.image, dx, dy, dw, dh);
      }
    }
    g.globalCompositeOperation = "source-over";
  } else if (disc) {
    g.fillStyle = `rgb(${c})`;
    g.beginPath();
    g.arc(0, 0, 16, 0, 7);
    g.fill();
  } else {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 16);
    gr.addColorStop(0, `rgba(${c},1)`);
    gr.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, 16, 0, 7);
    g.fill();
  }

  if (!emissive && !disc) {
  const core = g.createRadialGradient(0, 0, 0, 0, 0, PLANET_CORE_RADIUS);
  core.addColorStop(0, "rgba(255,255,255,1)");
  core.addColorStop(0.3, `rgba(${c},0.85)`);
  core.addColorStop(1, `rgba(${c},0)`);
  g.fillStyle = core;
  g.fillRect(-32, -32, 64, 64);

  const halo = g.createRadialGradient(0, 0, 4, 0, 0, 31);
  halo.addColorStop(0, `rgba(${c},${PLANET_HALO_ALPHA})`);
  halo.addColorStop(0.35, `rgba(${c},${(PLANET_HALO_ALPHA * 0.4).toFixed(3)})`);
  halo.addColorStop(1, `rgba(${c},0)`);
  g.globalCompositeOperation = "destination-over";
  g.fillStyle = halo;
  g.fillRect(-32, -32, 64, 64);
  g.globalCompositeOperation = "source-over";

  }

  const v = body.vis;
  planet.s.material.color.setScalar(emissive || disc ? 1 : PLANET_GAIN);
  if (cfg?.hires) planet.s.material.color.setRGB(...(body.hires?.tint ?? [1, 1, 1]));
  // A disc has no color gain. A brightness floor keeps faint planets visible.
  const bright = s.pl[body.key].bright;
  const strength = cfg?.hires ? 1 : disc ? lerp(0.6, 1, bright) : bright;
  planet.s.material.opacity = strength * clamp((v[1] - sunAlt) / (v[1] - v[0]), 0, 1);
  planet.tex.needsUpdate = true;
}
export function drawPlanetEmissive(layer, body, cfg, opacity) {
  const mask = cfg?.image && cfg?.merImage ? emissiveMask(cfg.merImage) : null;
  if (!mask) return false;
  const g = layer.g;
  const { dx, dy, dw, dh } = planetRect(cfg.image);
  preparePlanetCanvas(layer, cfg);
  g.clearRect(-32, -32, 64, 64);
  g.globalCompositeOperation = "source-over";
  g.imageSmoothingEnabled = false;
  g.drawImage(cfg.image, dx, dy, dw, dh);
  g.globalCompositeOperation = "source-in";
  g.fillStyle = `rgb(${body.col})`;
  g.fillRect(dx, dy, dw, dh);
  g.globalCompositeOperation = "destination-in";
  g.drawImage(mask, dx, dy, dw, dh);
  g.globalCompositeOperation = "source-over";
  layer.s.material.color.setScalar(PLANET_EMISSIVE_GAIN);
  layer.s.material.opacity = opacity;
  layer.tex.needsUpdate = true;
  return true;
}

export function drawMoonEmissive(layer, cfg, s) {
  const mask = cfg?.image && cfg?.merImage ? emissiveMask(cfg.merImage) : null;
  if (!mask) return false;
  const img = cfg.image;
  const cols = cfg.atlasCols || 4;
  const rows = cfg.atlasRows || 2;
  const cellW = img.width / cols;
  const cellH = img.height / rows;
  const idx = ((s.ph % 8) + 8) % 8;
  const sx = (idx % cols) * cellW;
  const sy = Math.floor(idx / cols) * cellH;
  const kx = mask.width / img.width;
  const ky = mask.height / img.height;
  const half = BODY_SPRITE_HALF_PX;
  const g = layer.g;
  g.setTransform(1, 0, 0, 1, half, half);
  g.clearRect(-half, -half, half * 2, half * 2);
  g.globalCompositeOperation = "source-over";
  g.imageSmoothingEnabled = false;
  g.drawImage(img, sx, sy, cellW, cellH, -half, -half, half * 2, half * 2);
  g.globalCompositeOperation = "destination-in";
  g.drawImage(mask, sx * kx, sy * ky, cellW * kx, cellH * ky, -half, -half, half * 2, half * 2);
  g.globalCompositeOperation = "source-over";
  layer.s.material.color.setScalar(MOON_EMISSIVE_GAIN);
  layer.s.material.opacity = lerp(s.dayA, 0.95, s.eclipse) * (1 - s.eclipse);
  layer.tex.needsUpdate = true;
  return true;
}

export function drawSunEmissive(layer, sun, cfg) {
  const half = BODY_SPRITE_HALF_PX;
  const g = layer.g;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = "source-over";
  g.clearRect(0, 0, half * 2, half * 2);
  g.drawImage(sun.c, 0, 0);

  const mask = cfg?.image && cfg?.merImage ? emissiveMask(cfg.merImage) : null;
  if (mask) {
    const img = cfg.image;
    const uv = cfg.uv;
    let sx = 0;
    let sy = 0;
    let sw = img.width;
    let sh = img.height;
    if (uv && uv.texture_width && uv.texture_height) {
      sx = ((uv.uv?.[0] || 0) / uv.texture_width) * img.width;
      sy = ((uv.uv?.[1] || 0) / uv.texture_height) * img.height;
      sw = ((uv.uv_size?.[0] || uv.texture_width) / uv.texture_width) * img.width;
      sh = ((uv.uv_size?.[1] || uv.texture_height) / uv.texture_height) * img.height;
    }
    const kx = mask.width / img.width;
    const ky = mask.height / img.height;
    g.save();
    g.setTransform(1, 0, 0, 1, half, half);
    g.scale(1 / SUN_GLOW_SCALE, 1 / SUN_GLOW_SCALE);
    g.globalCompositeOperation = "destination-in";
    g.drawImage(mask, sx * kx, sy * ky, sw * kx, sh * ky, -half, -half, half * 2, half * 2);
    g.restore();
  }
  g.globalCompositeOperation = "source-over";
  layer.s.material.color.setScalar(SUN_EMISSIVE_GAIN);
  layer.s.material.opacity = 1;
  layer.tex.needsUpdate = true;
}