import { $ } from "./dom.js";

const KEY = "minestronomy.save";
const VERSION = 1;
const FAST_MS = 400;   // user edits and scrubbing
const SLOW_MS = 5000;  // running clock and moving camera
const DOCK_MODES = ["date", "day", "ticks"];
const TABS = ["sky", "solar", "forecast", "settings"];
const INPUTS = ["spd", "z"];
const CHECKS = ["showConstellations"]; // the spyglass is a temporary mode, so it is not saved

export function loadSave() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY));
    return data?.version === VERSION ? data : null;
  } catch {
    return null;
  }
}

const inRange = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;

// Keeps the old value when the element rejects the saved one.
function setInput(id, value) {
  const el = $(id);
  if (!el || typeof value !== "string" || value === "") return;
  const previous = el.value;
  el.value = value;
  if (el.value === "") el.value = previous;
  el.dispatchEvent(new Event("input"));
  el.dispatchEvent(new Event("change"));
}

export class Persistence {
  constructor(app) {
    this.app = app;
    this.timer = null;
    this.due = Infinity;
    this.disabled = false;
    this.seen = null;
  }

  // Call once, after all UI modules exist.
  start(saved) {
    if (saved) {
      try {
        this.restore(saved);
      } catch (error) {
        console.warn("Could not restore the saved session.", error);
      }
    }
    this.seen = this.watched();

    this.app.state.catalog.subscribe(() => this.schedule());
    for (const id of INPUTS) {
      for (const type of ["input", "change"]) $(id)?.addEventListener(type, () => this.schedule());
    }
    for (const id of CHECKS) $(id)?.addEventListener("change", () => this.schedule());
    window.addEventListener("pagehide", () => this.flush());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.flush();
    });
    const clear = $("clearSaveBtn");
    if (clear) clear.onclick = () => this.clear();
  }

  restore({ t, playing, dockMode, activeTab, camera, inputs, toggles }) {
    const { state, time, tabs } = this.app;
    for (const id of INPUTS) setInput(id, inputs?.[id]);
    for (const id of CHECKS) {
      if (typeof toggles?.[id] === "boolean" && $(id)) $(id).checked = toggles[id];
    }
    if (inRange(t, -1e9, 1e9)) state.t = t;
    if (typeof playing === "boolean") state.playing = playing;
    time.setPlayIcon(state.playing);
    if (DOCK_MODES.includes(dockMode)) time.setDockMode(dockMode);
    time.updateReadouts(true);
    if (inRange(camera?.yaw, -36000, 36000)) state.yaw = camera.yaw;
    if (inRange(camera?.pitch, -85, 89)) state.pitch = camera.pitch;
    if (inRange(camera?.fov, 3, 100)) state.fov = camera.fov;
    // switchTab, not a direct state write, so the panels change too.
    if (TABS.includes(activeTab)) tabs.switchTab(activeTab);
  }

  watched() {
    const s = this.app.state;
    return {
      ui: `${s.activeTab}|${s.playing}|${s.dockMode}`,
      t: s.t,
      camera: `${s.yaw}|${s.pitch}|${s.fov}`
    };
  }

  // Runs each frame. It only compares values; it does not write.
  watch() {
    if (!this.seen) return;
    const now = this.watched();
    const { playing } = this.app.state;
    if (now.ui !== this.seen.ui) this.schedule();
    if (now.t !== this.seen.t) this.schedule(playing ? SLOW_MS : FAST_MS);
    if (now.camera !== this.seen.camera) this.schedule(SLOW_MS);
    this.seen = now;
  }

  // A pending write is never pushed later, so continuous changes still get saved.
  schedule(delay = FAST_MS) {
    const due = performance.now() + delay;
    if (this.disabled || due >= this.due) return;
    clearTimeout(this.timer);
    this.due = due;
    this.timer = setTimeout(() => this.flush(), delay);
  }

  flush() {
    clearTimeout(this.timer);
    this.due = Infinity;
    if (this.disabled) return;
    const { catalog, t, playing, dockMode, activeTab, yaw, pitch, fov } = this.app.state;
    const inputs = Object.fromEntries(INPUTS.map((id) => [id, $(id)?.value]));
    const toggles = Object.fromEntries(CHECKS.map((id) => [id, $(id)?.checked]));
    try {
      localStorage.setItem(KEY, JSON.stringify({
        version: VERSION,
        catalog: catalog.toJSON(),
        t, playing, dockMode, activeTab,
        camera: { yaw, pitch, fov },
        inputs,
        toggles
      }));
    } catch {
      // Storage is full or blocked. The session still works.
    }
  }

  // A reload gives true defaults for every module. Sound and music keys stay.
  clear() {
    if (!window.confirm("Clear saved data? Custom bodies, edits, time and view settings will be reset.")) return;
    this.disabled = true;
    clearTimeout(this.timer);
    try {
      localStorage.removeItem(KEY);
    } catch {
      // Nothing was stored.
    }
    window.location.reload();
  }
}