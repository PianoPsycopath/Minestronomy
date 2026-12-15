import * as THREE from "three";
import { STARBOX_FACES, faceHalfExtent } from "../../config/index.js";
import { altaz } from "../../core/astronomy/index.js";
import { dir } from "./projection.js";
import { faceQuaternion, starboxQuaternion } from "./starboxPlacement.js";

const FALLBACK_STAR_COUNT = 180;
const FACE_TEXTURE_SIZE = 512;
const STARBOX_GAIN = 2.6;

export class StarboxCube {
  constructor(scene, particleLoader) {
    this.particleLoader = particleLoader;
    this.useConstellations = false;
    this.group = new THREE.Group();
    this.faces = {};
    scene.add(this.group);

    Object.keys(STARBOX_FACES).forEach((faceKey, idx) => this.createFace(faceKey, idx));
  }

  createFace(faceKey, idx) {
    const fCfg = STARBOX_FACES[faceKey];
    const canvas = document.createElement("canvas");
    canvas.width = FACE_TEXTURE_SIZE;
    canvas.height = FACE_TEXTURE_SIZE;

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter; // pixel-sharp stars when zoomed in
    tex.minFilter = THREE.LinearMipmapLinearFilter;

    const w = faceHalfExtent(fCfg) * 2;
    const h = w;
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 1.0,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending
    });
    mat.color.setRGB(STARBOX_GAIN, STARBOX_GAIN, STARBOX_GAIN);

    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    const [ox, oy, oz] = fCfg.offset || [0, 0, 256];
    mesh.position.set(ox, oy, oz);
    mesh.quaternion.copy(faceQuaternion(fCfg));
    mesh.renderOrder = 0;
    this.group.add(mesh);

    this.faces[faceKey] = { faceKey, mesh, mat, tex, canvas, ctx: canvas.getContext("2d"), seed: (idx + 1) * 9173 };
    this.refreshFace(faceKey, this.particleLoader?.starboxConfigs?.[faceKey]?.image || null);
  }

  refreshFace(faceKey, img) {
    const slot = this.faces[faceKey];
    if (!slot) return;
    const { canvas, ctx, tex, seed } = slot;

    if (img) {
      canvas.width = img.width || FACE_TEXTURE_SIZE;
      canvas.height = img.height || FACE_TEXTURE_SIZE;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    } else {
      canvas.width = FACE_TEXTURE_SIZE;
      canvas.height = FACE_TEXTURE_SIZE;
      ctx.clearRect(0, 0, FACE_TEXTURE_SIZE, FACE_TEXTURE_SIZE);
      let s = seed;
      const rand = () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
      };
      for (let i = 0; i < FALLBACK_STAR_COUNT; i++) {
        const x = rand() * FACE_TEXTURE_SIZE;
        const y = rand() * FACE_TEXTURE_SIZE;
        const r = rand() < 0.12 ? 1.8 : 1.05;
        const a = 0.35 + rand() * 0.65;
        ctx.fillStyle = `rgba(255, 255, 255, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    tex.needsUpdate = true;
  }

  faceImage(faceKey) {
    const loader = this.particleLoader;
    if (!loader) return null;
    if (this.useConstellations) {
      const constPath = STARBOX_FACES[faceKey]?.constTexture || `textures/const_${faceKey}`;
      const img = loader.textures?.[constPath];
      if (img) return img;
      loader.loadTextureImage?.(constPath)?.then(loaded => {
        if (loaded && this.useConstellations) this.refreshFace(faceKey, loaded);
      });
    }
    return loader.starboxConfigs?.[faceKey]?.image || null;
  }

  setConstellationMode(enabled) {
    const next = Boolean(enabled);
    if (this.useConstellations === next) return;
    this.useConstellations = next;
    this.syncFromLoader();
  }

  syncFromLoader() {
    for (const faceKey of Object.keys(this.faces)) {
      this.refreshFace(faceKey, this.faceImage(faceKey));
    }
  }

  updateOrientation(s, phi, opacity) {
    const vX = dir(altaz({ ra: 0, dec: 0 }, s, phi), 1).normalize();
    const vY = dir(altaz({ ra: 90, dec: 0 }, s, phi), 1).normalize();
    const vZ = dir(altaz({ ra: 0, dec: 90 }, s, phi), 1).normalize();
    this.group.quaternion.copy(starboxQuaternion(vX, vY, vZ));

    for (const face of Object.values(this.faces)) face.mat.opacity = opacity;
  }
}