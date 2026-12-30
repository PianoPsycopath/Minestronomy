import { $ } from "./dom.js";
import { zToLatitude } from "../core/astronomy/index.js";

const DISC_DEG = 18.2; // sun and moon
const PLANET_DISC = 0.9;

// Reads the observer setting and adds the fixed disc sizes.
export function readObserver() {
  const Z = +$("z").value;
  return { Z, phi: zToLatitude(Z), disc: DISC_DEG, md: PLANET_DISC };
}