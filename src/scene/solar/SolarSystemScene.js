import * as THREE from "three";
import { D, cos, sin } from "../../core/math.js";
import { cometOrbit, cometCalc, planetOrbit } from "../../core/astronomy/index.js";
import {
  NDC_PER_VH,
  RING_SAMPLES,
  RING_AU,
  MOON_AU,
  MOON_DISPLAY_RADIUS,
  MOON_LABEL_MAX_DISTANCE,
  BODY_SCREEN_SIZE,
  SUN_SCREEN_SIZE,
  EARTH_CUBE_SCREEN_SIZE,
  COMET_COMA_SCREEN_SIZE,
  SELECTED_SCALE,
  SUN_GLOW_RATIO,
  LABEL_HEIGHT,
  SPYGLASS_START_DISTANCE,
  SPYGLASS_FULL_DISTANCE,
  SPYGLASS_SCREEN_SIZE,
  SPYGLASS_MAX_ZOOM_BOOST,
  SPYGLASS_FALLBACK_GROWTH,
  MOON_SPYGLASS_START_DISTANCE,
  MOON_SPYGLASS_FULL_DISTANCE,
  MOON_SPYGLASS_SCREEN_SIZE,
  PLANET_ORBIT_WIDTH_PX,
  PLANET_ORBIT_SELECTED_WIDTH_PX,
  ORBIT_OPACITY,
  ORBIT_SELECTED_OPACITY,
  COMET_ORBIT_DORMANT_OPACITY,
  COMET_ORBIT_ACTIVE_OPACITY,
  COMET_ORBIT_SELECTED_OPACITY,
  TAIL_LENGTH,
  TAIL_WIDTH_RATIO,
  MIN_DISTANCE,
  FOCUS_DISTANCE,
  PICK_RADIUS_PX
} from "./solarSettings.js";
import { makeLabel, getSpyglassTexture, getMoonPhaseTexture } from "./labelSprites.js";
import { makeLine, setThickLineStyle } from "./lineHelpers.js";
import { createStarfield } from "./starfield.js";
import { SolarSkybox } from "./SolarSkybox.js";
import { ScaleProjection } from "./scaleProjection.js";
import { createBodies, disposeBodies, createSpyglassSprite, createSolarLights } from "./solarBodies.js";
import { OrbitCamera } from "./OrbitCamera.js";

const ORIGIN = Object.freeze({ x: 0, y: 0, z: 0 });
const DEFAULT_SUN_SIZE = 2.4;

