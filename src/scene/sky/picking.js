import * as THREE from "three";
import { D, clamp } from "../../core/math.js";
import { cometAngularSize } from "../../core/astronomy/index.js";
import { dir } from "./projection.js";

const PICK_TOLERANCE_PX = 18;
const MIN_PLANET_DISC_DEG = 0.4;

// Finds the nearest visible body within a small screen distance of the click.
// "pos" holds the altitude and azimuth of each body (the result of SkyScene.render):
// pos.pa[planetKey] and pos.pa.comets[cometKey]. The sprite maps are kept in sync with the catalog.
export function pickSky({ canvas, camera, planetSprites, cometSprites }, clientX, clientY, pos, s, { disc, md, xray }) {
  const rect = canvas.getBoundingClientRect();
  const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
  const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
  camera.updateMatrixWorld(true);
  const ray = new THREE.Vector3(nx, ny, 0.5).unproject(camera).normalize();
  const tol = (PICK_TOLERANCE_PX / rect.height) * camera.fov;

  const cands = [];
  const test = (target, p, radius) => {
    if (!p || (p.alt < 0 && !xray)) return;
    const sep = Math.acos(clamp(ray.dot(dir(p, 1)), -1, 1)) / D;
    if (sep <= Math.max(tol, radius)) cands.push({ target, sep });
  };

  test({ type: "sun" }, pos.su, disc * 0.5);
  test({ type: "moon" }, pos.mo, disc * 0.55);

  for (const key of Object.keys(planetSprites)) {
    const sprite = planetSprites[key];
    const p = pos.pa?.[key];
    if (!p || !sprite.s.visible || sprite.s.material.opacity < 0.03) continue;
    const discDeg = sprite.discDeg ?? Math.max(md * 0.5, MIN_PLANET_DISC_DEG);
    test({ type: "planet", planet: key }, p, discDeg / 2);
  }

  for (const key of Object.keys(cometSprites)) {
    const sprite = cometSprites[key];
    const p = pos.pa?.comets?.[key];
    const c = s.comets?.[key];
    if (!p || !c || !sprite.s.visible) continue;
    test({ type: "comet", comet: key }, p, cometAngularSize(c.size) * 0.3);
  }

  cands.sort((a, b) => a.sep - b.sep);
  return {
    hit: cands[0]?.target || null,
    alt: Math.asin(clamp(ray.y, -1, 1)) / D,
    az: (Math.atan2(ray.x, -ray.z) / D + 360) % 360
  };
}