import { $ } from "./dom.js";

const ON_KEY = "minestronomy.music";
const VOL_KEY = "minestronomy.musicVolume";
const BASE = `${import.meta.env.BASE_URL}audio/beds/`;
const FADE = 0.65; // seconds
const BOOT_MS = 4000;
const CACHE_MAX = 4; 

const store = (key, value) => {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
  } catch {
  }
  return null;
};

export const isBloodMoon = s => s.blood > 0;

export class MusicController {
  constructor(app) {
    this.app = app;
    this.enabled = store(ON_KEY) !== "off";
    const saved = Number(store(VOL_KEY) ?? 0.5);
    this.volume = Number.isFinite(saved) ? Math.min(Math.max(saved, 0), 1) : 0.5;
    this.cache = new Map(); // id -> Promise<AudioBuffer | null>
    this.missing = new Set();
    this.current = null; // { id, source, gain }
    this.wanted = null;
    this.booting = true;
    this.bootTimer = null;
    this.postExport = false;
    this.blood = false;
    this.signature = "";

    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.ctx.destination);
    this.ctx.onstatechange = () => this.sync();

    for (const type of ["pointerdown", "keydown", "touchend"]) {
      document.addEventListener(type, () => this.resume(), true);
    }
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.ctx.suspend().catch(() => {});
      else this.resume();
    });

    this.bindControls();
    this.resume();
    this.sync();
  }

  bindControls() {
    const toggle = $("uiMusic");
    if (toggle) {
      toggle.checked = this.enabled;
      toggle.onchange = () => {
        this.enabled = toggle.checked;
        store(ON_KEY, this.enabled ? "on" : "off");
        if (this.enabled) this.resume();
        this.sync();
      };
    }
    const slider = $("musicVolume");
    if (slider) {
      slider.value = this.volume;
      slider.oninput = () => {
        this.volume = Number(slider.value);
        this.master.gain.value = this.volume;
        store(VOL_KEY, String(this.volume));
      };
    }
  }

  resume() {
    if (!this.enabled || document.hidden || this.ctx.state === "running") return;
    this.ctx.resume().then(() => this.sync(), () => {});
  }

  tick(s) {
    const { activeTab, playing } = this.app.state;
    this.blood = isBloodMoon(s);
    const signature = `${this.isDay()}|${this.blood && !playing}|${activeTab}|${this.app.solarHud.selectedKey}`;
    if (signature === this.signature) return;
    this.signature = signature;
    this.sync();
  }

  isDay() {
    const hour = new Date().getHours();
    return hour >= 8 && hour < 18;
  }

  editorActive() {
    const { solarHud, solarScene, state } = this.app;
    if (solarHud?.selectedKey) return true;
    const { catalog } = state;
    return solarScene.bodies.some(({ key }) => catalog.has(key) && (catalog.isCustom(key) || catalog.isModified(key)));
  }

  bedId() {
    const { activeTab, playing } = this.app.state;
    if (this.blood && !playing) return "blood_moon";
    if (activeTab === "settings") return this.postExport ? "settings_export" : "settings";
    const time = this.isDay() ? "day" : "night";
    if (activeTab === "solar") return `solar_${this.editorActive() ? "edit" : "view"}_${time}`;
    return `${activeTab === "forecast" ? "forecast" : "sky"}_${time}`;
  }

  notifyExported() {
    if (this.app.state.activeTab !== "settings") return;
    this.postExport = true;
    this.sync();
  }

  sync() {
    if (this.app.state.activeTab !== "settings") this.postExport = false;
    if (!this.enabled) {
      this.wanted = null;
      this.fadeOut();
      return;
    }
    if (this.ctx.state !== "running") return;
    const id = this.booting ? "boot" : this.bedId();
    if (id === this.wanted) return;
    this.wanted = id;
    this.play(id);
  }

  load(id) {
    if (this.missing.has(id)) return Promise.resolve(null);
    const pending = this.cache.get(id) ?? this.fetchBuffer(id);
    this.cache.delete(id);
    this.cache.set(id, pending);
    if (this.cache.size > CACHE_MAX) this.cache.delete(this.cache.keys().next().value);
    return pending;
  }

  async fetchBuffer(id) {
    for (const ext of ["mp3", "ogg"]) {
      try {
        const res = await fetch(`${BASE}${id}.${ext}`);
        if (res.ok) return await this.ctx.decodeAudioData(await res.arrayBuffer());
      } catch {
      }
    }
    this.missing.add(id);
    this.cache.delete(id);
    return null;
  }

  async play(id) {
    const buffer = await this.load(id);
    if (this.wanted !== id) return;
    if (id === "boot" && !buffer) return this.finishBoot();
    this.fadeOut();
    if (!buffer) return;

    const source = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    source.buffer = buffer;
    source.loop = id !== "boot";
    gain.gain.setValueAtTime(0, this.ctx.currentTime);
    gain.gain.linearRampToValueAtTime(1, this.ctx.currentTime + FADE);
    source.connect(gain).connect(this.master);
    source.start();
    this.current = { id, source, gain };

    if (id === "boot") {
      source.onended = () => this.finishBoot();
      this.bootTimer = setTimeout(() => this.finishBoot(), BOOT_MS);
    }
  }

  finishBoot() {
    if (!this.booting) return;
    this.booting = false;
    clearTimeout(this.bootTimer);
    this.sync();
  }

  fadeOut() {
    if (!this.current) return;
    const { source, gain } = this.current;
    this.current = null;
    const now = this.ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(0, now + FADE);
    source.onended = null;
    source.stop(now + FADE);
  }
}