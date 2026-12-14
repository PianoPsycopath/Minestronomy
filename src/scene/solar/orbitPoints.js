import { cos, sin } from "../../core/math.js";
import { planetOrbit, solarTerms, cometElements } from "../../core/astronomy/index.js";
import { ORBIT_SAMPLES, COMET_SAMPLES } from "./solarSettings.js";

const DAYS_PER_YEAR = 365.25;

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

// Equal steps in eccentric anomaly cluster points naturally around both perihelion and aphelion.
export function cometOrbitPoints(C) {
  const el = cometElements(C);
  return Array.from({ length: COMET_SAMPLES }, (_, i) => {
    const E = (i / COMET_SAMPLES) * Math.PI * 2;
    const along = el.a * (Math.cos(E) - el.e);
    const across = el.b * Math.sin(E);
    return {
      x: along * el.Ux + across * el.Vx,
      y: along * el.Uy + across * el.Vy,
      z: along * el.Uz + across * el.Vz
    };
  });
}
