import { CELESTIAL_DEFAULTS, EARTH_RADIUS_BLOCKS } from "../config/index.js";
import { ASTRUM_PRE_ANIMATION } from "../export/bedrock/astrumMolang.js";
import { buildPlanetMolangLines } from "../export/bedrock/molang/planet.js";
import { buildCometMolangLines } from "../export/bedrock/molang/comet.js";
import { buildPlanetParticleJson } from "../export/bedrock/particles/planet.js";
import { buildCometParticleJson, buildCometTailParticleJson } from "../export/bedrock/particles/comet.js";
import { buildMoonParticleJson } from "../export/bedrock/particles/moon.js";
import { buildSunParticleJson } from "../export/bedrock/particles/sun.js";
import { el } from "../ui/dom.js";
import { liveData, formatLive } from "./molangLive.js";

const LIVE_INTERVAL_MS = 80; // about 12 updates per second

function flash(node) {
  node.classList.remove("molang-flash");
  void node.offsetWidth;
  node.classList.add("molang-flash");
}

function splitStatements(expr) {
  if (!expr) return "";
  return expr
    .split(/;\s*/)
    .map(s => s.trim())
    .filter(Boolean)
    .map(s => `${s};`)
    .join("\n");
}

function particleUpdateLines(particleJson) {
  const comp = particleJson?.particle_effect?.components || {};
  const expr = comp["minecraft:particle_initialization"]?.per_update_expression || "";
  const tint = comp["minecraft:particle_appearance_tinting"]?.color;
  const parts = [];
  if (expr) parts.push(splitStatements(expr));
  if (Array.isArray(tint)) {
    parts.push(`// Tinting RGBA\n[${tint.map(v => JSON.stringify(v)).join(", ")}]`);
  }
  return parts.join("\n\n");
}