function smooth01(x) {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

function smoothSpan(distance, startDist, fullDist) {
  return smooth01((startDist - distance) / (startDist - fullDist));
}

function closeZoomBoost(distance, fullDist) {
  if (distance >= fullDist) return 1;
  const t = Math.min(1, Math.max(0, (fullDist - distance) / (fullDist - MIN_DISTANCE)));
  return 1 + SPYGLASS_MAX_ZOOM_BOOST * t;
}

export class SolarSystemScene {
  constructor(canvas, catalog, particleLoader = null) {
    this.canvas = canvas;
    this.catalog = catalog;
    this.particleLoader = particleLoader;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.autoClear = false;
    this.renderer.setClearColor(0x010204);
    this.scene = new THREE.Scene();
    this.skybox = particleLoader ? new SolarSkybox(particleLoader) : null;

    this.orbitCamera = new OrbitCamera();
    this.camera = this.orbitCamera.camera;
    this.projection = new ScaleProjection();
    this.show = { orbits: true, labels: true, rings: true, comets: true };
    this.focusKey = "sun";
    this.selectedKey = null;
    this.onPick = null;

    this.pos = {};
    this.brightness = {};
    this.cometGate = {};
    this.cometTailNorm = {};
    this.bodies = [];
    this.bodyByKey = {};
    this.orbits = [];
    this.glow = null;
    this.rings = [];
    this.moonDir = new THREE.Vector3();
    this.tmp = new THREE.Vector3();
    this.awayDir = new THREE.Vector3();
    this.toCamDir = new THREE.Vector3();
    this.rightDir = new THREE.Vector3();
    this.normalDir = new THREE.Vector3();
    this.tailBasis = new THREE.Matrix4();
    this.lineResolution = new THREE.Vector2(1, 1);
    this.size = { w: 0, h: 0, dpr: 0 };

    this.spyglassSprite = createSpyglassSprite();
    this.scene.add(createSolarLights(), this.spyglassSprite);
    if (!this.skybox) this.scene.add(createStarfield());
    this.buildRings();
    this.rebuild();
    catalog.subscribe(() => this.rebuild());
    document.fonts?.ready.then(() => this.rebuild());
    this.orbitCamera.bindPointer(canvas, (x, y) => {
      const key = this.pick(x, y);
      if (key && this.onPick) this.onPick(key);
    });
  }

  // A full rebuild is fast for this number of bodies. It also prevents stale label textures.
  rebuild() {
    disposeBodies(this.scene, this.bodies, this.glow);
    const { bodies, byKey, orbits, glow } = createBodies(
      this.scene,
      this.catalog,
      this.particleLoader,
      this.lineResolution
    );
    Object.assign(this, {
      bodies,
      bodyByKey: byKey,
      orbits,
      glow,
      pos: {},
      brightness: {},
      cometGate: {},
      cometTailNorm: {}
    });
    if (!byKey[this.focusKey]) this.focusKey = "sun";
    if (this.selectedKey !== null && !byKey[this.selectedKey]) this.selectedKey = null;
    this.layout();
  }

  buildRings() {
    for (const au of RING_AU) {
      const line = makeLine(RING_SAMPLES, 0x2a4a73, 0.35, true);
      const label = makeLabel(`${au} AU`, "#6f93bd");
      this.scene.add(line, label);
      this.rings.push({ au, line, label });
    }
  }

  writeLine(line, pts) {
    if (line.isLine2) {
      const buf = line.userData.buf;
      for (let i = 0; i <= pts.length; i++) {
        this.projection.project(pts[i % pts.length], this.tmp);
        buf[i * 3] = this.tmp.x;
        buf[i * 3 + 1] = this.tmp.y;
        buf[i * 3 + 2] = this.tmp.z;
      }
      line.geometry.setPositions(buf);
      return;
    }
    const a = line.geometry.attributes.position;
    for (let i = 0; i < pts.length; i++) {
      this.projection.project(pts[i], this.tmp);
      a.setXYZ(i, this.tmp.x, this.tmp.y, this.tmp.z);
    }
    a.needsUpdate = true;
  }

  // Writes all geometry that depends on the distance scale.
  layout() {
    for (const b of this.orbits) this.writeLine(b.orbitLine, b.orbitPts);

    for (const ring of this.rings) {
      const R = this.projection.radial(ring.au);
      const a = ring.line.geometry.attributes.position;
      for (let i = 0; i < RING_SAMPLES; i++) {
        const th = (i / RING_SAMPLES) * Math.PI * 2;
        a.setXYZ(i, R * Math.cos(th), 0, R * Math.sin(th));
      }
      a.needsUpdate = true;
      ring.label.position.set(R, 0, 0);
    }
  }

  syncSkybox() {
    this.skybox?.sync();
  }

  setScale(mode) {
    if (mode !== "compressed" && mode !== "linear") return;
    this.projection.mode = mode;
    this.layout();
  }

  setVisibility(partial) {
    Object.assign(this.show, partial);
  }

  // Focus also selects the body. A dormant comet cannot take the camera.
  setFocus(key, { keepCloseZoom = false } = {}) {
    const b = this.bodyByKey[key];
    if (!b || !b.active || (b.kind === "comet" && !this.show.comets)) return false;
    const goal = FOCUS_DISTANCE[b.kind];
    if (!keepCloseZoom || this.focusKey !== key || this.orbitCamera.distanceGoal > goal) {
      this.orbitCamera.distanceGoal = goal;
    }
    this.focusKey = key;
    this.selectedKey = key;
    return true;
  }

  // Selection can differ from focus so a dormant comet can still be edited in the panel, or cleared with null.
  setSelected(key) {
    if (key === null || this.bodyByKey[key]) this.selectedKey = key;
  }

  describe(key) {
    const b = this.bodyByKey[key];
    const p = this.pos[key];
    const e = this.pos.earth;
    if (!b || !p || !e) return null;
    return {
      label: b.label,
      active: b.active,
      sunAu: Math.hypot(p.x, p.y, p.z),
      earthAu: Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z)
    };
  }

  computePositions(s) {
    const earth = { x: -s.er * cos(s.ls), y: -s.er * sin(s.ls), z: 0 };
    const cb = cos(s.bmoon);
    this.moonDir.set(cb * cos(s.lmoon), cb * sin(s.lmoon), sin(s.bmoon));

    this.pos.sun = ORIGIN;
    this.pos.earth = earth;
    for (const planet of this.catalog.planets()) this.pos[planet.key] = planetOrbit(planet, s.t);
    this.pos.moon = {
      x: earth.x + this.moonDir.x * MOON_AU,
      y: earth.y + this.moonDir.y * MOON_AU,
      z: earth.z + this.moonDir.z * MOON_AU
    };
    for (const comet of this.catalog.comets()) {
      const o = cometOrbit(comet, s.t);
      this.pos[comet.key] = { x: o.hx, y: o.hy, z: o.hz };
      this.bodyByKey[comet.key].active = o.on;
      this.cometGate[comet.key] = o.gate;
      // Normalized physical tail factor driven purely by distance from the Sun r.
      this.cometTailNorm[comet.key] = o.tailSize / 174;
      this.brightness[comet.key] = cometCalc(comet, s.t, s.ls, s.er).bright;
    }

    for (const b of this.bodies) {
      if (b.kind !== "moon") this.projection.project(this.pos[b.key], b.marker.position);
    }
    this.bodyByKey.moon.marker.position
      .set(this.moonDir.x, this.moonDir.z, -this.moonDir.y)
      .multiplyScalar(MOON_DISPLAY_RADIUS)
      .add(this.bodyByKey.earth.marker.position);
  }

  isBodyShown(b) {
    return b.active && (b.kind !== "comet" || this.show.comets);
  }

  updateCamera(dt) {
    if (!this.isBodyShown(this.bodyByKey[this.focusKey])) this.focusKey = "sun";
    this.orbitCamera.update(dt, this.bodyByKey[this.focusKey].marker.position);
  }

  showSpyglassOverlay(b, tex, tint, baseVh, targetVh, spyglass) {
    const spyVh = baseVh + (targetVh - baseVh) * spyglass;
    const starAlpha = 1 - smooth01((spyglass - 0.05) / 0.45);
    const starVh = baseVh * (1 + 0.6 * spyglass);
    b.marker.visible = starAlpha > 0.002;
    b.marker.material.opacity = starAlpha;
    b.marker.scale.set(starVh * NDC_PER_VH, starVh * NDC_PER_VH, 1);

    const spy = this.spyglassSprite;
    if (spy.material.map !== tex) {
      spy.material.map = tex;
      spy.material.needsUpdate = true;
    }
    spy.material.color.setRGB(tint[0], tint[1], tint[2]);
    spy.material.opacity = smooth01(spyglass / 0.4);
    spy.position.copy(b.marker.position);
    spy.scale.set(spyVh * NDC_PER_VH, spyVh * NDC_PER_VH, 1);
    spy.visible = true;

    b.screenVh = spyVh;
    // The 8x8 pixel-art disc occupies the center half of the 16x16 sprite canvas.
    return spyVh * 0.34;
  }

  applyPlanetSpyglass(b, baseVh, spyglass, distance) {
    const hiresTex = getSpyglassTexture(this.particleLoader, b.entry);
    const boost = closeZoomBoost(distance, SPYGLASS_FULL_DISTANCE);

    if (!hiresTex) {
      const vh = baseVh * (1 + spyglass * SPYGLASS_FALLBACK_GROWTH) * boost;
      b.marker.visible = true;
      b.marker.material.opacity = 1;
      b.marker.scale.set(vh * NDC_PER_VH, vh * NDC_PER_VH, 1);
      b.screenVh = vh;
      return vh * 0.42;
    }

    const hiresFactor = (b.entry.hires?.size ?? b.entry.size ?? 4) / 5;
    const targetVh = SPYGLASS_SCREEN_SIZE * hiresFactor * boost;
    const tint = b.entry.hires?.tint ?? [1, 1, 1];
    return this.showSpyglassOverlay(b, hiresTex, tint, baseVh, targetVh, spyglass);
  }

  applyMoonSpyglass(b, baseVh, spyglass, distance, s) {
    const phaseTex = getMoonPhaseTexture(this.particleLoader, s.ph ?? 0);
    const boost = closeZoomBoost(distance, MOON_SPYGLASS_FULL_DISTANCE);
    const targetVh = MOON_SPYGLASS_SCREEN_SIZE * boost;
    const blood = s.blood || 0;
    const tint = [1, 1 - 0.62 * blood, 1 - 0.75 * blood];
    return this.showSpyglassOverlay(b, phaseTex, tint, baseVh, targetVh, spyglass);
  }

  updateEarthCube(b, selected, isZoomTarget, distance, s) {
    const zoom = isZoomTarget ? smoothSpan(distance, SPYGLASS_START_DISTANCE, SPYGLASS_FULL_DISTANCE) : 0;
    const cubeVh =
      b.size *
      EARTH_CUBE_SCREEN_SIZE *
      (selected ? SELECTED_SCALE : 1) *
      (1 + zoom * SPYGLASS_FALLBACK_GROWTH);
    const camDist = Math.max(0.1, this.camera.position.distanceTo(b.marker.position));
    const worldSize = camDist * NDC_PER_VH * cubeVh;
    // Sidereal rotation angle: one full solar turn per day, keeping the +X prime-meridian face toward the Sun at noon.
    const siderealDeg = 360 * s.tod + 180 + s.lm;
    b.marker.visible = true;
    b.marker.rotation.y = siderealDeg * D;
    b.marker.scale.setScalar(worldSize);
    b.screenVh = cubeVh;
    return cubeVh * 0.68;
  }

  updateCometTail(b, tailNorm, gate) {
    this.awayDir.copy(b.marker.position).normalize();
    this.toCamDir.copy(this.camera.position).sub(b.marker.position).normalize();
    this.rightDir.crossVectors(this.awayDir, this.toCamDir);
    const sinTheta = this.rightDir.length();
    if (sinTheta > 1e-4) {
      this.rightDir.divideScalar(sinTheta);
      this.normalDir.crossVectors(this.rightDir, this.awayDir);
      this.tailBasis.makeBasis(this.rightDir, this.awayDir, this.normalDir);
      b.tail.quaternion.setFromRotationMatrix(this.tailBasis);
    }
    const length = Math.max(0.05, TAIL_LENGTH * tailNorm);
    const fore = Math.min(1, Math.max(0, (sinTheta - 0.05) / 0.25));
    b.tail.position.copy(b.marker.position);
    b.tail.scale.set(length * TAIL_WIDTH_RATIO, length, 1);
    b.tail.material.opacity = 0.9 * gate * fore;
  }

  updateMarkers(s) {
    const distance = this.orbitCamera.distance;
    const focused = this.bodyByKey[this.focusKey];
    const selectedAndFocused = this.selectedKey === this.focusKey ? focused : null;

    this.spyglassSprite.visible = false;

    for (const b of this.bodies) {
      const shown = this.isBodyShown(b);
      const selected = b.key === this.selectedKey;

      if (b.kind === "planet" && b.orbitLine) {
        b.orbitLine.visible = this.show.orbits;
        setThickLineStyle(
          b.orbitLine,
          selected ? ORBIT_SELECTED_OPACITY : ORBIT_OPACITY,
          selected ? PLANET_ORBIT_SELECTED_WIDTH_PX : PLANET_ORBIT_WIDTH_PX
        );
      } else if (b.kind === "comet") {
        b.tail.visible = shown;
        // Full closed comet orbits stay visible as thin hairlines even while a comet is dormant.
        b.orbitLine.visible = this.show.orbits && this.show.comets;
        b.orbitLine.material.opacity = selected
          ? COMET_ORBIT_SELECTED_OPACITY
          : shown
            ? COMET_ORBIT_ACTIVE_OPACITY
            : COMET_ORBIT_DORMANT_OPACITY;
      }

      if (!shown) {
        b.marker.visible = false;
        b.sprite.visible = false;
        b.screenVh = 0;
        continue;
      }

      const selScale = selected ? SELECTED_SCALE : 1;
      let visualHalfVh;

      if (b.isCube) {
        visualHalfVh = this.updateEarthCube(b, selected, b === selectedAndFocused, distance, s);
      } else if (b.kind === "sun") {
        const sunZoom = b === selectedAndFocused ? smoothSpan(distance, 6, 1.5) : 0;
        const sunVh = (b.size / DEFAULT_SUN_SIZE) * SUN_SCREEN_SIZE * selScale * (1 + sunZoom * 1.6);
        b.marker.visible = true;
        b.marker.material.opacity = 1;
        b.marker.scale.set(sunVh * NDC_PER_VH, sunVh * NDC_PER_VH, 1);
        b.screenVh = sunVh;
        visualHalfVh = sunVh * 0.36;

        this.glow.position.copy(b.marker.position);
        const glowScale = sunVh * SUN_GLOW_RATIO * NDC_PER_VH;
        this.glow.scale.set(glowScale, glowScale, 1);
      } else if (b.kind === "comet") {
        const br = this.brightness[b.key] ?? 0;
        const gate = this.cometGate[b.key] ?? 0;
        const tailNorm = this.cometTailNorm[b.key] ?? 0;
        const cometZoom = b === selectedAndFocused ? smoothSpan(distance, 3.5, 1.2) : 0;
        const comaVh = b.size * COMET_COMA_SCREEN_SIZE * (0.65 + 0.45 * gate) * selScale * (1 + cometZoom * 0.8);
        b.marker.visible = true;
        b.marker.material.opacity = (0.4 + 0.6 * Math.max(gate, br)) * gate;
        b.marker.scale.set(comaVh * NDC_PER_VH, comaVh * NDC_PER_VH, 1);
        b.screenVh = comaVh;
        visualHalfVh = comaVh * 0.36;
        this.updateCometTail(b, tailNorm, gate);
      } else if (b.kind === "moon") {
        const baseVh = b.size * BODY_SCREEN_SIZE * selScale;
        const spyglass =
          b === selectedAndFocused
            ? smoothSpan(distance, MOON_SPYGLASS_START_DISTANCE, MOON_SPYGLASS_FULL_DISTANCE)
            : 0;
        if (spyglass > 0) {
          visualHalfVh = this.applyMoonSpyglass(b, baseVh, spyglass, distance, s);
        } else {
          b.marker.visible = true;
          b.marker.material.opacity = 1;
          b.marker.scale.set(baseVh * NDC_PER_VH, baseVh * NDC_PER_VH, 1);
          b.screenVh = baseVh;
          visualHalfVh = baseVh * 0.42;
        }
      } else {
        const baseVh = b.size * BODY_SCREEN_SIZE * selScale;
        const spyglass =
          b === selectedAndFocused
            ? smoothSpan(distance, SPYGLASS_START_DISTANCE, SPYGLASS_FULL_DISTANCE)
            : 0;
        if (spyglass > 0) {
          visualHalfVh = this.applyPlanetSpyglass(b, baseVh, spyglass, distance);
        } else {
          b.marker.visible = true;
          b.marker.material.opacity = 1;
          b.marker.scale.set(baseVh * NDC_PER_VH, baseVh * NDC_PER_VH, 1);
          b.screenVh = baseVh;
          visualHalfVh = baseVh * 0.42;
        }
      }

      b.sprite.visible = this.show.labels && (b.kind !== "moon" || distance < MOON_LABEL_MAX_DISTANCE);
      b.sprite.position.copy(b.marker.position);
      b.sprite.center.set(0.5, -(visualHalfVh / LABEL_HEIGHT + 0.12));
    }

    for (const ring of this.rings) {
      ring.line.visible = this.show.rings;
      ring.label.visible = this.show.rings && this.show.labels;
    }
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = window.devicePixelRatio || 1;
    if (w === this.size.w && h === this.size.h && dpr === this.size.dpr) return;
    this.size = { w, h, dpr };
    this.lineResolution.set(w, h);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.orbitCamera.resize(w, h);
  }

  render(s, dt = 0.016) {
    this.resize();
    this.computePositions(s);
    this.updateCamera(dt);
    this.updateMarkers(s);
    this.renderer.clear();
    this.skybox?.draw(this.renderer, this.camera, s);
    this.renderer.render(this.scene, this.camera);
  }

  // Returns the key of the best visible body under the pointer, or null.
  pick(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    let best = null;
    let bestScore = 1;
    for (const b of this.bodies) {
      const visible = b.marker.visible || (this.spyglassSprite.visible && b.key === this.focusKey);
      if (!visible) continue;
      this.tmp.copy(b.marker.position).project(this.camera);
      if (this.tmp.z > 1) continue;
      const px = rect.left + (this.tmp.x * 0.5 + 0.5) * rect.width;
      const py = rect.top + (-this.tmp.y * 0.5 + 0.5) * rect.height;
      const hitRadius = Math.max(PICK_RADIUS_PX, ((b.screenVh || BODY_SCREEN_SIZE) * rect.height) / 2);
      const score = Math.hypot(px - clientX, py - clientY) / hitRadius;
      if (score < bestScore) {
        best = b.key;
        bestScore = score;
      }
    }
    return best;
  }
}