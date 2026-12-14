import * as THREE from "three";
import { E } from "../../config/index.js";
import { D } from "../../core/math.js";
import {
  makeLabel,
  getGlowTexture,
  getPlanetSpriteTexture,
  getSunSpriteTexture,
  getCometComaTexture,
  getCometTailTexture
} from "./labelSprites.js";
import { makeLine, makeThickLoop } from "./lineHelpers.js";
import { planetOrbitPoints, earthOrbitPoints, cometOrbitPoints } from "./orbitPoints.js";
import {
  ORBIT_SAMPLES,
  COMET_SAMPLES,
  PLANET_ORBIT_WIDTH_PX,
  ORBIT_OPACITY,
  COMET_ORBIT_DORMANT_OPACITY
} from "./solarSettings.js";

const DEFAULT_SUN_HEX = "#ffd84a";
const COMET_MARKER_SIZE = 1;

const GLOW_RENDER_ORDER = 4;
const TAIL_RENDER_ORDER = 5;
const MARKER_RENDER_ORDER = 6;
const COMET_COMA_RENDER_ORDER = 7;
const SPYGLASS_RENDER_ORDER = 8;

// Crops comet_tail.png (256x1024) around its upper plume and anchors local (0,0,0) at its bright root (y=502).
function makeCometTailGeometry() {
  const geo = new THREE.PlaneGeometry(1, 1.1);
  geo.translate(0, 0.448, 0);
  const uv = geo.attributes.uv;
  const u0 = 0.16;
  const u1 = 0.84;
  const vBottom = 1 - 545 / 1024;
  const vTop = 1 - 80 / 1024;
  uv.setXY(0, u0, vTop);
  uv.setXY(1, u1, vTop);
  uv.setXY(2, u0, vBottom);
  uv.setXY(3, u1, vBottom);
  uv.needsUpdate = true;
  return geo;
}

// Shared geometries live for the lifetime of the page; body disposal must not free them.
const EARTH_CUBE = new THREE.BoxGeometry(1, 1, 1);
const TAIL_QUAD = makeCometTailGeometry();

// Lights only affect MeshLambertMaterial (Earth's rotating blue cube); sprites and lines stay unlit.
export function createSolarLights() {
  const group = new THREE.Group();
  const sunLight = new THREE.PointLight(0xffffff, 0.72 * Math.PI, 0, 0);
  const skyFill = new THREE.HemisphereLight(0xe8f2ff, 0x3b4d70, 0.42 * Math.PI);
  group.add(sunLight, skyFill);
  return group;
}

const fixedDef = (entry) => ({
  key: entry.key,
  label: entry.label,
  kind: entry.kind === "earth" ? "planet" : entry.kind,
  isCube: entry.kind === "earth",
  color: entry.color,
  size: entry.size,
  entry
});

const planetDef = (entry) => ({
  key: entry.key,
  label: entry.label,
  kind: "planet",
  isCube: false,
  color: `rgb(${entry.col})`,
  size: entry.size / 4,
  entry
});

const cometDef = (entry) => ({
  key: entry.key,
  label: `${entry.label} Comet`,
  kind: "comet",
  isCube: false,
  color: `rgb(${entry.tint.map((c) => Math.round(255 * c)).join(",")})`,
  size: COMET_MARKER_SIZE * Math.sqrt(entry.tailScale ?? 1),
  entry
});

function bodyDefinitions(catalog) {
  const earth = catalog.get("earth");
  // Sorting by semi-major axis puts custom planets in distance order in the list.
  const ranked = [
    ...catalog.planets().map((entry) => ({ entry, au: entry.el[4] })),
    { entry: earth, au: 1 }
  ].sort((a, b) => a.au - b.au);

  const defs = [fixedDef(catalog.get("sun"))];
  for (const { entry } of ranked) {
    defs.push(entry === earth ? fixedDef(entry) : planetDef(entry));
    if (entry === earth) defs.push(fixedDef(catalog.get("moon")));
  }
  for (const entry of catalog.comets()) defs.push(cometDef(entry));
  return defs;
}

function createScreenSprite(map, renderOrder, options) {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      sizeAttenuation: false,
      ...options
    })
  );
  sprite.renderOrder = renderOrder;
  return sprite;
}

function createSunMarker(particleLoader, def, color) {
  const tex = getSunSpriteTexture(particleLoader);
  const tint = def.color.toLowerCase() === DEFAULT_SUN_HEX ? 0xffffff : color;
  return createScreenSprite(tex, MARKER_RENDER_ORDER, {
    color: tint,
    blending: THREE.NormalBlending
  });
}