// Builds [{ id, label, file, code }] tabs of real exported Bedrock Molang for any catalog body.
export function buildBodyMolangTabs(entry) {
  if (!entry) return [];

  if (entry.kind === "planet") {
    const entityCode = [
      ...buildPlanetMolangLines(entry.key, entry),
      `// Bone rotation (animations/star.animation.json)`,
      `bone_${entry.key}_pivot.rotation = [0, 0, variable.astrum_${entry.key}_z];`,
      `bone_${entry.key}_declination.rotation = [variable.astrum_${entry.key}_dec, 0, 0];`
    ].join("\n");
    const pJson = buildPlanetParticleJson(entry.key, entry, false);
    return [
      { id: "entity", label: "Entity", file: "entity/player.entity.json", code: entityCode },
      { id: "particle", label: "Particle", file: `particles/${entry.key}.particle.json`, code: particleUpdateLines(pJson) }
    ];
  }

  if (entry.kind === "comet") {
    const entityCode = [
      ...buildCometMolangLines(entry),
      `// Bone rotation (animations/star.animation.json)`,
      `bone_${entry.key}_pivot.rotation = [0, 0, variable.astrum_${entry.key}_zrot];`,
      `bone_${entry.key}_declination.rotation = [variable.astrum_${entry.key}_dec, 0, 0];`,
      `bone_${entry.key}.rotation = [0, variable.astrum_${entry.key}_yrot, 0];`
    ].join("\n");
    const comaJson = buildCometParticleJson(entry);
    const tailJson = buildCometTailParticleJson(entry);
    return [
      { id: "entity", label: "Entity", file: "entity/player.entity.json", code: entityCode },
      { id: "coma", label: "Coma", file: `particles/${entry.key}_particle.json`, code: particleUpdateLines(comaJson) },
      { id: "tail", label: "Tail", file: `particles/${entry.key}_tail_particle.json`, code: particleUpdateLines(tailJson) }
    ];
  }

  if (entry.kind === "sun") {
    const sunLines = ASTRUM_PRE_ANIMATION.filter(l =>
      /astrum_(t|lm|me|ls)\b|astrum_sun_/.test(l)
    );
    const sunJson = buildSunParticleJson(CELESTIAL_DEFAULTS.sun);
    return [
      {
        id: "entity",
        label: "Entity",
        file: "entity/player.entity.json",
        code: [
          ...sunLines,
          `// Bone rotation (animations/star.animation.json)`,
          `bone_sun_pivot.rotation = [0, 0, variable.astrum_sun_z];`,
          `bone_sun_declination.rotation = [variable.astrum_sun_dec, 0, 0];`
        ].join("\n")
      },
      { id: "particle", label: "Particle", file: "particles/sun.particle.json", code: particleUpdateLines(sunJson) }
    ];
  }

  if (entry.kind === "moon") {
    const moonLines = ASTRUM_PRE_ANIMATION.filter(l =>
      /astrum_(t|lm|lmoon|bmoon)\b|astrum_moon_/.test(l)
    );
    const moonJson = buildMoonParticleJson(CELESTIAL_DEFAULTS.moon);
    return [
      {
        id: "entity",
        label: "Entity",
        file: "entity/player.entity.json",
        code: [
          ...moonLines,
          `// Bone rotation (animations/star.animation.json)`,
          `bone_moon_pivot.rotation = [0, 0, variable.astrum_moon_z];`,
          `bone_moon_declination.rotation = [variable.astrum_moon_dec, 0, 0];`
        ].join("\n")
      },
      { id: "particle", label: "Phase & Eclipse", file: "particles/moon.particle.json", code: particleUpdateLines(moonJson) }
    ];
  }

  // Earth (observer platform & solar distance er)
  const earthLines = ASTRUM_PRE_ANIMATION.filter(l => /astrum_(t|lm|me|ls|er)\b/.test(l));
  return [
    {
      id: "entity",
      label: "Earth Orbit",
      file: "entity/player.entity.json",
      code: earthLines.join("\n")
    },
    {
      id: "observer",
      label: "Observer",
      file: "animations/star.animation.json",
      code: [
        `latitude_anchor.rotation = [(math.clamp(query.position(2) / ${EARTH_RADIUS_BLOCKS}, -1, 1) * -90), 0, 0];`,
        `bone_skybox.rotation = [90, 0, (query.time_of_day * -360) - ((query.day + query.time_of_day - (query.time_of_day < 0.25 ? 0 : 1)) / 365.25 * 360)];`
      ].join("\n")
    }
  ];
}

export class MolangPreview {
  constructor(catalog, root) {
    this.catalog = catalog;
    this.root = root;
    this.key = null;
    this.activeTabId = "entity";
    this.active = false; // The inspector's Molang tab is showing.
    this.live = true; // The person's choice, kept while they move between bodies.
    this.code = "";

    this.headRow = el("div", "molang-head-row");
    this.tabsBox = el("div", "molang-tabs");
    this.copyBtn = el("button", "fc-copy-mini");
    this.copyBtn.type = "button";
    this.copyBtn.textContent = "Copy";
    this.copyBtn.onclick = () => this.copyCurrent();
    this.liveBtn = el("button", "molang-tab active");
    this.liveBtn.type = "button";
    this.liveBtn.textContent = "Live";
    this.liveBtn.setAttribute("aria-pressed", "true");
    this.liveBtn.onclick = () => {
      this.live = !this.live;
      this.liveBtn.classList.toggle("active", this.live);
      this.liveBtn.setAttribute("aria-pressed", String(this.live));
      this.syncFocus();
      this.render();
    };
    this.headRow.append(this.tabsBox, this.liveBtn, this.copyBtn);
    this.liveEl = el("div", "molang-live");

    this.filePathEl = el("div", "molang-file-tag");
    this.codeEl = el("pre", "molang-code");

    this.root.replaceChildren(this.headRow, this.filePathEl, this.liveEl, this.codeEl);

    catalog.subscribe(() => {
      // Skip the rebuild while the Molang tab is not showing.
      if (this.key && !this.root.hidden) this.render();
    });
  }

