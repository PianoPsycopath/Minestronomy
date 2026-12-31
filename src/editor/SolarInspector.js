import { el } from "../ui/dom.js";
import { COMET_BASE } from "../config/index.js";
import { BASE_EARTH_RADIUS_KM, EARTH_RADIUS_BLOCKS } from "../config/world.js";
import { EARTH_DEFAULTS, EARTH_ROTATION_HOURS } from "./CelestialCatalog.js";
import { rgbStringToHex, hexToRgbString, tintToHex, hexToTint } from "./colorConvert.js";

const WHITE = [1, 1, 1];

const at = (path) => ({
  read: (entry) => path.reduce((node, step) => node?.[step], entry),
  write: (_, value) => [[path, value]]
});

const text = (label, path) => ({ type: "text", label, ...at(path) });
const num = (label, path, min, max, nullable = false) => ({ type: "number", label, min, max, nullable, ...at(path) });
// Same as num, but shows a default when a saved entry predates the field.
const numD = (label, path, min, max, def) => {
  const base = at(path);
  return { type: "number", label, min, max, ...base, read: (e) => base.read(e) ?? def };
};
const round = (value, digits) => Number(value.toFixed(digits));

// Two views of the stored radiusScale. Fields with the same link refresh each other.
const RADIUS_MIN = 0.1;
const RADIUS_MAX = 10;
const radiusScaleOf = (e) => e.radiusScale ?? EARTH_DEFAULTS.radiusScale;
const EARTH_RADIUS_KM_FIELD = {
  type: "number",
  label: "Radius (km)",
  link: "radius",
  min: BASE_EARTH_RADIUS_KM * RADIUS_MIN,
  max: BASE_EARTH_RADIUS_KM * RADIUS_MAX,
  read: (e) => round(radiusScaleOf(e) * BASE_EARTH_RADIUS_KM, 2),
  write: (_, km) => [[["radiusScale"], km / BASE_EARTH_RADIUS_KM]]
};
const EARTH_RADIUS_SCALE_FIELD = {
  type: "number",
  label: "Radius scale",
  link: "radius",
  min: RADIUS_MIN,
  max: RADIUS_MAX,
  read: (e) => round(radiusScaleOf(e), 6),
  write: (_, value) => [[["radiusScale"], value]]
};

const color = (read, write) => ({ type: "color", label: "Color", read, write });

const hiresNum = (label, key, min, max) => ({
  type: "number",
  label,
  min,
  max,
  read: (e) => e.hires?.[key] ?? e.size ?? 4,
  write: (e, value) => [[["hires"], { ...e.hires, [key]: value }]]
});

// One color input sets both values. The scene reads col and the export reads tint.
const planetColor = color(
  (e) => rgbStringToHex(e.col),
  (_, hex) => [[["col"], hexToRgbString(hex)], [["tint"], hexToTint(hex)]]
);
const hiresColor = color(
  (e) => tintToHex(e.hires?.tint ?? WHITE),
  (e, hex) => [[["hires"], { ...e.hires, tint: hexToTint(hex) }]]
);
const cometColor = color((e) => tintToHex(e.tint), (_, hex) => [[["tint"], hexToTint(hex)]]);
const fixedColor = color((e) => e.color, (_, hex) => [[["color"], hex]]);

const NAME_FIELD = text("Name", ["label"]);

// Empty means null, which means the body orbits the system's primary star.
const PARENT_FIELD = {
  type: "text",
  label: "Orbits (key)",
  nullable: true,
  placeholder: "primary star",
  read: (e) => e.parentKey ?? "",
  write: (_, value) => [[["parentKey"], value]]
};

const ROLE_FIELD = {
  type: "select",
  label: "Role",
  options: [["primary", "Primary"], ["companion", "Companion"]],
  read: (e) => e.role ?? "primary",
  write: (_, value) => [[["role"], value]]
};

const TEXTURE_TAB = { id: "texture", label: "Texture", textures: true };
const MOLANG_TAB = { id: "molang", label: "Molang", molang: true };

const PLANET_ORBIT_FIELDS = [
  num("Period (d)", ["el", 0], 1, 1e6),
  num("Mean long. (°)", ["el", 1], -720, 720),
  num("Perihelion long. (°)", ["el", 2], -720, 720),
  num("Eccentricity", ["el", 3], 0, 0.95),
  num("Semi-major (AU)", ["el", 4], 0.05, 100),
  num("Inclination (°)", ["el", 5], 0, 90),
  num("Asc. node (°)", ["el", 6], -720, 720)
];

