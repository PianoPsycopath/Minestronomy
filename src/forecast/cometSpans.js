import { COMET_MIN_BRIGHT } from "./settings.js";
import { COMET_BASE } from "../config/index.js";
import {
  altaz,
  cometCalc,
  cometElements,
  cometVisibility,
  eq,
  solarTerms,
  zToLatitude
} from "../core/astronomy/index.js";
import { clamp } from "../core/math.js";

// Exact analytical half-window (days from perihelion) during which a comet is inside its solar sublimation radius.
function activeHalfSpanDays(C) {
  const activeRadius = C.activeRadius ?? COMET_BASE.activeRadius;
  const { a, e } = cometElements(C);
  const halfPeriod = Math.floor(C.period / 2);
  if (e < 1e-6 || a * (1 + e) <= activeRadius) return halfPeriod;
  const cosE = clamp((1 - activeRadius / a) / e, -1, 1);
  const E = Math.acos(cosE);
  const M = E - e * Math.sin(E);
  return Math.min(halfPeriod, Math.ceil((M / (Math.PI * 2)) * C.period) + 2);
}

// The score is high when the comet is bright, above the horizon, and the sky is dark.
function cometSky(C, t, phi) {
  const { lm, ls, er } = solarTerms(t);
  const s = { tod: t - Math.floor(t), lm };
  const c = cometCalc(C, t, ls, er);
  const sunAlt = altaz(eq(ls, 0), s, phi).alt;
  const { alt, az } = altaz(c, s, phi);
  const vis = cometVisibility(c.bright, sunAlt, C);
  const dark = 0.25 + 0.75 * clamp(-sunAlt / 12, 0, 1);
  const score = alt > 0 ? c.bright * vis * clamp(alt / 15, 0, 1) * dark : 0;
  return { t, alt, az, sunAlt, elong: c.elong, bright: c.bright, score };
}

// An edit to the catalog changes the version. The version change drops the cached peaks.
const peakCaches = new WeakMap();

function peakCacheOf(catalog) {
  let entry = peakCaches.get(catalog);
  if (!entry || entry.version !== catalog.version) {
    entry = { version: catalog.version, map: new Map() };
    peakCaches.set(catalog, entry);
  }
  return entry.map;
}

// Finds the best moment to see a comet between days d0 and d1 (inclusive).
export function cometBestView(key, d0, d1, Z, catalog) {
  const cache = peakCacheOf(catalog);
  const ck = `${key}|${d0}|${d1}|${Z}`;
  const hit = cache.get(ck);
  if (hit) return hit;

  const C = catalog.get(key);
  const phi = zToLatitude(Z);
  let best = null;
  let brightest = null;
  const consider = r => {
    if (!best || r.score > best.score) best = r;
    if (!brightest || r.bright > brightest.bright) brightest = r;
  };

  const step = Math.max(1, Math.ceil((d1 - d0) / 200));
  for (let d = d0; d <= d1; d += step) {
    for (let h = 0; h < 24; h += 6) consider(cometSky(C, d + h / 24, phi));
  }
  if (best.score > 0) {
    const c0 = best.t;
    for (let x = c0 - step; x <= c0 + step; x += 1 / 24) consider(cometSky(C, x, phi));
    const c1 = best.t;
    for (let m = -90; m <= 90; m += 10) consider(cometSky(C, c1 + m / 1440, phi));
  }
  const out = best.score > 0 ? { ...best, visible: true } : { ...brightest, visible: false };
  cache.set(ck, out);
  return out;
}

// Evaluates only the perihelion passages whose active sublimation span overlaps [d0, d1).
export function findCometSpans(d0, d1, Z, catalog) {
  const spans = [];
  for (const C of catalog.comets()) {
    const key = C.key;
    const w = activeHalfSpanDays(C);
    const nMin = Math.floor((d0 - w - C.perihelionDay) / C.period);
    const nMax = Math.ceil((d1 + w - C.perihelionDay) / C.period);

    for (let n = nMin; n <= nMax; n++) {
      const center = C.perihelionDay + n * C.period;
      const startDay = Math.floor(center - w);
      const endDay = Math.ceil(center + w);
      if (endDay < d0 || startDay >= d1) continue;

      let seg = null;
      const push = () => {
        if (seg && seg.d1 >= d0 && seg.d0 < d1) spans.push(seg);
        seg = null;
      };
      for (let d = startDay; d <= endDay; d++) {
        const { ls, er } = solarTerms(d + 0.5);
        const b = cometCalc(C, d + 0.5, ls, er).bright;
        if (b > COMET_MIN_BRIGHT) {
          if (!seg) seg = { key, d0: d, d1: d, bright: b };
          else {
            seg.d1 = d;
            seg.bright = Math.max(seg.bright, b);
          }
        } else push();
      }
      push();
    }
  }

  // Greedy lane packing: a lane is free when its last span has ended.
  spans.sort((a, b) => a.d0 - b.d0 || a.key.localeCompare(b.key));
  const laneEnd = [];
  for (const sp of spans) {
    let lane = laneEnd.findIndex(end => end < sp.d0);
    if (lane < 0) lane = laneEnd.length;
    laneEnd[lane] = sp.d1;
    sp.lane = lane;
    const pk = cometBestView(sp.key, sp.d0, sp.d1, Z, catalog);
    sp.peakT = pk.t;
    sp.peakVisible = pk.visible;
  }
  return spans;
}

// Returns the next peak views of the comets after day "from", soonest first.
export function nextCometPeaks(from, count, Z, catalog) {
  const out = [];
  for (const C of catalog.comets()) {
    const key = C.key;
    const w = activeHalfSpanDays(C);
    let n = Math.ceil((from - w - C.perihelionDay) / C.period);
    const returns = C.period < 2000 ? 3 : 1;
    for (let i = 0; i < returns; i++, n++) {
      const c = C.perihelionDay + n * C.period;
      let first = null;
      let last = null;
      for (let d = Math.max(from, Math.floor(c - w)); d <= Math.ceil(c + w); d++) {
        const { ls, er } = solarTerms(d + 0.5);
        if (cometCalc(C, d + 0.5, ls, er).bright > COMET_MIN_BRIGHT) {
          if (first === null) first = d;
          last = d;
        }
      }
      if (first === null) continue;
      const pk = cometBestView(key, first, last, Z, catalog);
      out.push({
        kind: "com",
        t: pk.t,
        key,
        d0: first,
        d1: last,
        title: `${C.label} Comet Peak View`,
        sub: pk.visible ? `Alt ${pk.alt.toFixed(0)}° • Elong ${pk.elong.toFixed(0)}°` : "Never above horizon here",
        target: { type: "comet", comet: key },
        visible: pk.visible
      });
    }
  }
  return out.sort((a, b) => a.t - b.t).slice(0, count);
}
