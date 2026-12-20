import { el } from "../ui/dom.js";
import { COMET_BASE } from "../config/index.js";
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

const NAME = { fields: [text("Name", ["label"])] };
const TEXTURES = { textures: true };

// Empty means null, which means the body orbits the system's primary star.
const PARENT_FIELD = {
  type: "text",
  label: "Orbits (key)",
  nullable: true,
  placeholder: "primary star",
  read: (e) => e.parentKey ?? "",
  write: (_, value) => [[["parentKey"], value]]
};
const SYSTEM = { title: "SYSTEM", fields: [PARENT_FIELD] };

const ROLE_FIELD = {
  type: "select",
  label: "Role",
  options: [["primary", "Primary"], ["companion", "Companion"]],
  read: (e) => e.role ?? "primary",
  write: (_, value) => [[["role"], value]]
};

const SUN_SCHEMA = [
  NAME,
  TEXTURES,
  { title: "APPEARANCE", fields: [fixedColor, num("Orrery marker scale", ["size"], 0.1, 10)] },
  { title: "STAR", fields: [ROLE_FIELD] },
  { note: "The Sun is the origin for now. Companion stars are stored but not simulated yet." }
];

const EARTH_SCHEMA = [
  NAME,
  {
    title: "OBSERVER",
    fields: [
      numD("Axial tilt (°)", ["tiltDeg"], 0, 90, EARTH_DEFAULTS.tiltDeg),
      numD("Radius scale (latitude)", ["radiusScale"], 0.1, 10, EARTH_DEFAULTS.radiusScale),
      numD("Year length (d)", ["yearLengthDays"], 1, 1e6, EARTH_DEFAULTS.yearLengthDays),
      { type: "static", label: "Rotation", value: `${EARTH_ROTATION_HOURS} h (fixed)` }
    ]
  },
  SYSTEM,
  { note: "Radius scale changes how blocks map to latitude. Year length is the orbital period about the primary." }
];

const MOON_SCHEMA = [
  NAME,
  TEXTURES,
  {
    title: "ORBIT",
    fields: [
      { ...PARENT_FIELD, label: "Parent (key)", placeholder: "earth", read: (e) => e.parentKey ?? "earth" },
      numD("Distance scale", ["distanceScale"], 0.1, 10, 1)
    ]
  },
  { note: "Distance scale is stored for the solar view. The sky math does not use it yet." }
];

const PLANET_ORBIT = {
  title: "ORBIT",
  fields: [
    num("Period (d)", ["el", 0], 1, 1e6),
    num("Mean long. (°)", ["el", 1], -720, 720),
    num("Perihelion long. (°)", ["el", 2], -720, 720),
    num("Eccentricity", ["el", 3], 0, 0.95),
    num("Semi-major (AU)", ["el", 4], 0.05, 100),
    num("Inclination (°)", ["el", 5], 0, 90),
    num("Asc. node (°)", ["el", 6], -720, 720)
  ]
};

const PLANET_BRIGHTNESS = {
  title: "BRIGHTNESS",
  fields: [num("Peak", ["peak"], 0, 1), num("Flux at max", ["fmax"], 1e-6, 100)]
};

const COMET_ORBIT = {
  title: "ORBIT",
  fields: [
    num("Perihelion day", ["perihelionDay"], -1e7, 1e7),
    num("Period (d)", ["period"], 200, 1e7),
    num("Perihelion q (AU)", ["q"], 0.05, 2.5),
    num("Inclination (°)", ["inc"], 0, 180),
    num("Asc. node (°)", ["Om"], -360, 360),
    num("Arg. perihelion (°)", ["w"], -360, 360)
  ]
};

const SCHEMAS = {
  sun: () => SUN_SCHEMA,
  earth: () => EARTH_SCHEMA,
  moon: () => MOON_SCHEMA,
  planet: (view) => [
    NAME,
    TEXTURES,
    view === "zoomed"
      ? { title: "SPYGLASS", fields: [hiresColor, hiresNum("Size", "size", 0.5, 20)] }
      : { title: "PARTICLE", fields: [planetColor, num("Particle size", ["size"], 0.5, 20)] },
    PLANET_ORBIT,
    SYSTEM,
    PLANET_BRIGHTNESS
  ],
  comet: () => [
    NAME,
    TEXTURES,
    {
      title: "APPEARANCE",
      fields: [cometColor, num("Brightness", ["brightScale"], 0.1, 20), num("Tail scale", ["tailScale"], 0.1, 10)]
    },
    COMET_ORBIT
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
        label: "Spyglass texture",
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
  constructor(catalog, root, { particleLoader, onTextureChange }) {
    this.catalog = catalog;
    this.root = root;
    this.particleLoader = particleLoader;
    this.onTextureChange = onTextureChange;
    this.key = null;
    this.view = "normal";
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

  render() {
    this.root.replaceChildren();
    const entry = this.catalog.get(this.key);
    const schema = entry && SCHEMAS[entry.kind];
    if (!schema) return;

    for (const section of schema(this.view)) {
      if (section.note) {
        const note = el("p", "solar-note");
        note.textContent = section.note;
        this.root.appendChild(note);
        continue;
      }
      if (section.textures) {
        this.renderTextures(entry);
        continue;
      }
      if (section.title) this.root.appendChild(this.renderTitle(section.title));
      for (const spec of section.fields) this.root.appendChild(this.renderField(entry, spec));
    }
  }

  renderTitle(label) {
    const title = el("div", "solar-group-label");
    title.textContent = label;
    return title;
  }

  renderTextures(entry) {
    const slots = textureSlots(entry, this.view, this.particleLoader);
    if (!slots.length) return;
    this.root.appendChild(this.renderTitle("TEXTURE"));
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

  // Custom bodies get their own file so a swap cannot overwrite a texture other bodies share.
  async swapTexture(entry, slot, file) {
    const detached = Boolean(slot.uniquePath) && (this.catalog.isCustom(entry.key) || !slot.path);
    const path = detached ? slot.uniquePath : slot.path;
    await this.particleLoader.replaceTexture(path, file);
    if (detached && path !== slot.path) {
      this.catalog.setMany(entry.key, slot.assign(this.catalog.get(entry.key), path));
    }
    this.onTextureChange();
  }

  renderField(entry, spec) {
    const row = el("label", "solar-field");
    const name = el("span", "solar-field-name");
    name.textContent = spec.label;
    const input = el("input", "solar-field-input");
    row.append(name, input);

    const fresh = () => this.catalog.get(entry.key);
    const commit = (value) => this.catalog.setMany(entry.key, spec.write(fresh(), value));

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