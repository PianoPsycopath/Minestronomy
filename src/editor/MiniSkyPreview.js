import * as THREE from "three";
import { D, ang, clamp } from "../core/math.js";
import { E, PH } from "../config/index.js";
import { altaz } from "../core/astronomy/index.js";
import { makeSprite } from "../scene/sky/spriteCanvas.js";
import { StarboxCube } from "../scene/sky/StarboxCube.js";
import {
  drawSun,
  drawMoon,
  drawPlanet,
  drawPlanetEmissive,
  drawMoonEmissive,
  drawSunEmissive
} from "../scene/sky/bodyPainters.js";
import { createSkyCometSprite, hideSkyCometSprite, updateComets } from "../scene/sky/cometSprites.js";
import { dir } from "../scene/sky/projection.js";
import { withOwnTexture } from "../scene/sky/planetConfig.js";
import { getSpyglassTexture } from "../scene/solar/labelSprites.js";

const PREVIEW_BG = new THREE.Color(0x030711);
const DEFAULT_FOV = 24;
const FOV = {
  normal: { sun: 28, moon: 28, planet: 18, comet: 24, earth: 28 },
  constellation: { sun: 40, moon: 40, planet: 30, comet: 36, earth: 40 },
  zoomed: { sun: 16, moon: 16, planet: 8, comet: 12, earth: 18 }
};

