import { $ } from "./dom.js";
import { calc, getTargetAltAz, facingCommand } from "../core/astronomy/index.js";
import { readObserver } from "./observer.js";

function flash(btn, text, ms = 1200) {
  btn.textContent = text;
  setTimeout(() => {
    btn.textContent = "Copy /tp";
  }, ms);
}

export class SettingsControls {
  constructor(app) {
    this.app = app;
    $("z").oninput = () => app.forecast.schedule();
    $("disc").oninput = e => {
      $("discVal").textContent = (+e.target.value).toFixed(1) + "°";
      app.forecast.schedule();
    };
    $("mdisc").oninput = e => {
      $("mdiscVal").textContent = (+e.target.value).toFixed(1) + "°";
      app.forecast.schedule();
    };
    $("resetFov").onclick = () => app.tracker.clearLock();
    $("copyFaceBtn").onclick = () => this.copyFacingCommand();
  }

  async copyFacingCommand() {
    const { state } = this.app;
    const btn = $("copyFaceBtn");
    if (!state.trackedTarget) return flash(btn, "No target");

    const { Z, phi } = readObserver();
    const pos = getTargetAltAz(state.trackedTarget, calc(state.t, Z, state.catalog), phi);
    if (!pos) return flash(btn, "Target unavailable");

    try {
      await navigator.clipboard.writeText(facingCommand(pos));
      flash(btn, "Copied!");
    } catch {
      flash(btn, "Copy failed");
    }
  }
}