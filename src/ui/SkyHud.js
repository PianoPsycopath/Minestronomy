import { $ } from "./dom.js";
import { zToLatitude, latitudeToZ } from "../core/astronomy/coordinates.js";
import { LatitudeGlobe } from "./LatitudeGlobe.js";

const HOLD_MS = 350;   // pause before repeating
const REPEAT_MS = 60;
const BOOST_AFTER = 25; // repeats before each one moves 5 steps

// Calls move once on press, then repeatedly while the button is held.
function holdRepeat(button, move) {
  let timer = null;
  const stop = () => {
    clearTimeout(timer);
    timer = null;
  };
  const run = (count, delay) => {
    timer = setTimeout(() => {
      move(count < BOOST_AFTER ? 1 : 5);
      run(count + 1, REPEAT_MS);
    }, delay);
  };
  button.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    button.setPointerCapture(e.pointerId);
    stop();
    move(1);
    run(0, HOLD_MS);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture", "blur"]) {
    button.addEventListener(type, stop);
  }
  window.addEventListener("blur", stop);
  // A long press on touch screens would open a menu.
  button.addEventListener("contextmenu", e => e.preventDefault());
  // Keyboard presses arrive as clicks with no pointer. A held Enter key repeats by itself.
  button.addEventListener("click", e => {
    if (e.detail === 0) move(1);
  });
}

// Latitude globe and Z field on the Sky View. SkyScene reads the guide toggles each frame.
export class SkyHud {
  constructor(app) {
    this.app = app;
    this.sun = null;
    const setZ = Z => {
      $("z").value = Math.round(Z);
      $("z").dispatchEvent(new Event("input"));
    };
    this.globe = new LatitudeGlobe($("latGlobe"), phi => setZ(latitudeToZ(phi)));
    const moveLat = step => {
      const phi = zToLatitude(+$("z").value) + step;
      setZ(latitudeToZ(Math.max(-90, Math.min(90, Math.round(phi * 10) / 10))));
    };
    const moveZ = step => setZ(+$("z").value + step * 1000);
    holdRepeat($("latDown"), n => moveLat(-n));
    holdRepeat($("latUp"), n => moveLat(n));
    holdRepeat($("zDown"), n => moveZ(-n));
    holdRepeat($("zUp"), n => moveZ(n));
    $("z").addEventListener("input", () => {
      this.show();
      app.forecast.schedule();
    });
    this.show();
  }

  // s is the sky state from calc(). H is the sun's hour angle at the observer.
  update(s) {
    if (this.app.state.activeTab !== "sky") return;
    this.sun = { dec: s.sun.dec, H: 360 * s.tod + 180 + s.lm - s.sun.ra };
    this.show();
  }

  show() {
    const phi = zToLatitude(+$("z").value) || 0;
    const side = phi > 0.05 ? " N" : phi < -0.05 ? " S" : "";
    $("latShort").textContent = Math.abs(phi).toFixed(1) + "°" + side;
    this.globe.draw(phi, this.sun);
  }
}