const COMET_ORBIT_FIELDS = [
  num("Perihelion day", ["perihelionDay"], -1e7, 1e7),
  num("Period (d)", ["period"], 200, 1e7),
  num("Perihelion q (AU)", ["q"], 0.05, 2.5),
  num("Inclination (°)", ["inc"], 0, 180),
  num("Asc. node (°)", ["Om"], -360, 360),
  num("Arg. perihelion (°)", ["w"], -360, 360)
];

// Editor tabs per body kind. One tab shows at a time. Each tab holds fields, an optional note,
// and either the texture slots (textures) or the Molang preview (molang).
const TABS = {
  sun: () => [
    { id: "appearance", label: "Appearance", fields: [fixedColor, num("Orrery marker scale", ["size"], 0.1, 10)] },
    TEXTURE_TAB,
    {
      id: "star",
      label: "Star",
      fields: [ROLE_FIELD],
      note: "The Sun is the origin for now. Companion stars are stored but not simulated yet."
    },
    MOLANG_TAB
  ],
  earth: () => [
    {
      id: "observer",
      label: "Observer",
      fields: [
        numD("Axial tilt (°)", ["tiltDeg"], 0, 90, EARTH_DEFAULTS.tiltDeg),
        EARTH_RADIUS_KM_FIELD,
        EARTH_RADIUS_SCALE_FIELD,
        numD("Year length (d)", ["yearLengthDays"], 1, 1e6, EARTH_DEFAULTS.yearLengthDays),
        { type: "static", label: "Rotation", value: `${EARTH_ROTATION_HOURS} h (fixed)` }
      ],
      note: `Radius and scale are linked. They set how Z maps to latitude (scale 1 = ${EARTH_RADIUS_BLOCKS.toLocaleString("en-US")} blocks). Rotation stays 24 h. Year length is the orbital period about the primary.`
    },
    { id: "system", label: "System", fields: [PARENT_FIELD] },
    MOLANG_TAB
  ],
  moon: () => [
    TEXTURE_TAB,
    {
      id: "orbit",
      label: "Orbit",
      fields: [
        { ...PARENT_FIELD, label: "Parent (key)", placeholder: "earth", read: (e) => e.parentKey ?? "earth" },
        numD("Distance scale", ["distanceScale"], 0.1, 10, 1)
      ],
      note: "Distance scale is stored for the solar view. The sky math does not use it yet."
    },
    MOLANG_TAB
  ],
  planet: (view) => [
    {
      id: "particle",
      label: view === "zoomed" ? "Spyglass" : "Particle",
      textures: true,
      fields:
        view === "zoomed"
          ? [hiresColor, hiresNum("Size", "size", 0.5, 20)]
          : [planetColor, num("Particle size", ["size"], 0.5, 20)]
    },
    TEXTURE_TAB,
    { id: "orbit", label: "Orbit", fields: PLANET_ORBIT_FIELDS },
    { id: "system", label: "System", fields: [PARENT_FIELD] },
    {
      id: "brightness",
      label: "Brightness",
      fields: [num("Peak", ["peak"], 0, 1), num("Flux at max", ["fmax"], 1e-6, 100)]
    },
    MOLANG_TAB
  ],
  comet: () => [
    {
      id: "appearance",
      label: "Appearance",
      fields: [cometColor, num("Brightness", ["brightScale"], 0.1, 20), num("Tail scale", ["tailScale"], 0.1, 10)]
    },
    TEXTURE_TAB,
    { id: "orbit", label: "Orbit", fields: COMET_ORBIT_FIELDS },
    MOLANG_TAB
  ]
};

const safeKey = (key) => key.replace(/[^\w-]/g, "_");
const fileName = (path) => `${path.split("/").pop()}.png`;

