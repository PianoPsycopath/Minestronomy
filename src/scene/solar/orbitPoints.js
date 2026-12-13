import { cos, sin, D } from "../../core/math.js";
import { planetOrbit, solarTerms } from "../../core/astronomy/index.js";
import { ORBIT_SAMPLES, COMET_SAMPLES } from "./solarSettings.js";

const DAYS_PER_YEAR = 365.25;
const ACTIVE_ARC_SAMPLES = 120;
const APHELION_HALF_SAMPLES = (COMET_SAMPLES - ACTIVE_ARC_SAMPLES) / 2;

export function planetOrbitPoints(planet) {
  return Array.from({ length: ORBIT_SAMPLES }, (_, i) => planetOrbit(planet, (i / ORBIT_SAMPLES) * planet.el[0]));
}

// The model moves the Sun around the Earth. The Earth position is the opposite of the Sun direction.
export function earthOrbitPoints() {
  return Array.from({ length: ORBIT_SAMPLES }, (_, i) => {
    const { ls, er } = solarTerms((i / ORBIT_SAMPLES) * DAYS_PER_YEAR);
    return { x: -er * cos(ls), y: -er * sin(ls), z: 0 };
  });
}

// Solves Barker's equation for tan(true anomaly / 2).
function tanHalfAnomaly(w) {
  const c = Math.cbrt(Math.abs(w) / 2 + Math.sqrt((w * w) / 4 + 1));
  return Math.sign(w) * (c - 1 / c);
}

function hermite(uA, duA, uB, duB, span, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * uA +
    (t3 - 2 * t2 + t) * (duA * span) +
    (-2 * t3 + 3 * t2) * uB +
    (t3 - t2) * (duB * span)
  );
}

// Builds the full closed 3D orbit of a comet.
// Over the active window it matches cometOrbit() identically; across the outer arc it closes C1-smoothly
// in Binet's variable u = 1 / r through the comet's Keplerian aphelion.
export function cometOrbitPoints(C) {
  const q = Math.max(C.q, 1e-4);
  const offset = C.orbitOffset || 0;
  const span = Math.max(1, (C.window ?? C.period / 2) - 1e-3);
  const nuAt = (dt) => 2 * Math.atan(tanHalfAnomaly(C.rate * (dt + offset)));

  const nuNeg = nuAt(-span);
  const nuPos = nuAt(span);
  const uParab = (nu) => (1 + Math.cos(nu)) / (2 * q);
  const duParab = (nu) => -Math.sin(nu) / (2 * q);

  const uPos = uParab(nuPos);
  const duPos = duParab(nuPos);
  const uNeg = uParab(nuNeg);
  const duNeg = duParab(nuNeg);
  const spanOut = Math.PI - nuPos;
  const spanIn = Math.PI + nuNeg;

  const semiMajor = Math.cbrt((C.period / DAYS_PER_YEAR) ** 2);
  const keplerAphelion = 2 * semiMajor - q;
  const uKepler = keplerAphelion > q ? 1 / keplerAphelion : Infinity;
  // Keeps u(nu) > 0 and strictly monotone between both window boundaries and aphelion.
  const uAphelion = Math.min(uKepler, uPos + (duPos * spanOut) / 3, uNeg - (duNeg * spanIn) / 3);

  const pointAt = (nuRad, r) => {
    const uRad = nuRad + C.uOffset * D;
    const cu = Math.cos(uRad);
    const su = Math.sin(uRad);
    return {
      x: r * (C.P[0] * cu + C.Q[0] * su),
      y: r * (C.P[1] * cu + C.Q[1] * su),
      z: r * su * C.Q[2]
    };
  };

  const pts = [];

  // 1. Active perihelion arc: nuNeg -> nuPos
  for (let i = 0; i < ACTIVE_ARC_SAMPLES; i++) {
    const nu = nuNeg + ((nuPos - nuNeg) * i) / ACTIVE_ARC_SAMPLES;
    pts.push(pointAt(nu, 1 / uParab(nu)));
  }

  // 2. Outbound arc to aphelion: nuPos -> PI (clustered toward aphelion for high-eccentricity hairpins)
  for (let i = 0; i < APHELION_HALF_SAMPLES; i++) {
    const f = i / APHELION_HALF_SAMPLES;
    const t = Math.sin((f * Math.PI) / 2);
    const nu = nuPos + spanOut * t;
    pts.push(pointAt(nu, 1 / hermite(uPos, duPos, uAphelion, 0, spanOut, t)));
  }

  // 3. Inbound arc from aphelion: PI -> 2*PI + nuNeg (clustered near aphelion at i = 0)
  for (let i = 0; i < APHELION_HALF_SAMPLES; i++) {
    const f = i / APHELION_HALF_SAMPLES;
    const t = 1 - Math.cos((f * Math.PI) / 2);
    const nu = Math.PI + spanIn * t;
    pts.push(pointAt(nu, 1 / hermite(uAphelion, 0, uNeg, duNeg, spanIn, t)));
  }

  return pts;
}
