import * as THREE from "three";
import { ang } from "../../core/math.js";
import { COMET_BASE } from "../../config/index.js";
import { cometVisibility, cometAngularSize } from "../../core/astronomy/index.js";
import { getCometComaTexture, getSkyCometTailTexture } from "../solar/labelSprites.js";
import { applyMaterialBlending } from "./spriteCanvas.js";
import { dir } from "./projection.js";

const COMA_RADIUS = 97;
const TAIL_RADIUS = 96.9;

const camRight = new THREE.Vector3();
const camUp = new THREE.Vector3();
const pUnit = new THREE.Vector3();
const sUnit = new THREE.Vector3();
const antiSun = new THREE.Vector3();

// Creates the coma + tail sprite pair for a comet in SkyScene, matching Bedrock's two comet particles.
export function createSkyCometSprite(scene, particleLoader = null) {
  const comaMat = new THREE.SpriteMaterial({
    map: getCometComaTexture(particleLoader),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const coma = new THREE.Sprite(comaMat);
  coma.renderOrder = 2.1;
  coma.visible = false;

  const tailMat = new THREE.SpriteMaterial({
    map: getSkyCometTailTexture(particleLoader),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const tail = new THREE.Sprite(tailMat);
  tail.renderOrder = 2;
  tail.visible = false;

  scene.add(tail, coma);
  return {
    s: coma,
    tail,
    particleLoader,
    dispose() {
      scene.remove(coma, tail);
      comaMat.dispose();
      tailMat.dispose();
    }
  };
}

export function hideSkyCometSprite(slot) {
  if (!slot) return;
  slot.s.visible = false;
  if (slot.tail) slot.tail.visible = false;
}

// Run this after the camera pose and aspect ratio are final for the frame.
export function updateComets(sprites, entries, camera, configFor, s, cometAltAz, sunAltAz) {
  camera.updateMatrixWorld(true);
  camRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  camUp.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
  sUnit.copy(dir(sunAltAz, 1)).normalize();

  for (const C of entries) {
    updateComet(sprites[C.key], configFor(C), C, s, cometAltAz[C.key], sunAltAz.alt);
  }
}

function updateComet(slot, cfg, C, s, ca, sunAlt) {
  const c = s.comets[C.key];
  const material = cfg?.material || C.material;
  applyMaterialBlending({ s: slot.s }, material);
  applyMaterialBlending({ s: slot.tail }, material);

  const comaMap = getCometComaTexture(slot.particleLoader, cfg?.image || null);
  if (slot.s.material.map !== comaMap) {
    slot.s.material.map = comaMap;
    slot.s.material.needsUpdate = true;
  }

  const [tr, tg, tb] = cfg?.tint || C.tint;
  slot.s.material.color.setRGB(tr, tg, tb);
  slot.tail.material.color.setRGB(tr, tg, tb);

  const vis = cometVisibility(c.bright, sunAlt, C);
  const comaOp = c.bright * vis;
  const tailOp = comaOp * c.tv;
  const visible = comaOp > 0.002;

  slot.s.visible = visible;
  slot.tail.visible = visible && tailOp > 0.002 && c.tailSize > 0.1;
  if (!visible) return;

  slot.s.material.opacity = comaOp;
  slot.s.position.copy(dir(ca, COMA_RADIUS));
  slot.s.scale.setScalar(ang(cometAngularSize(c.comaSize), COMA_RADIUS));

  if (!slot.tail.visible) return;

  slot.tail.material.opacity = tailOp;
  slot.tail.position.copy(dir(ca, TAIL_RADIUS));

  // Tail length comes from Sun distance (c.tailSize), foreshortened by sin(angle to sightline).
  const widthRatio = C.tailWidthRatio ?? COMET_BASE.tailWidthRatio;
  const tailW = ang(cometAngularSize(c.tailSize * widthRatio), TAIL_RADIUS);
  const tailH = ang(cometAngularSize(c.tailSize * Math.max(c.fore, 0.25)), TAIL_RADIUS);
  slot.tail.scale.set(tailW, tailH, 1);

  // Singularity-free great-circle tangent at pUnit pointing directly away from sUnit.
  pUnit.copy(dir(ca, 1)).normalize();
  antiSun.copy(pUnit).multiplyScalar(pUnit.dot(sUnit)).sub(sUnit);
  if (antiSun.lengthSq() > 1e-8) {
    antiSun.normalize();
    const sx = antiSun.dot(camRight);
    const sy = antiSun.dot(camUp);
    slot.tail.material.rotation = Math.atan2(-sx, sy);
  }
}