function textureSlots(entry, view, loader) {
  if (entry.kind === "sun" || entry.kind === "moon") {
    return [{ label: "Texture", path: loader.configs[entry.kind]?.texturePath }];
  }
  if (entry.kind === "comet") {
    return [
      { label: "Coma", path: COMET_BASE.texture },
      { label: "Tail", path: COMET_BASE.tailTexture }
    ];
  }
  if (entry.kind !== "planet") return [];

  if (view === "zoomed") {
    return [
      {
        label: "Planet texture",
        path: entry.hires?.texture,
        uniquePath: `textures/environment/planet_${safeKey(entry.key)}`,
        assign: (e, path) => [[["hires"], { ...e.hires, texture: path }]]
      }
    ];
  }
  return [
    {
      label: "Particle texture",
      path: entry.texture ?? loader.configs[entry.key]?.texturePath,
      uniquePath: `textures/environment/${safeKey(entry.key)}`,
      assign: (_, path) => [[["texture"], path]]
    }
  ];
}

export class SolarInspector {
  // roots: { nameRoot, tabsRoot, root }. The name field and the tab bar stay put while the tab body changes.
  constructor(catalog, roots, { particleLoader, onTextureChange, onTabChange, onTabSwitch }) {
    this.catalog = catalog;
    this.nameRoot = roots.nameRoot;
    this.tabsRoot = roots.tabsRoot;
    this.root = roots.root;
    this.particleLoader = particleLoader;
    this.onTextureChange = onTextureChange;
    this.onTabChange = onTabChange;
    this.onTabSwitch = onTabSwitch;
    this.key = null;
    this.view = "normal";
    this.tab = null;
    // The inspector does not redraw on its own edits. A redraw would remove keyboard focus.
    catalog.subscribe(({ type }) => {
      if (type !== "edit") this.render();
    });
  }

  show(key) {
    this.key = key;
    this.render();
  }

  setView(view) {
    this.view = view === "zoomed" ? "zoomed" : "normal";
    this.render();
  }

  setTab(id) {
    if (id === this.tab) return;
    const order = (TABS[this.catalog.get(this.key)?.kind]?.(this.view) ?? []).map((t) => t.id);
    const dir = order.indexOf(id) > order.indexOf(this.tab) ? 1 : -1;
    this.tab = id;
    this.render();
    this.root.parentElement.scrollTop = 0;
    this.onTabSwitch?.(dir);
  }

  render() {
    this.root.replaceChildren();
    this.tabsRoot.replaceChildren();
    this.nameRoot.replaceChildren();
    const entry = this.catalog.get(this.key);
    const tabs = entry && TABS[entry.kind]?.(this.view);
    if (!tabs) {
      this.onTabChange?.(null);
      return;
    }
    // Keep the current tab when the next body has one with the same id, otherwise fall back to the first.
    const active = tabs.find((t) => t.id === this.tab) ?? tabs[0];
    this.tab = active.id;

    this.nameRoot.appendChild(this.renderField(entry, NAME_FIELD));
    this.tabsRoot.append(
      ...tabs.map((tab) => {
        const button = el("button", `solar-tab${tab === active ? " active" : ""}`);
        button.type = "button";
        button.setAttribute("role", "tab");
        button.setAttribute("aria-selected", String(tab === active));
        button.textContent = tab.label;
        button.onclick = () => this.setTab(tab.id);
        return button;
      })
    );

    if (!active.molang) this.renderTabBody(entry, active);
    this.onTabChange?.(active.id);
  }

  renderTabBody(entry, tab) {
    if (tab.textures) this.renderTextures(entry, tab);
    for (const spec of tab.fields ?? []) this.root.appendChild(this.renderField(entry, spec));
    if (tab.note) {
      const note = el("p", "solar-note");
      note.textContent = tab.note;
      this.root.appendChild(note);
    }
  }

  renderTextures(entry, tab) {
    // The Texture tab is the planet itself. The particle tab follows the preview mode.
    const view = tab.id === "texture" ? "zoomed" : this.view;
    const slots = textureSlots(entry, view, this.particleLoader);
    for (const slot of slots) this.root.appendChild(this.renderTextureRow(entry, slot));
  }