// Miniature SkyView renderer for the right-hand Solar System inspector.
// Mirrors the three states of Bedrock's star_emitter.json: "normal", "constellation", and "zoomed".
export class MiniSkyPreview {
  constructor(canvas, captionEl, badgeEl, particleLoader) {
    this.canvas = canvas;
    this.captionEl = captionEl;
    this.badgeEl = badgeEl;
    this.particleLoader = particleLoader;
    this.mode = "normal";

    this.ren = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.scene = new THREE.Scene();
    this.scene.background = PREVIEW_BG;

    this.cam = new THREE.PerspectiveCamera(DEFAULT_FOV, 16 / 9, 0.1, 1000);
    this.cam.rotation.order = "YXZ";

    this.starbox = new StarboxCube(this.scene, particleLoader);

    this.sun = makeSprite(this.scene, 128, 128, 1);
    this.sunE = makeSprite(this.scene, 128, 128, 1.1);
    this.sunE.s.material.blending = THREE.AdditiveBlending;

    this.moon = makeSprite(this.scene, 128, 128, 3);
    this.moonE = makeSprite(this.scene, 128, 128, 3.1);
    this.moonE.s.material.blending = THREE.AdditiveBlending;

    this.planet = makeSprite(this.scene, 64, 64, 2);
    this.planetE = makeSprite(this.scene, 64, 64, 2.1);
    this.planetE.s.material.blending = THREE.AdditiveBlending;

    this.hiresMat = new THREE.SpriteMaterial({
      map: null,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending
    });
    this.hiresPlanet = new THREE.Sprite(this.hiresMat);
    this.hiresPlanet.renderOrder = 2.5;
    this.scene.add(this.hiresPlanet);

    this.cometSlot = createSkyCometSprite(this.scene, particleLoader);

    // Sunlit 3D Earth cube preview when Earth is selected.
    this.earthGroup = new THREE.Group();
    this.earthMat = new THREE.MeshLambertMaterial({ color: 0x4aa3ff });
    this.earthCube = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), this.earthMat);
    this.earthCube.rotation.order = "XYZ";
    this.earthCube.rotation.set(-E * D, 0, 0);
    this.earthSunLight = new THREE.DirectionalLight(0xffffff, 2.4);
    this.earthFillLight = new THREE.HemisphereLight(0xdcebff, 0x263552, 0.9);
    this.earthGroup.add(this.earthCube, this.earthSunLight, this.earthFillLight);
    this.scene.add(this.earthGroup);

    this.w = 0;
    this.h = 0;
    this.dpr = 0;
  }

  setMode(mode) {
    if (mode !== "normal" && mode !== "constellation" && mode !== "zoomed") return;
    this.mode = mode;
    this.starbox.setConstellationMode(mode === "constellation" || mode === "zoomed");
  }

  syncStarbox() {
    this.starbox.syncFromLoader();
  }

  hideAllBodies() {
    this.sun.s.visible = false;
    this.sunE.s.visible = false;
    this.moon.s.visible = false;
    this.moonE.s.visible = false;
    this.planet.s.visible = false;
    this.planetE.s.visible = false;
    this.hiresPlanet.visible = false;
    this.earthGroup.visible = false;
    hideSkyCometSprite(this.cometSlot);
  }

  resizeIfNeeded() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w !== this.w || h !== this.h || dpr !== this.dpr) {
      this.w = w;
      this.h = h;
      this.dpr = dpr;
      this.ren.setPixelRatio(dpr);
      this.ren.setSize(w, h, false);
      this.cam.aspect = w / h;
      this.cam.updateProjectionMatrix();
    }
  }

  bodyConfig(catalog, entry) {
    const cfgs = this.particleLoader?.configs;
    if (!cfgs) return undefined;
    // A preset body can have no config. It then takes the donor path below.
    if (!catalog.isCustom(entry.key) && cfgs[entry.key]) return withOwnTexture(this.particleLoader, entry, cfgs[entry.key]);
    const donor =
      entry.kind === "comet"
        ? cfgs.comet
        : cfgs[catalog.planets().find(p => !catalog.isCustom(p.key) && cfgs[p.key]?.image)?.key];
    if (!donor) return undefined;
    const own = this.particleLoader.textures?.[entry.texture];
    return {
      ...donor,
      ...(own && { image: own, texturePath: entry.texture }),
      material: entry.material ?? donor.material,
      tint: entry.tint ?? donor.tint
    };
  }

  setMeta(caption, badge = "") {
    if (this.captionEl && this.captionEl.textContent !== caption) {
      this.captionEl.textContent = caption;
    }
    if (this.badgeEl) {
      this.badgeEl.hidden = !badge;
      if (badge && this.badgeEl.textContent !== badge) this.badgeEl.textContent = badge;
    }
  }

  aimCamera(pos, fov) {
    const pitch = clamp(pos.alt, -89.5, 89.5);
    this.cam.rotation.set(pitch * D, -pos.az * D, 0);
    if (this.cam.fov !== fov) {
      this.cam.fov = fov;
      this.cam.updateProjectionMatrix();
    }
  }

  render(entry, s, phi, catalog) {
    if (!entry || !this.canvas.isConnected) return;
    this.resizeIfNeeded();
    this.hideAllBodies();

    const zoomed = this.mode === "zoomed";
    const fov = FOV[this.mode][entry.kind] ?? DEFAULT_FOV;
    const cfgs = this.particleLoader?.configs;
    const su = altaz(s.sun, s, phi);

    this.starbox.setConstellationMode(this.mode === "constellation" || zoomed);
    this.starbox.updateOrientation(s, phi, entry.kind === "sun" ? 0.72 : 1.0);

    if (entry.kind === "sun") {
      this.aimCamera(su, fov);
      const sunCfg = cfgs?.sun;
      this.sun.s.visible = true;
      this.sun.s.position.copy(dir(su, 100));
      this.sun.s.scale.setScalar(ang(drawSun(this.sun, sunCfg, 18.2, 45), 100));
      this.sunE.s.visible = true;
      this.sunE.s.position.copy(this.sun.s.position);
      this.sunE.s.scale.copy(this.sun.s.scale);
      drawSunEmissive(this.sunE, this.sun, sunCfg);
      const texName = (sunCfg?.texturePath || "textures/environment/sunAstrum").split("/").pop();
      this.setMeta(`${texName}.png`, su.alt < 0 ? "Below horizon" : "");
    } else if (entry.kind === "moon") {
      const mo = altaz(s.moon, s, phi);
      this.aimCamera(mo, fov);
      const moonS = { ...s, dayA: 1 };
      this.moon.s.visible = true;
      this.moon.s.position.copy(dir(mo, 98));
      this.moon.s.scale.setScalar(ang(drawMoon(this.moon, cfgs?.moon, moonS, 18.2), 98));
      this.moonE.s.position.copy(this.moon.s.position);
      this.moonE.s.scale.copy(this.moon.s.scale);
      this.moonE.s.visible = drawMoonEmissive(this.moonE, cfgs?.moon, moonS);
      const texName = (cfgs?.moon?.texturePath || "textures/environment/moon_phasesASTRUM").split("/").pop();
      this.setMeta(`${texName}.png • ${PH[s.ph]}`, s.blood > 0.05 ? "Blood Moon" : s.eclipse > 0.05 ? "Solar Eclipse" : "");
    } else if (entry.kind === "planet") {
      const pState = s.pl[entry.key];
      if (!pState) return;
      const pa = altaz(pState, s, phi);
      this.aimCamera(pa, fov);
      const pcfg = this.bodyConfig(catalog, entry);
      const hiresTex = zoomed ? getSpyglassTexture(this.particleLoader, entry) : null;

      if (zoomed && hiresTex) {
        if (this.hiresMat.map !== hiresTex) {
          this.hiresMat.map = hiresTex;
          this.hiresMat.needsUpdate = true;
        }
        const tint = entry.hires?.tint || [1, 1, 1];
        this.hiresMat.color.setRGB(tint[0], tint[1], tint[2]);
        this.hiresMat.opacity = 1;
        this.hiresPlanet.position.copy(dir(pa, 99));
        const hiresScale = ((entry.hires?.size ?? entry.size ?? 4) / 5) * 4.4;
        this.hiresPlanet.scale.setScalar(ang(clamp(hiresScale, 2.2, 5.2), 99));
        this.hiresPlanet.visible = true;
        const hiresName = (entry.hires?.texture || `planet_${entry.key}`).split("/").pop();
        this.setMeta(`${hiresName}.png (spyglass)`, pa.alt < 0 ? "Below horizon" : "");
      } else {
        // Preview against a dark night sky (sunAlt = -18) so edits to color and size are always visible.
        const brightFloor = { ...s, pl: { ...s.pl, [entry.key]: { ...pState, bright: Math.max(pState.bright, 0.55) } } };
        this.planet.s.visible = true;
        this.planet.s.position.copy(dir(pa, 99));
        drawPlanet(this.planet, entry, pcfg, brightFloor, -18);
        const scaleFactor = (entry.billboardSize?.[0] || entry.size || 4) / 4;
        const discDeg = zoomed ? clamp(scaleFactor * 2.4, 1.4, 4.2) : Math.max(scaleFactor * 3.4, 2.2);
        this.planet.s.scale.setScalar(ang(discDeg, 99));
        this.planetE.s.position.copy(this.planet.s.position);
        this.planetE.s.scale.copy(this.planet.s.scale);
        this.planetE.s.visible = drawPlanetEmissive(this.planetE, entry, pcfg, this.planet.s.material.opacity);
        const lowName = (pcfg?.texturePath || entry.texture || "planet").split("/").pop();
        this.setMeta(
          zoomed ? `${lowName}.png (custom spyglass)` : `${lowName}.png`,
          pa.alt < 0 ? "Below horizon" : ""
        );
      }
    } else if (entry.kind === "comet") {
      const cState = s.comets[entry.key];
      if (!cState) return;
      const ca = altaz(cState, s, phi);
      this.aimCamera(ca, fov);

      const dormant = !cState.on || cState.bright < 0.03;
      const tailScale = entry.tailScale ?? 1;
      const previewC = dormant
        ? {
            ...cState,
            on: true,
            bright: 0.85,
            fore: Math.max(cState.fore, 0.55),
            tv: 1,
            comaSize: 38 * Math.sqrt(tailScale),
            tailSize: 105 * tailScale
          }
        : { ...cState, bright: Math.max(cState.bright, 0.25), tv: Math.max(cState.tv, 0.35) };
      const previewS = { ...s, comets: { ...s.comets, [entry.key]: previewC } };

      updateComets(
        { [entry.key]: this.cometSlot },
        [entry],
        this.cam,
        () => this.bodyConfig(catalog, entry),
        previewS,
        { [entry.key]: ca },
        su
      );
      // Keep the preview visible even when the main clock is in daytime.
      if (this.cometSlot.s.visible || previewC.bright > 0) {
        this.cometSlot.s.visible = true;
        this.cometSlot.s.material.opacity = previewC.bright;
        this.cometSlot.tail.visible = previewC.tailSize > 0.1;
        this.cometSlot.tail.material.opacity = previewC.bright * previewC.tv;
      }
      this.setMeta("comet_coma.png + comet_tail.png", dormant ? "Dormant • Preview" : ca.alt < 0 ? "Below horizon" : "");
    } else if (entry.kind === "earth") {
      const lookPos = { alt: clamp(phi, -75, 75), az: 0 };
      this.aimCamera(lookPos, fov);
      const forward = dir(lookPos, 6);
      this.earthGroup.visible = true;
      this.earthCube.position.copy(forward);
      this.earthMat.color.set(entry.color || "#4aa3ff");
      this.earthCube.rotation.y = (360 * s.tod + 180 + s.lm) * D;
      const cubeScale = clamp((entry.size || 1) * 0.85, 0.4, 1.5);
      this.earthCube.scale.setScalar(cubeScale);
      this.earthSunLight.position.copy(dir(su, 20));
      this.setMeta("Observer Cube • 23.5° Tilt", `Lat ${phi.toFixed(1)}°`);
    }

    this.ren.render(this.scene, this.cam);
  }
}