function createEarthCube(color) {
  const mesh = new THREE.Mesh(EARTH_CUBE, new THREE.MeshLambertMaterial({ color }));
  // XYZ order spins around the local Y polar axis first, then tilts the north pole 23.5 deg toward celestial north (-Z).
  mesh.rotation.order = "XYZ";
  mesh.rotation.set(-E * D, 0, 0);
  return mesh;
}

function createPlanetMarker(particleLoader, def, color) {
  const texPath = def.kind === "planet" ? def.entry.texture : "textures/environment/planet";
  const tex = getPlanetSpriteTexture(particleLoader, texPath);
  return createScreenSprite(tex, MARKER_RENDER_ORDER, {
    color,
    blending: THREE.AdditiveBlending
  });
}

function createCometComa(particleLoader, color) {
  return createScreenSprite(getCometComaTexture(particleLoader), COMET_COMA_RENDER_ORDER, {
    color,
    blending: THREE.AdditiveBlending
  });
}

function createSunGlow(def, color) {
  const tint = def.color.toLowerCase() === DEFAULT_SUN_HEX ? 0xffffff : color;
  return createScreenSprite(getGlowTexture(), GLOW_RENDER_ORDER, {
    color: tint,
    blending: THREE.AdditiveBlending
  });
}

// Single overlay sprite used when a selected planet or the Moon is zoomed into spyglass view.
export function createSpyglassSprite() {
  const sprite = createScreenSprite(null, SPYGLASS_RENDER_ORDER, {
    blending: THREE.NormalBlending
  });
  sprite.visible = false;
  return sprite;
}

function createCometTail(particleLoader, color) {
  const mesh = new THREE.Mesh(
    TAIL_QUAD,
    new THREE.MeshBasicMaterial({
      map: getCometTailTexture(particleLoader),
      color,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    })
  );
  mesh.renderOrder = TAIL_RENDER_ORDER;
  return mesh;
}

function createBodyMarker(particleLoader, def, color) {
  if (def.kind === "sun") return createSunMarker(particleLoader, def, color);
  if (def.isCube) return createEarthCube(color);
  if (def.kind === "comet") return createCometComa(particleLoader, color);
  return createPlanetMarker(particleLoader, def, color);
}

// Creates the markers/cube, labels, tails, and closed orbit lines of all bodies and adds them to the scene.
export function createBodies(scene, catalog, particleLoader, lineResolution) {
  const bodies = [];
  const byKey = {};
  const orbits = [];
  let glow = null;

  for (const def of bodyDefinitions(catalog)) {
    const color = new THREE.Color(def.color);
    const body = {
      ...def,
      active: true,
      screenVh: 0,
      marker: createBodyMarker(particleLoader, def, color),
      sprite: makeLabel(def.label, def.color)
    };
    scene.add(body.marker, body.sprite);

    if (def.kind === "sun") {
      glow = createSunGlow(def, color);
      scene.add(glow);
    }

    if (def.kind === "planet") {
      body.orbitPts = def.key === "earth" ? earthOrbitPoints() : planetOrbitPoints(def.entry);
      body.orbitLine = makeThickLoop(ORBIT_SAMPLES, color, ORBIT_OPACITY, PLANET_ORBIT_WIDTH_PX, lineResolution);
      scene.add(body.orbitLine);
      orbits.push(body);
    }

    if (def.kind === "comet") {
      body.tail = createCometTail(particleLoader, color);
      body.orbitPts = cometOrbitPoints(def.entry);
      body.orbitLine = makeLine(COMET_SAMPLES, color, COMET_ORBIT_DORMANT_OPACITY, true);
      body.active = false;
      scene.add(body.tail, body.orbitLine);
      orbits.push(body);
    }

    bodies.push(body);
    byKey[def.key] = body;
  }

  return { bodies, byKey, orbits, glow };
}

function disposeObject(scene, object) {
  scene.remove(object);
  object.material.dispose();
  if (object.isLine || object.isLine2) object.geometry.dispose();
}

// Only each body's label CanvasTexture is unique; all body, comet, and glow textures and meshes are shared.
export function disposeBodies(scene, bodies, glow) {
  for (const body of bodies) {
    body.sprite.material.map?.dispose();
    for (const object of [body.marker, body.sprite, body.orbitLine, body.tail]) {
      if (object) disposeObject(scene, object);
    }
  }
  if (glow) disposeObject(scene, glow);
}
