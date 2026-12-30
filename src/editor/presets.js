import { PLN, COMETS } from "../config/index.js";
import { fmaxFor } from "./randomBodies.js";

// Each preset swaps the whole catalog. The home world takes the observer slot and sits at 1 AU.
function world(label, [a, e, inc, node, peri, meanLong], rgb, size, peak = 0.7) {
  const tint = rgb.map((v) => +(v / 255).toFixed(2));
  const texture = "textures/environment/planet";
  const material = "starfield:sun_moon";
  return {
    label, peak, size, tint, texture, material,
    el: [+(365.25 * a ** 1.5).toFixed(2), meanLong, peri, e, a, inc, node],
    fmax: fmaxFor(a, e),
    col: rgb.join(","),
    vis: [-8, -2],
    hires: { texture, material, size: size + 1, tint }
  };
}

const only = (keys) => Object.fromEntries(keys.map((key) => [key, PLN[key]]));

// Stock orbits, scaled so Kerbin's orbit is 1 AU and its year is 365.25 days.
const KERBOL = {
  moho: world("Moho", [0.387, 0.2, 7, 70, 85, 185.5], [170, 130, 100], 3, 0.5),
  eve: world("Eve", [0.723, 0.01, 2.1, 15, 15, 115.5], [190, 140, 255], 5, 1),
  duna: world("Duna", [1.524, 0.051, 0.06, 135.5, 135.5, 236], [225, 100, 60], 4),
  dres: world("Dres", [3.0029, 0.145, 5, 280, 10, 110.5], [165, 160, 155], 2, 0.2),
  jool: world("Jool", [5.0569, 0.05, 1.304, 52, 52, 338.2], [130, 215, 90], 5, 0.85),
  eeloo: world("Eeloo", [6.6265, 0.26, 6.15, 50, 310, 50.5], [220, 230, 235], 2, 0.15)
};

// Spacing is invented: evenly spread, near-circular, flat orbits. Talus and Tralus travel as a pair.
const CORELLIA = {
  drall: world("Drall", [1.3, 0, 0, 0, 0, 220], [190, 165, 120], 4),
  talus: world("Talus", [1.65, 0, 0, 0, 0, 340], [110, 190, 140], 4),
  tralus: world("Tralus", [1.65, 0, 0, 0, 0, 340.6], [120, 170, 210], 3.5),
  selonia: world("Selonia", [2.05, 0, 0, 0, 0, 100], [80, 150, 230], 4)
};

export const PRESETS = Object.freeze({
  "sol-light": { label: "Sol light", sun: "Sun", home: "Earth", moon: "Moon", comets: COMETS,
    planets: only(["mercury", "venus", "mars", "jupiter", "saturn"]) },
  "sol-heavy": { label: "Sol heavy", sun: "Sun", home: "Earth", moon: "Moon", comets: COMETS, planets: PLN },
  kerbol: { label: "Kerbol", sun: "Kerbol", home: "Kerbin", moon: "Mun", comets: {}, planets: KERBOL },
  corellia: { label: "Corellia", sun: "Corell", home: "Corellia", moon: "Gus Talon", comets: {}, planets: CORELLIA }
});
export const DEFAULT_PRESET = "sol-heavy";