import * as THREE from "three";
import { D, clamp, lerp, ang } from "../../core/math.js";
import { eq, altaz, getTargetAltAz } from "../../core/astronomy/index.js";
import { makeSprite } from "./spriteCanvas.js";
import { StarboxCube } from "./StarboxCube.js";
import { drawMoon, drawSun, drawPlanet, drawPlanetEmissive, drawMoonEmissive, drawSunEmissive } from "./bodyPainters.js";
import { Bloom } from "./bloom.js";
import { createSkyCometSprite, hideSkyCometSprite, updateComets } from "./cometSprites.js";
import { createReticle, createCardinalLabels, createGuideLine, updateGuideLine } from "./guides.js";
import { pickSky } from "./picking.js";
import { withOwnTexture } from "./planetConfig.js";
import { dir } from "./projection.js";
import { getSpyglassTexture } from "../solar/labelSprites.js";

const MIN_PLANET_DISC_DEG = 0.4;
const PLANET_TEXTURE = "textures/environment/planet";
const LENS_MIN_DISC_DEG = 1; // a smaller disc cannot show the surface detail

const DAY_SKY = [0.471, 0.655, 1.0];
const WARM_AMBER = [1.0, 0.6, 0.28];
const WARM_ROSE = [0.9, 0.36, 0.5];
const smooth01 = (x) => x * x * (3 - 2 * x);

const blankCache = new WeakMap();
function isBlankImage(img) {
  if (!img || !img.width) return true;
  if (blankCache.has(img)) return blankCache.get(img);
  let blank = false;
  try {
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0, 32, 32);
    const d = g.getImageData(0, 0, 32, 32).data;
    blank = true;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 8) { blank = false; break; }
  } catch {
    blank = false; 
  }
  blankCache.set(img, blank);
  return blank;
}

let loggedSun = false;
function pickSunCfg(cfgs) {
  if (!cfgs) return undefined;
  let chosen = cfgs.sun;
  if (!chosen?.image || isBlankImage(chosen.image)) {
    const alt = Object.entries(cfgs).find(([k, v]) => k !== "sun" && /sun/i.test(k) && v?.image && !isBlankImage(v.image));
    if (alt) chosen = alt[1];
  }
  if (!loggedSun) {
    loggedSun = true;
    let stats = "n/a";
    try {
      const im = chosen?.image;
      const c = document.createElement("canvas");
      c.width = c.height = 32;
      const g = c.getContext("2d");
      g.drawImage(im, 0, 0, 32, 32);
      const d = g.getImageData(0, 0, 32, 32).data;
      let n = 0, r = 0, gg = 0, b = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 8) { n++; r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
      stats = n ? `opaque=${((n / 1024) * 100).toFixed(0)}% avgRGB=${(r / n) | 0},${(gg / n) | 0},${(b / n) | 0}` : "none";
    } catch {}
    console.info("[sky] sun cfg: material=", chosen?.material, "uv=", JSON.stringify(chosen?.uv), "pixels:", stats);
    console.info("[sky] particle config keys:", Object.keys(cfgs), "| sun image:", chosen?.image ? `${chosen.image.width}x${chosen.image.height}` : "none", "| blank:", isBlankImage(chosen?.image));
  }
  return chosen;
}

const planetBillboardScale = (body) => (body.billboardSize?.[0] || body.size) / 4;

export class SkyScene {
  constructor(canvas, particleLoader, catalog = null) {
    this.cv = canvas;
    this.particleLoader = particleLoader;
    this.catalog = catalog;
    this.ren = new THREE.WebGLRenderer({ canvas: this.cv, antialias: true });
    this.bloom = new Bloom(this.ren, { threshold: 1.5, strength: 0.6, whiten: 0.06 });
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(70, 1, 0.1, 1000);
    this.cam.rotation.order = "YXZ";
    this.bg = new THREE.Color();

    this.groundMat = new THREE.MeshBasicMaterial({ color: 0x0d1612, transparent: true, opacity: 1.0 });
    this.ground = new THREE.Mesh(new THREE.CircleGeometry(400, 48), this.groundMat);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.y = -0.3;
    this.scene.add(this.ground);

    this.starbox = new StarboxCube(this.scene, particleLoader);

    this.SUN = makeSprite(this.scene, 128, 128, 1);
    this.SUN_E = makeSprite(this.scene, 128, 128, 1.1);
    this.SUN_E.s.material.blending = THREE.AdditiveBlending;
    this.MOON = makeSprite(this.scene, 128, 128, 3);
    this.MOON_E = makeSprite(this.scene, 128, 128, 3.1);
    this.MOON_E.s.material.blending = THREE.AdditiveBlending;
    this.MOON_E.s.visible = false;
    this.PS = {};
    this.PE = {}; // emissive layers of the planets (MER green channel)
    this.CS = {};
    this.planetList = null;
    this.cometList = null;

    this.RETICLE = createReticle(this.scene);

    this.ECL = createGuideLine(this.scene, 0xe0a040);
    this.EQU = createGuideLine(this.scene, 0x6aa0e0);
    this.eclPts = [];
    this.equPts = [];
    for (let i = 0; i <= 360; i += 2) {
      this.eclPts.push(eq(i, 0));
      this.equPts.push({ ra: i, dec: 0 });
    }

    createCardinalLabels(this.scene);

    if (catalog) {
      this.syncBodies(catalog);
      this.unsubscribeCatalog = catalog.subscribe(() => this.syncBodies(catalog));
    }
  }

