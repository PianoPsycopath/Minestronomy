import { D, RD, sin, cos, atan2, asin, acos, clamp } from "../math.js";
import { E, COMET_BASE } from "../../config/index.js";
import { posMod } from "./posMod.js";

const DAYS_PER_YEAR = 365.25;

// Derives the closed Keplerian ellipse geometry and 3D orbital-plane basis vectors from (period, q, inc, Om, w).
export function cometElements(C) {
  const q = Math.max(C.q, 0.02);
  const keplerA = Math.cbrt((Math.max(C.period, 1) / DAYS_PER_YEAR) ** 2);
  const a = Math.max(keplerA, q * 1.05);
  const e = Math.min(0.999, Math.max(0, 1 - q / a));
  const b = a * Math.sqrt(1 - e * e);

  const cOm = cos(C.Om);
  const sOm = sin(C.Om);
  const cw = cos(C.w);
  const sw = sin(C.w);
  const ci = cos(C.inc);
  const si = sin(C.inc);

  return {
    a,
    b,
    e,
    // Unit vector toward perihelion
    Ux: cOm * cw - sOm * sw * ci,
    Uy: sOm * cw + cOm * sw * ci,
    Uz: sw * si,
    // Unit vector 90 deg ahead in the direction of orbital motion
    Vx: -cOm * sw - sOm * cw * ci,
    Vy: -sOm * sw + cOm * cw * ci,
    Vz: cw * si
  };
}

// Solves Kepler's equation M = E - e*sin(E) in degrees using Mikkola's cubic starter + 2 Newton steps.
// Accurate to ~1e-5 deg even in 32-bit float up to e = 0.999, matching the Bedrock Molang solver.
export function solveKeplerDeg(Mdeg, e) {
  const sgn = Mdeg < 0 ? -1 : 1;
  const Mabs = Math.abs(Mdeg) * D;
  const invDen = 1 / (4 * e + 0.5);
  const alpha = (1 - e) * invDen;
  const beta = 0.5 * Mabs * invDen;
  const z = Math.cbrt(beta + Math.sqrt(alpha * alpha * alpha + beta * beta));
  const s0 = z - alpha / z;
  const s = s0 - (0.078 * Math.pow(s0, 5)) / (1 + e);
  let Edeg = sgn * (Mabs + e * (3 * s - 4 * s * s * s)) * RD;

  const eDeg = e * RD;
  for (let k = 0; k < 2; k++) {
    Edeg -= (Edeg - eDeg * sin(Edeg) - Mdeg) / (1 - e * cos(Edeg));
  }
  return Edeg;
}

// Signed days from perihelion, wrapped to [-period/2, +period/2).
export function cometDt(C, t) {
  return posMod(t - C.perihelionDay + C.period / 2, C.period) - C.period / 2;
}

export function cometDaysToPerihelion(C, t) {
  return posMod(C.perihelionDay - t, C.period);
}

// Computes the comet's exact closed-ellipse heliocentric position and Sun-distance tail activity.
export function cometOrbit(C, t) {
  const dt = cometDt(C, t);
  const el = cometElements(C);
  const Mdeg = (dt / C.period) * 360;
  const Edeg = solveKeplerDeg(Mdeg, el.e);
  const cE = cos(Edeg);
  const sE = sin(Edeg);

  const along = el.a * (cE - el.e);
  const across = el.b * sE;
  const r = Math.max(el.a * (1 - el.e * cE), 0.001);

  const hx = along * el.Ux + across * el.Vx;
  const hy = along * el.Uy + across * el.Vy;
  const hz = along * el.Uz + across * el.Vz;

  const activeRadius = C.activeRadius ?? COMET_BASE.activeRadius;
  const fadeSpan = C.fadeSpan ?? COMET_BASE.fadeSpan;
  const on = r < activeRadius;
  const gate = on ? clamp((activeRadius - r) / fadeSpan, 0, 1) : 0;

  // Physical tail size depends purely on distance from the Sun r.
  const tf = on ? clamp((C.tailSunRef ?? COMET_BASE.tailSunRef) / r, 0, 1) : 0;
  const tailBase = C.tailBase ?? COMET_BASE.tailBase;
  const tailGain = C.tailGain ?? COMET_BASE.tailGain;
  const tailSize = on ? (tailBase + tailGain * Math.pow(tf, 1.35)) * gate * (C.tailScale ?? 1) : 0;

  return { dt, on, fade: gate, gate, r, hx, hy, hz, tailSize };
}

export function cometCalc(C, t, ls, er) {
  const { dt, on, gate, r, hx, hy, hz, tailSize } = cometOrbit(C, t);

  const gx = hx + er * cos(ls);
  const gy = hy + er * sin(ls);
  const gz = hz;
  const dist = Math.max(Math.hypot(gx, gy, gz), 0.001);

  const ey = gy * cos(E) - gz * sin(E);
  const ez = gy * sin(E) + gz * cos(E);
  const ra = atan2(ey, gx);
  const dec = asin(ez / dist);

  // Anti-sunward vector projected onto the local sky tangent plane at (ra, dec).
  const ty = hy * cos(E) - hz * sin(E);
  const tz = hy * sin(E) + hz * cos(E);
  const te = -sin(ra) * hx + cos(ra) * ty;
  const tn = -sin(dec) * (cos(ra) * hx + sin(ra) * ty) + cos(dec) * tz;
  const pa = atan2(te, tn);
  const fore = clamp(Math.hypot(te, tn) / r, 0, 1);
  const tv = clamp((fore - 0.05) / 0.25, 0, 1);

  const elong = acos(clamp((gx * cos(ls) + gy * sin(ls)) / dist, -1, 1));

  // Apparent brightness depends on distance from Earth (dist), smoothly gated by solar sublimation.
  const earthPower = C.earthPower ?? COMET_BASE.earthPower;
  const earthRef = C.earthRef ?? COMET_BASE.earthRef;
  const earthTerm = clamp(Math.pow(1 / dist, earthPower) * earthRef * (C.brightScale ?? 1), 0, 1);
  const bright = on ? earthTerm * gate * gate : 0;

  const comaBase = C.comaBase ?? COMET_BASE.comaBase;
  const comaGain = C.comaGain ?? COMET_BASE.comaGain;
  const comaSize = (comaBase + (comaGain * gate) / clamp(dist, 0.45, 3)) * Math.sqrt(C.tailScale ?? 1);
  const size = Math.max(comaSize, tailSize * 0.4);

  return {
    key: C.key,
    ra,
    dec,
    dist,
    r,
    pa,
    fore,
    tv,
    bright,
    comaSize,
    tailSize,
    size,
    dt,
    on,
    fade: gate,
    gate,
    elong
  };
}

export function cometVisibility(bright, sunAlt, C = COMET_BASE) {
  const visBase = C.visBase ?? COMET_BASE.visBase;
  const visGain = C.visGain ?? COMET_BASE.visGain;
  const visSpan = C.visSpan ?? COMET_BASE.visSpan;
  return clamp((visBase + visGain * Math.pow(bright, 3) - sunAlt) / visSpan, 0, 1);
}

// Apparent angular span (degrees) of a Bedrock comet billboard of given half-extent size at emitterDistance.
export function cometAngularSize(size) {
  return 2 * atan2(size, COMET_BASE.emitterDistance);
}
