import { D, sin, cos, asin, clamp } from "../core/math.js";

const SIZE = 116;
const C = SIZE / 2;
const R = 48;
const TILT = 15; // degrees the north pole leans toward the viewer

// A small sunlit wireframe globe. The observer is on the front meridian.
export class LatitudeGlobe {
  constructor(canvas, onPick) {
    this.canvas = canvas;
    this.g = canvas.getContext("2d");
    this.shade = document.createElement("canvas");
    this.ratio = window.devicePixelRatio || 1;
    canvas.width = canvas.height = this.shade.width = this.shade.height = Math.round(SIZE * this.ratio);
    this.phi = 0;
    this.key = "";

    const pick = e => {
      const box = canvas.getBoundingClientRect();
      const u = ((e.clientX - box.left) * SIZE / box.width - C) / R;
      const v = (C - (e.clientY - box.top) * SIZE / box.height) / R;
      const d = Math.hypot(u, v);
      // Off the globe, the angle around the rim is used, so both poles can be reached.
      const lat = d > 1 ? asin(v / d) : asin(clamp(v * cos(TILT) + Math.sqrt(1 - d * d) * sin(TILT), -1, 1));
      onPick(Math.round(lat * 2) / 2);
    };
    canvas.onpointerdown = e => {
      canvas.setPointerCapture(e.pointerId);
      pick(e);
    };
    canvas.onpointermove = e => {
      if (canvas.hasPointerCapture(e.pointerId)) pick(e);
    };
    canvas.onkeydown = e => {
      const step = { ArrowUp: 5, ArrowDown: -5 }[e.key];
      if (!step) return;
      e.preventDefault();
      e.stopPropagation();
      onPick(clamp(this.phi + step, -90, 90));
    };
  }

  project(lat, lon) {
    const x = cos(lat) * sin(lon);
    const y = sin(lat);
    const z = cos(lat) * cos(lon);
    return {
      x: C + R * x,
      y: C - R * (y * cos(TILT) - z * sin(TILT)),
      front: y * sin(TILT) + z * cos(TILT) >= 0
    };
  }

  // Colors each pixel of the disc by the sun's height there.
  light(sun) {
    const g = this.shade.getContext("2d");
    const n = this.shade.width;
    const image = g.createImageData(n, n);
    const lon = sun ? -sun.H : 0;
    const dec = sun ? sun.dec : 0;
    const sx = cos(dec) * sin(lon), sy = sin(dec), sz = cos(dec) * cos(lon);
    const ct = cos(TILT), st = sin(TILT);
    for (let j = 0, i = 0; j < n; j++) {
      for (let k = 0; k < n; k++, i += 4) {
        const u = ((k + 0.5) / this.ratio - C) / R;
        const v = (C - (j + 0.5) / this.ratio) / R;
        const w2 = 1 - u * u - v * v;
        if (w2 < 0) continue;
        const w = Math.sqrt(w2);
        const dot = u * sx + (v * ct + w * st) * sy + (w * ct - v * st) * sz;
        const day = sun ? clamp((dot + 0.1) / 0.25, 0, 1) : 1;
        image.data[i] = 10 + 80 * day;
        image.data[i + 1] = 34 + 170 * day;
        image.data[i + 2] = 82 + 168 * day;
        image.data[i + 3] = 255;
      }
    }
    g.putImageData(image, 0, 0);
  }

  ring(point, color, width) {
    const { g } = this;
    g.strokeStyle = color;
    g.lineWidth = width;
    for (let a = 0; a < 360; a += 6) {
      const p = point(a);
      const q = point(a + 6);
      g.globalAlpha = p.front && q.front ? 1 : 0.15;
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.lineTo(q.x, q.y);
      g.stroke();
    }
    g.globalAlpha = 1;
  }

  dot(x, y, r, fill) {
    const { g } = this;
    g.fillStyle = fill;
    g.strokeStyle = "#ffffff";
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(x, y, r, 0, 360 * D);
    g.fill();
    g.stroke();
  }

  draw(phi, sun) {
    this.phi = phi;
    this.canvas.setAttribute("aria-valuenow", phi.toFixed(1));
    const key = `${phi.toFixed(1)}|${sun ? `${Math.round(sun.H)}|${Math.round(sun.dec)}` : ""}`;
    if (key === this.key) return;
    this.key = key;

    const { g } = this;
    this.light(sun);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.drawImage(this.shade, 0, 0);
    g.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);

    const line = "rgba(255,255,255,0.4)";
    for (let lat = -60; lat <= 60; lat += 30) this.ring(lon => this.project(lat, lon), line, 0.8);
    for (let lon = 0; lon < 180; lon += 30) this.ring(a => this.project(a, lon), line, 0.8);

    const gloss = g.createRadialGradient(C - 16, C - 24, 2, C - 16, C - 24, 40);
    gloss.addColorStop(0, "rgba(255,255,255,0.65)");
    gloss.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gloss;
    g.beginPath();
    g.arc(C, C, R, 0, 360 * D);
    g.fill();
    g.strokeStyle = "#ffffff";
    g.lineWidth = 2;
    g.stroke();

    if (sun) {
      const p = this.project(sun.dec, -sun.H);
      if (p.front) this.dot(p.x, p.y, 4, "#ffd23f");
    }
    this.ring(lon => this.project(phi, lon), "#7dffb0", 2);
    const me = this.project(phi, 0);
    this.dot(me.x, me.y, 4, "#18c964");
  }
}