  get starboxFaces() {
    return this.starbox.faces;
  }

  syncStarboxTexturesFromLoader() {
    this.starbox.syncFromLoader();
  }

  pick(clientX, clientY, pos, s, options) {
    return pickSky(
      { canvas: this.cv, camera: this.cam, planetSprites: this.PS, cometSprites: this.CS },
      clientX,
      clientY,
      pos,
      s,
      options
    );
  }

  syncBodies(catalog) {
    const planets = catalog.planets();
    if (planets !== this.planetList) {
      this.planetList = planets;
      this.reconcileSprites(this.PS, planets, () => makeSprite(this.scene, 64, 64, 2));
      this.reconcileSprites(this.PE, planets, () => {
        const layer = makeSprite(this.scene, 64, 64, 2.1);
        layer.s.material.blending = THREE.AdditiveBlending;
        layer.s.visible = false;
        return layer;
      });
    }
    const comets = catalog.comets();
    if (comets !== this.cometList) {
      this.cometList = comets;
      this.reconcileSprites(this.CS, comets, () => createSkyCometSprite(this.scene, this.particleLoader));
    }
  }

  reconcileSprites(sprites, entries, create) {
    const keys = new Set(entries.map((entry) => entry.key));
    for (const key of Object.keys(sprites)) {
      if (keys.has(key)) continue;
      const slot = sprites[key];
      if (slot.dispose) {
        slot.dispose();
      } else {
        this.scene.remove(slot.s);
        slot.s.material.dispose();
        slot.tex.dispose();
      }
      delete sprites[key];
    }
    for (const key of keys) sprites[key] ??= create();
  }

  bodyConfig(catalog, cfgs, body) {
    const own = !catalog.isCustom(body.key) ? cfgs?.[body.key] : undefined;
    if (own) return withOwnTexture(this.particleLoader, body, own);

    if (body.kind === "comet") {
      const donor = cfgs?.comet;
      return donor && { ...donor, material: body.material ?? donor.material, tint: body.tint ?? donor.tint };
    }

    // Preset and custom planets have no particle JSON. They use a solid disc, not the additive glow.
    // No MER image: the emissive layer can hide the disc behind bloom.
    const textures = this.particleLoader?.textures ?? {};
    const path = textures[body.texture] ? body.texture : PLANET_TEXTURE;
    // The catalog material is for the game export. It blends additively in this preview.
    return { image: textures[path], material: "particles_alpha", tint: body.tint, disc: true };
  }

  // The texture source is the same as for the Zoomed preview in the Solar tab.
  // Returns a copy. The shared particle config and the texture of each body must not change.
  // The detailed texture is a solid surface. It has no glow and no shared MER map.
  hiresConfig(body, cfg) {
    const image = getSpyglassTexture(this.particleLoader, body)?.image;
    if (!image?.width) return cfg;
    return { ...cfg, image, merImage: undefined, material: "particles_alpha", disc: true, hires: true };
  }

  updateBackground(sunAlt) {
    const sm = smooth01(clamp((sunAlt + 14) / 22, 0, 1));
    let r = DAY_SKY[0] * sm;
    let g = DAY_SKY[1] * sm;
    let b = DAY_SKY[2] * sm;

    const bell = Math.exp(-((sunAlt / 4.5) ** 2));
    const gate = clamp((sunAlt + 9) / 3, 0, 1) * clamp((10 - sunAlt) / 4, 0, 1);
    const w = bell * gate * 0.6;
    if (w > 0.001) {
      const rose = clamp((0 - sunAlt) / 6, 0, 1); 
      const lum = 0.25 + 0.75 * sm; 
      r = lerp(r, lerp(WARM_AMBER[0], WARM_ROSE[0], rose) * lum, w);
      g = lerp(g, lerp(WARM_AMBER[1], WARM_ROSE[1], rose) * lum, w);
      b = lerp(b, lerp(WARM_AMBER[2], WARM_ROSE[2], rose) * lum, w);
    }
    this.bg.setRGB(r, g, b, THREE.SRGBColorSpace);
    this.scene.background = this.bg;
  }

  updateReticle(trackedTarget, s, phi, disc) {
    if (!trackedTarget) {
      this.RETICLE.s.visible = false;
      return;
    }
    const tPos = getTargetAltAz(trackedTarget, s, phi);
    if (!tPos) {
      this.RETICLE.s.visible = false;
      return;
    }
    this.RETICLE.s.visible = true;
    this.RETICLE.s.position.copy(dir(tPos, 96));
    this.RETICLE.s.scale.setScalar(ang(Math.max(disc * 2.2, 6), 96));
  }

