import { COMETS, VIS } from "../config/index.js";
import { cap } from "../core/math.js";
import { planetFields, cometFields } from "./randomBodies.js";
import { PRESETS, DEFAULT_PRESET } from "./presets.js";

export { PRESETS, DEFAULT_PRESET };

const FALLBACK_VIS = [-9, -3];

// Earth always rotates in 24 h. This is a constant, never a stored or editable field.
export const EARTH_ROTATION_HOURS = 24;

export const EARTH_DEFAULTS = Object.freeze({ tiltDeg: 23.5, radiusScale: 1, yearLengthDays: 365.25 });

// Left-panel catalog tabs, in display order. The ids are also the tab ids used by SolarHud.
export const CATALOG_TABS = Object.freeze([
  { id: "stars", label: "Stars" },
  { id: "planets", label: "Planets" },
  { id: "moons", label: "Moons" },
  { id: "comets", label: "Comets" }
]);
export const DEFAULT_CATALOG_TAB = "planets";

// Earth is the home planet, so it lists with the planets.
export function tabOf(entry) {
  switch (entry?.kind) {
    case "sun": return "stars";
    case "moon": return "moons";
    case "comet": return "comets";
    default: return "planets";
  }
}

// Older names, kept so existing imports keep working.
export const CATALOG_GROUPS = CATALOG_TABS;
export const groupOf = tabOf;

// Base fields for custom planets. Templates override the orbit and look.
const PLANET_TEMPLATE = Object.freeze({
  kind: "planet",
  role: "planet",
  parentKey: null,
  el: [1895.6, 120, 60, 0.05, 3, 1.5, 80],
  peak: 0.7,
  fmax: 0.01,
  size: 4,
  col: "200,200,220",
  tint: [0.78, 0.78, 0.86],
  texture: "textures/environment/planet",
  vis: [-8, -2]
});

function seedEntries(id) {
  const preset = PRESETS[id];
  const seed = new Map();
  seed.set("sun", { key: "sun", label: preset.sun, kind: "sun", role: "primary", color: "#ffd84a", size: 2.4 });
  // color and size stay because the solar scene reads them, but the inspector no longer shows them for Earth.
  seed.set("earth", {
    key: "earth", label: preset.home, kind: "earth", role: "observer", parentKey: null,
    color: "#4aa3ff", size: 1, ...EARTH_DEFAULTS
  });
  seed.set("moon", {
    key: "moon", label: preset.moon, kind: "moon", role: "moon", parentKey: "earth",
    color: "#d8d4c8", size: 0.45, distanceScale: 1
  });

  for (const [key, planet] of Object.entries(preset.planets)) {
    seed.set(key, {
      ...structuredClone(planet),
      key,
      label: planet.label ?? cap(key),
      kind: "planet",
      role: "planet",
      parentKey: null,
      vis: [...(planet.vis ?? VIS[key] ?? FALLBACK_VIS)]
    });
  }
  for (const [key, comet] of Object.entries(preset.comets)) {
    seed.set(key, { ...structuredClone(comet), key, kind: "comet" });
  }
  return seed;
}

// Base for custom comets. Some presets have no stock comets.
const COMET_TEMPLATE = Object.freeze({ ...COMETS.comet, kind: "comet" });

const SAVE_VERSION = 1;
const CUSTOM_KEY = /^custom_(planet|comet)_\d+$/;
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

// Takes saved values only where their type matches the default. New fields pass through.
function merge(base, saved) {
  if (base === null || base === undefined) return saved;
  if (Array.isArray(base)) {
    return Array.isArray(saved) && saved.length === base.length ? base.map((item, i) => merge(item, saved[i])) : structuredClone(base);
  }
  if (isObject(base)) {
    const out = structuredClone(base);
    if (!isObject(saved)) return out;
    for (const [key, value] of Object.entries(saved)) {
      if (key === "__proto__") continue;
      out[key] = Object.hasOwn(out, key) ? merge(out[key], value) : value;
    }
    return out;
  }
  return typeof saved === typeof base ? saved : base;
}

const cloneMap = (source) => new Map([...source].map(([key, entry]) => [key, structuredClone(entry)]));

