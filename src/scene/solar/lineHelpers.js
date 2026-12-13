import * as THREE from "three";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";

// Thin 1-device-pixel WebGL hairline, used for distance rings and delicate comet full orbits.
export function makeLine(count, color, opacity, closed) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const material = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
  const line = closed ? new THREE.LineLoop(geometry, material) : new THREE.Line(geometry, material);
  // The vertices change after creation, so the first bounding sphere is not valid.
  line.frustumCulled = false;
  return line;
}

// Wider screen-space antialiased line (in CSS pixels), used for planet orbits so comet hairlines read as visibly thinner.
// alphaToCoverage avoids double-blended vertex beads while keeping smooth MSAA edges.
export function makeThickLoop(count, baseColor, brightness, widthPx, resolution) {
  const geometry = new LineGeometry();
  const material = new LineMaterial({
    color: baseColor.clone().multiplyScalar(brightness),
    linewidth: widthPx,
    alphaToCoverage: true
  });
  material.uniforms.resolution.value = resolution;
  const line = new Line2(geometry, material);
  line.userData.baseColor = baseColor.clone();
  line.userData.buf = new Float32Array((count + 1) * 3);
  line.frustumCulled = false;
  return line;
}

export function setThickLineStyle(line, brightness, widthPx) {
  line.material.color.copy(line.userData.baseColor).multiplyScalar(brightness);
  line.material.linewidth = widthPx;
}