  renderTextureRow(entry, slot) {
    const row = el("div", "solar-tex-row");
    const thumb = el("canvas", "solar-tex-thumb");
    thumb.width = thumb.height = 88;
    this.paintThumbnail(thumb, this.particleLoader.textures[slot.path]);

    const meta = el("div", "solar-tex-meta");
    const label = el("span", "solar-tex-label");
    label.textContent = slot.label;
    const path = el("span", "solar-tex-path");
    path.textContent = slot.path ? fileName(slot.path) : "Default";
    path.title = slot.path ?? "";
    meta.append(label, path);

    const button = el("button", "wii-pill-btn aqua sm solar-tex-btn");
    button.type = "button";
    button.textContent = "Swap";
    button.disabled = !slot.path && !slot.uniquePath;

    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = "image/png";
    picker.hidden = true;

    const apply = async (file) => {
      if (!file) return;
      try {
        await this.swapTexture(entry, slot, file);
        this.render();
      } catch {
        row.classList.add("error");
        path.textContent = "Not a valid PNG";
      }
    };

    const open = () => picker.click();
    button.onclick = open;
    thumb.onclick = open;
    picker.onchange = () => {
      apply(picker.files?.[0]);
      picker.value = "";
    };
    row.ondragover = (e) => {
      e.preventDefault();
      row.classList.add("drag");
    };
    row.ondragleave = () => row.classList.remove("drag");
    row.ondrop = (e) => {
      e.preventDefault();
      row.classList.remove("drag");
      apply(e.dataTransfer?.files?.[0]);
    };

    row.append(thumb, meta, button, picker);
    return row;
  }

  paintThumbnail(canvas, image) {
    const g = canvas.getContext("2d");
    g.clearRect(0, 0, canvas.width, canvas.height);
    if (!image) return;
    const scale = Math.min(canvas.width / image.width, canvas.height / image.height);
    const w = image.width * scale;
    const h = image.height * scale;
    g.imageSmoothingEnabled = false;
    g.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  }

  // A planet swap always goes to the file of that body. Other bodies can share the old file.
  async swapTexture(entry, slot, file) {
    const path = slot.uniquePath ?? slot.path;
    await this.particleLoader.replaceTexture(path, file);
    // The export reads the catalog, so the catalog must name the new file.
    if (slot.assign) this.catalog.setMany(entry.key, slot.assign(this.catalog.get(entry.key), path));
    this.onTextureChange();
  }

  renderField(entry, spec) {
    const row = el("label", "solar-field");
    const name = el("span", "solar-field-name");
    name.textContent = spec.label;
    const input = el("input", "solar-field-input");
    row.append(name, input);

    const fresh = () => this.catalog.get(entry.key);
    const commit = (value) => {
      this.catalog.setMany(entry.key, spec.write(fresh(), value));
      if (!spec.link) return;
      for (const other of this.root.querySelectorAll(`[data-link="${spec.link}"]`)) other.refresh();
    };

    if (spec.type === "static") {
      const value = el("span", "solar-field-static");
      value.textContent = spec.value;
      input.replaceWith(value);
    } else if (spec.type === "select") {
      const select = el("select", "solar-field-input");
      for (const [value, label] of spec.options) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        select.appendChild(option);
      }
      select.value = spec.read(entry);
      select.onchange = () => commit(select.value);
      input.replaceWith(select);
    } else if (spec.type === "color") {
      input.type = "color";
      input.value = spec.read(entry);
      input.onchange = () => commit(input.value);
    } else if (spec.type === "text") {
      input.type = "text";
      input.placeholder = spec.placeholder ?? "";
      input.value = spec.read(entry);
      input.onchange = () => {
        const value = input.value.trim();
        if (!value && spec.nullable) commit(null);
        else if (!value) input.value = spec.read(fresh());
        else commit(value);
      };
    } else {
      input.type = "number";
      input.step = "any";
      input.placeholder = spec.nullable ? "always on" : "";
      input.value = spec.read(entry) ?? "";
      if (spec.link) {
        input.dataset.link = spec.link;
        input.refresh = () => (input.value = spec.read(fresh()));
      }
      input.onchange = () => this.commitNumber(spec, input, fresh, commit);
    }
    return row;
  }

  commitNumber(spec, input, fresh, commit) {
    const raw = input.value.trim();
    if (raw === "" && spec.nullable) {
      commit(null);
      return;
    }
    const parsed = Number(raw);
    if (raw === "" || !Number.isFinite(parsed)) {
      input.value = spec.read(fresh()) ?? "";
      return;
    }
    const value = Math.min(spec.max, Math.max(spec.min, parsed));
    input.value = value;
    commit(value);
  }
}