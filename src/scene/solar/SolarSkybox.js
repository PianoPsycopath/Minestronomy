import * as THREE from "three";
import { StarboxCube } from "../sky/StarboxCube.js";

const NEAR = 0.1;
const FAR = 1000;

// Draws the SkyView starbox in its own pass so it stays at infinity while the orbit camera moves.
export class SolarSkybox {
  constructor(particleLoader) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, NEAR, FAR);
    this.starbox = new StarboxCube(this.scene, particleLoader);
    this.oriented = false;
    this.rotation = new THREE.Quaternion();
  }

  sync() {
    this.starbox.syncFromLoader();
  }

  draw(renderer, source, state) {
    // Stars are inertial in the heliocentric view, so the orientation is pinned to the first frame.
    if (!this.oriented) {
      this.starbox.updateOrientation(state, 0, 1);
      this.oriented = true;
    }
    const cam = this.camera;
    if (cam.fov !== source.fov || cam.aspect !== source.aspect) {
      cam.fov = source.fov;
      cam.aspect = source.aspect;
      cam.updateProjectionMatrix();
    }
    cam.quaternion.copy(source.getWorldQuaternion(this.rotation));
    renderer.render(this.scene, cam);
    renderer.clearDepth();
  }
}