  show(key) {
    if (this.key !== key) {
      this.key = key;
      this.activeTabId = "entity";
    }
    this.render();
  }

  setActive(on) {
    this.active = on;
    this.syncFocus();
  }

  syncFocus() {
    this.root.closest(".wii-solar-right")?.classList.toggle("solar-focus", this.active && this.live);
  }

  updateLive(s, phi) {
    if (!this.active || !this.live || this.root.hidden) return;
    const now = performance.now();
    if (now - this.lastLive < LIVE_INTERVAL_MS) return;
    const entry = this.catalog.get(this.key);
    if (!entry) return;
    this.lastLive = now;

    const { vars, rows } = liveData(entry, s, phi);
    for (const { node, name, index, last } of this.lines) {
      const value = Array.isArray(vars[name]) ? vars[name][index] : last ? vars[name] : undefined;
      if (value !== undefined) node.dataset.live = `= ${formatLive(value)}`;
    }
    rows.forEach(([label, text, state, linked], i) => {
      let cell = this.liveEl.children[i];
      if (!cell) {
        cell = el("span", "molang-live-cell");
        this.liveEl.appendChild(cell);
      }
      cell.textContent = `${label} ${text}`;
      if (state === undefined) return;
      if (this.states.has(label) && this.states.get(label) !== state) {
        flash(cell);
        const line = this.lines.findLast(l => l.name === linked);
        if (line) flash(line.node);
      }
      this.states.set(label, state);
    });
  }

  renderCode(entry) {
    this.lines = [];
    this.states = new Map();
    this.lastLive = 0;
    this.liveEl.replaceChildren();
    this.liveEl.hidden = !this.live;
    this.codeEl.classList.toggle("live", this.live);
    const prefix = `${entry.key}_`;
    const seen = new Map();
    const nodes = this.code.split("\n").flatMap(text => {
      const node = el("span", "molang-line");
      node.textContent = text;
      let name = text.match(/^\s*variable\.astrum_(\w+)\s*=/)?.[1];
      if (name?.startsWith(prefix)) name = name.slice(prefix.length);
      const index = seen.get(name) ?? 0;
      if (name) seen.set(name, index + 1);
      this.lines.push({ node, name, index, last: false });
      return [node, "\n"];
    });
    for (const line of this.lines) line.last = line.index === seen.get(line.name) - 1;
    this.codeEl.replaceChildren(...nodes.slice(0, -1));
  }

  async copyCurrent() {
    const text = this.code;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      this.copyBtn.textContent = "Copied!";
    } catch {
      this.copyBtn.textContent = "Failed";
    }
    setTimeout(() => {
      this.copyBtn.textContent = "Copy";
    }, 1200);
  }

  render() {
    const entry = this.catalog.get(this.key);
    if (!entry) {
      this.code = "";
      this.lines = [];
      this.codeEl.textContent = "";
      this.liveEl.replaceChildren();
      this.filePathEl.textContent = "";
      this.tabsBox.replaceChildren();
      return;
    }

    const tabs = buildBodyMolangTabs(entry);
    if (!tabs.some(t => t.id === this.activeTabId)) {
      this.activeTabId = tabs[0]?.id || "entity";
    }

    this.tabsBox.replaceChildren(
      ...tabs.map(tab => {
        const btn = el("button", `molang-tab${tab.id === this.activeTabId ? " active" : ""}`);
        btn.type = "button";
        btn.textContent = tab.label;
        btn.onclick = () => {
          this.activeTabId = tab.id;
          this.render();
        };
        return btn;
      })
    );

    const active = tabs.find(t => t.id === this.activeTabId) || tabs[0];
    this.filePathEl.textContent = active?.file || "";
    this.code = active?.code || "";
    this.renderCode(entry);
  }
}