  updateCamera(yaw, pitch, fov) {
    this.cam.rotation.set(pitch * D, -yaw * D, 0);
    this.cam.fov = fov;
    this.cam.updateProjectionMatrix();

    const w = window.innerWidth;
    const h = window.innerHeight;
    if (this.cv.width !== w * devicePixelRatio || this.cv.height !== h * devicePixelRatio) {
      this.ren.setPixelRatio(devicePixelRatio);
      this.ren.setSize(w, h, false);
      this.cam.aspect = w / h;
      this.cam.updateProjectionMatrix();
    }
  }

  render(s, phi, options) {
    const { disc, md, showEcl, showEqu, xray, yaw, pitch, fov, trackedTarget, lens } = options;
    const catalog = options.catalog ?? this.catalog;
    const cfgs = this.particleLoader?.configs;

    const su = altaz(s.sun, s, phi);
    const mo = altaz(s.moon, s, phi);
    this.syncBodies(catalog);
    const planets = catalog.planets();
    // Only bodies that calc() produced for this frame are drawn and pickable.
    const livePlanets = planets.filter((p) => s.pl[p.key]);
    const liveComets = catalog.comets().filter((C) => s.comets[C.key]);

    const pa = {};
    for (const p of livePlanets) pa[p.key] = altaz(s.pl[p.key], s, phi);

    this.updateBackground(su.alt);
    this.groundMat.opacity = xray ? 0.25 : 1.0;
    const starOpacity = Math.max(s.night, smooth01(clamp((-su.alt - 6) / 6, 0, 1)));
    this.starbox.setConstellationMode(options.showConstellations);
    this.starbox.updateOrientation(s, phi, starOpacity);

    this.SUN.s.position.copy(dir(su, 100));
    const sunCfg = pickSunCfg(cfgs);
    this.SUN.s.scale.setScalar(ang(drawSun(this.SUN, sunCfg, disc, su.alt), 100));
    this.SUN_E.s.position.copy(this.SUN.s.position);
    this.SUN_E.s.scale.copy(this.SUN.s.scale);
    drawSunEmissive(this.SUN_E, this.SUN, sunCfg);

    for (const p of planets) {
      const sprite = this.PS[p.key];
      if (!pa[p.key]) {
        sprite.s.visible = false;
        sprite.s.material.opacity = 0;
        if (this.PE[p.key]) this.PE[p.key].s.visible = false;
        continue;
      }
      sprite.s.visible = true;
      sprite.s.position.copy(dir(pa[p.key], 99));
      let discDeg = Math.max(md * planetBillboardScale(p) * 2, MIN_PLANET_DISC_DEG);
      let pcfg = this.bodyConfig(catalog, cfgs, p);
      if (lens) pcfg = this.hiresConfig(p, pcfg);
      drawPlanet(sprite, p, pcfg, s, su.alt);
      if (pcfg?.hires) {
        const ratio = (p.hires?.size ?? p.size) / p.size || 1;
        discDeg = Math.max(discDeg * ratio, LENS_MIN_DISC_DEG);
      }
      sprite.discDeg = discDeg; // read by picking
      sprite.s.scale.setScalar(ang(discDeg, 99));

      const layer = this.PE[p.key];
      if (layer) {
        layer.s.position.copy(sprite.s.position);
        layer.s.scale.copy(sprite.s.scale);
        layer.s.visible = drawPlanetEmissive(layer, p, pcfg, sprite.s.material.opacity);
      }
    }

    this.MOON.s.position.copy(dir(mo, 98));
    this.MOON.s.scale.setScalar(ang(drawMoon(this.MOON, cfgs?.moon, s, disc), 98));
    this.MOON_E.s.position.copy(this.MOON.s.position);
    this.MOON_E.s.scale.copy(this.MOON.s.scale);
    this.MOON_E.s.visible = drawMoonEmissive(this.MOON_E, cfgs?.moon, s);

    this.updateReticle(trackedTarget, s, phi, disc);

    this.ECL.visible = showEcl;
    this.EQU.visible = showEqu;
    if (showEcl) updateGuideLine(this.ECL, this.eclPts, s, phi);
    if (showEqu) updateGuideLine(this.EQU, this.equPts, s, phi);

    this.updateCamera(yaw, pitch, fov);

    pa.comets = {};
    for (const C of liveComets) pa.comets[C.key] = altaz(s.comets[C.key], s, phi);
    for (const C of catalog.comets()) {
      if (!pa.comets[C.key]) hideSkyCometSprite(this.CS[C.key]);
    }
    updateComets(this.CS, liveComets, this.cam, (C) => this.bodyConfig(catalog, cfgs, C), s, pa.comets, su);

    this.bloom.render(this.scene, this.cam);
    return { su, mo, pa };
  }
}