// The catalog owns clones. The Forecast keeps reading the static config.
export class CelestialCatalog {
  constructor() {
    this.activePreset = DEFAULT_PRESET;
    this.defaults = seedEntries(DEFAULT_PRESET);
    this.entries = cloneMap(this.defaults);
    this.listeners = new Set();
    this.cache = null;
    this.version = 0;
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(type, key) {
    this.cache = null;
    this.version++;
    for (const listener of this.listeners) listener({ type, key });
  }

  get(key) {
    return this.entries.get(key);
  }

  has(key) {
    return this.entries.has(key);
  }

  isCustom(key) {
    return !this.defaults.has(key);
  }

  isModified(key) {
    if (this.isCustom(key)) return true;
    return JSON.stringify(this.entries.get(key)) !== JSON.stringify(this.defaults.get(key));
  }

  byKind(kind) {
    this.cache ??= new Map();
    if (!this.cache.has(kind)) {
      this.cache.set(kind, [...this.entries.values()].filter((entry) => entry.kind === kind));
    }
    return this.cache.get(kind);
  }

  stars() {
    return this.byKind("sun");
  }

  planets() {
    return this.byKind("planet");
  }

  comets() {
    return this.byKind("comet");
  }

  // Only custom bodies and edited stock bodies are saved.
  toJSON() {
    const changed = [...this.entries].filter(([key]) => this.isModified(key));
    return { version: SAVE_VERSION, preset: this.activePreset, entries: Object.fromEntries(changed) };
  }

  // True when applying a preset would discard customs or edits.
  isDirty() {
    return [...this.entries.keys()].some((key) => this.isModified(key));
  }

  // Replaces the session catalog. The next save overwrites the stored one.
  applyPreset(id) {
    if (!Object.hasOwn(PRESETS, id)) return false;
    this.activePreset = id;
    this.defaults = seedEntries(id);
    this.entries = cloneMap(this.defaults);
    this.emit("reset-all", null);
    return true;
  }

  // Replaces the current catalog with defaults plus the saved entries. Bad entries are skipped.
  applyJSON(data) {
    if (data?.version !== SAVE_VERSION || !isObject(data.entries)) return false;
    const preset = Object.hasOwn(PRESETS, data.preset) ? data.preset : DEFAULT_PRESET;
    this.activePreset = preset;
    this.defaults = seedEntries(preset);
    const entries = cloneMap(this.defaults);
    for (const [key, saved] of Object.entries(data.entries)) {
      if (!isObject(saved)) continue;
      const custom = CUSTOM_KEY.exec(key);
      const base = custom
        ? (custom[1] === "planet" ? PLANET_TEMPLATE : COMET_TEMPLATE)
        : this.defaults.get(key);
      if (!base) continue;
      const entry = merge(base, saved);
      Object.assign(entry, { key, kind: base.kind });
      if (base.role !== undefined) entry.role = base.role;
      entries.set(key, entry);
    }
    this.entries = entries;
    this.emit("reset-all", null);
    return true;
  }

  // Each edit is [path, value]. One call emits one event, so one rebuild follows.
  setMany(key, edits) {
    const entry = this.entries.get(key);
    if (!entry) return false;
    let changed = false;
    for (const [path, value] of edits) {
      const owner = path.slice(0, -1).reduce((node, step) => node[step], entry);
      const last = path[path.length - 1];
      if (Object.is(owner[last], value)) continue;
      owner[last] = value;
      if (entry.kind === "planet" && path.length === 1 && last === "size") {
        entry.billboardSize = [value, value];
      }
      changed = true;
    }
    if (changed) this.emit("edit", key);
    return changed;
  }

  set(key, path, value) {
    return this.setMany(key, [[path, value]]);
  }

  nextIndex(prefix) {
    let index = 1;
    while (this.entries.has(`${prefix}_${index}`)) index++;
    return index;
  }

  addPlanet() {
    const index = this.nextIndex("custom_planet");
    const key = `custom_planet_${index}`;
    this.entries.set(key, {
      ...structuredClone(PLANET_TEMPLATE),
      ...planetFields(),
      key,
      label: `Custom Planet ${index}`
    });
    this.emit("add", key);
    return key;
  }

  addComet() {
    const index = this.nextIndex("custom_comet");
    const key = `custom_comet_${index}`;
    this.entries.set(key, {
      ...structuredClone(COMET_TEMPLATE),
      ...cometFields(),
      key,
      label: `Custom ${index}`,
      short: `C${index}`,
      identifier: `astrum:${key}_particle`
    });
    this.emit("add", key);
    return key;
  }

  remove(key) {
    if (!this.isCustom(key) || !this.entries.delete(key)) return false;
    this.emit("remove", key);
    return true;
  }

  resetBody(key) {
    if (this.isCustom(key)) return this.remove(key);
    this.entries.set(key, structuredClone(this.defaults.get(key)));
    this.emit("reset", key);
    return true;
  }

  resetAll() {
    this.applyPreset(this.activePreset);
  }
}