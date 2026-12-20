import { $, el } from "./dom.js";
import { calc } from "../core/astronomy/index.js";
import { readObserver } from "./observer.js";
import { SolarInspector } from "../editor/SolarInspector.js";
import { MiniSkyPreview } from "../editor/MiniSkyPreview.js";
import { MolangPreview } from "../editor/MolangPreview.js";
import { CATALOG_GROUPS, groupOf } from "../editor/CelestialCatalog.js";

// Within a group: planets sort by semi-major axis, the Earth system lists Earth before its moons.
const GROUP_SORT = {
  planets: (a, b) => (a.entry.el?.[4] ?? 0) - (b.entry.el?.[4] ?? 0),
  earth: (a, b) => (a.entry.kind === "earth" ? 0 : 1) - (b.entry.kind === "earth" ? 0 : 1)
};

// Manages the Solar System left panel (Catalog <-> View Settings) and right-hand Object Inspector panel.
export class SolarHud {
  constructor(app) {
    this.app = app;
    this.scene = app.solarScene;
    this.catalog = this.scene.catalog;
    this.rows = [];
    this.selectedKey = null;
    this.leftMode = "catalog";

    this.inspector = new SolarInspector(this.catalog, $("solarInspector"), {
      particleLoader: app.particleLoader,
      onTextureChange: () => this.onTexturesChanged()
    });
    this.molang = new MolangPreview(this.catalog, $("solarMolang"));
    this.miniPreview = new MiniSkyPreview(
      $("solarPreviewCanvas"),
      $("solarPreviewCaption"),
      $("solarPreviewBadge"),
      app.particleLoader
    );

    this.buildRows();
    this.bindLeftPanel();
    this.bindRightPanel();

    this.scene.onPick = key => this.focus(key, { keepCloseZoom: true });
    this.catalog.subscribe(event => this.onCatalogChange(event));
    this.select(null);
  }

  bindLeftPanel() {
    $("solarOpenSettings").onclick = () => this.setLeftMode("settings");
    $("solarCloseSettings").onclick = () => this.setLeftMode("catalog");

    $("solarScaleGroup").querySelectorAll(".wii-seg").forEach(btn => {
      btn.onclick = () => {
        $("solarScaleGroup").querySelectorAll(".wii-seg").forEach(b => b.classList.toggle("active", b === btn));
        this.scene.setScale(btn.dataset.scale);
      };
    });

    const syncVisibility = () =>
      this.scene.setVisibility({
        orbits: $("solarOrbits").checked,
        labels: $("solarLabels").checked,
        rings: $("solarRings").checked,
        comets: $("solarComets").checked
      });
    for (const id of ["solarOrbits", "solarLabels", "solarRings", "solarComets"]) {
      $(id).onchange = syncVisibility;
    }

    $("solarAddPlanet").onclick = () => this.catalog.addPlanet();
    $("solarAddComet").onclick = () => this.catalog.addComet();
    $("solarResetAll").onclick = () => {
      if (window.confirm("Reset all bodies to defaults? Custom bodies are deleted.")) {
        this.catalog.resetAll();
      }
    };
  }

  bindRightPanel() {
    $("solarRightClose").onclick = () => this.select(null);
    $("solarResetBody").onclick = () => {
      if (this.selectedKey) this.catalog.resetBody(this.selectedKey);
    };

    $("solarPreviewModeGroup").querySelectorAll(".solar-mode-btn").forEach(btn => {
      btn.onclick = () => {
        const mode = btn.dataset.preview;
        $("solarPreviewModeGroup").querySelectorAll(".solar-mode-btn").forEach(b => b.classList.toggle("active", b === btn));
        $("solarPreviewWrap").dataset.mode = mode;
        this.miniPreview.setMode(mode);
        this.inspector.setView(mode);
        this.renderPreviewNow();
      };
    });
  }

  setLeftMode(mode) {
    this.leftMode = mode === "settings" ? "settings" : "catalog";
    $("solarCatalogView").hidden = this.leftMode !== "catalog";
    $("solarSettingsView").hidden = this.leftMode !== "settings";
  }

  syncPanelVisibility(isSolarTab) {
    $("solarHud").hidden = !isSolarTab;
    $("solarRightPanel").hidden = !isSolarTab || !this.selectedKey;
  }

  onTexturesChanged() {
    this.scene.rebuild();
    this.renderPreviewNow();
  }

  syncPreviewTextures() {
    this.miniPreview.syncStarbox();
  }

  buildRows() {
    const list = $("solarFocusList");
    list.replaceChildren();
    this.rows = [];

    this.cometSig = "";
    this.cometDivider = el("div", "solar-catalog-divider");

    const buckets = new Map(CATALOG_GROUPS.map(g => [g.id, []]));
    for (const body of this.scene.bodies) {
      const entry = this.catalog.get(body.key);
      if (entry) buckets.get(groupOf(entry)).push({ body, entry });
    }

    for (const group of CATALOG_GROUPS) {
      const items = buckets.get(group.id);
      if (!items.length) continue;
      const header = el("div", "solar-group-label solar-catalog-group");
      header.textContent = group.label;
      list.appendChild(header);
      const sort = GROUP_SORT[group.id];
      if (sort) items.sort(sort);
      for (const { body, entry } of items) this.addRow(list, body, entry, group.id);
    }
  }

  addRow(list, body, entry, group) {
    {
      const row = el("button", "find-row");
      row.type = "button";
      if (entry.kind === "moon") row.classList.add("nested");
      const dot = el("span", "sw-dot");
      dot.style.background = body.color;
      const name = el("span", "find-name");
      name.textContent = body.label;
      const readout = el("span", "find-alt");
      readout.textContent = "—";
      row.append(dot, name, readout);
      row.onclick = () => this.focus(body.key);

      if (this.catalog.isCustom(body.key)) {
        const wrap = el("div", "solar-row-wrap");
        const del = el("button", "solar-row-del");
        del.type = "button";
        del.title = `Remove ${body.label}`;
        del.setAttribute("aria-label", `Remove ${body.label}`);
        del.textContent = "×";
        del.onclick = e => {
          e.stopPropagation();
          this.catalog.remove(body.key);
        };
        wrap.append(row, del);
        list.appendChild(wrap);
      } else {
        list.appendChild(row);
      }

      this.rows.push({ key: body.key, row, readout, group, node: row.parentElement === list ? row : row.parentElement });
    }
  }

  // Active comets first, then a thin divider, then dormant ones. Reorders only when the order changes.
  syncCometOrder() {
    const comets = this.rows.filter(r => r.group === "comets");
    if (!comets.length) return;
    const state = comets.map(r => ({ r, active: this.scene.describe(r.key)?.active ?? true }));
    state.sort((a, b) => Number(b.active) - Number(a.active));
    const sig = state.map(s => `${s.r.key}:${s.active ? 1 : 0}`).join("|");
    if (sig === this.cometSig) return;
    this.cometSig = sig;

    const list = $("solarFocusList");
    this.cometDivider.remove();
    const mixed = state.some(s => s.active) && state.some(s => !s.active);
    let dividerPlaced = !mixed;
    for (const { r, active } of state) {
      if (!active && !dividerPlaced) {
        list.appendChild(this.cometDivider);
        dividerPlaced = true;
      }
      list.appendChild(r.node);
    }
  }

  onCatalogChange({ type, key }) {
    this.buildRows();
    if (type === "add") {
      this.focus(key);
    } else if (this.selectedKey && !this.catalog.has(this.selectedKey)) {
      this.select(null);
    } else {
      this.syncRightHeader();
      this.syncActions();
    }
    this.update();
    this.renderPreviewNow();
  }

  // Selection and camera focus differ. A dormant comet can be selected and edited even though it cannot take the camera.
  focus(key, options) {
    this.scene.setFocus(key, options);
    this.select(key);
  }

  select(key) {
    const validKey = key && this.catalog.has(key) ? key : null;
    this.selectedKey = validKey;
    this.scene.setSelected(validKey);

    const isSolarTab = this.app.state.activeTab === "solar";
    this.syncPanelVisibility(isSolarTab);

    if (validKey) {
      this.syncRightHeader();
      this.inspector.show(validKey);
      this.molang.show(validKey);
      this.syncActions();
      this.renderPreviewNow();
    }
    this.update();
  }

  syncRightHeader() {
    if (!this.selectedKey) return;
    const body = this.scene.bodyByKey[this.selectedKey];
    const entry = this.catalog.get(this.selectedKey);
    if (!entry) return;
    $("solarRightDot").style.background = body?.color || entry.color || "#74e0ff";
    $("solarRightTitle").textContent = body?.label || entry.label || entry.key;
    $("solarRightKind").textContent = (entry.kind || "body").toUpperCase();
  }

  syncActions() {
    if (!this.selectedKey) return;
    const custom = this.catalog.isCustom(this.selectedKey);
    const button = $("solarResetBody");
    button.textContent = custom ? "Delete Object" : "Reset Object";
    button.disabled = !custom && !this.catalog.isModified(this.selectedKey);
  }

  renderPreviewNow() {
    if (!this.selectedKey || this.app.state.activeTab !== "solar") return;
    const observer = readObserver();
    const s = calc(this.app.state.t, observer.Z, this.catalog);
    this.renderPreview(s, observer.phi);
  }

  renderPreview(s, phi) {
    if (!this.selectedKey || $("solarRightPanel").hidden) return;
    const entry = this.catalog.get(this.selectedKey);
    if (!entry) return;
    this.miniPreview.render(entry, s, phi, this.catalog);
  }

  update() {
    const scene = this.scene;

    this.syncCometOrder();

    for (const r of this.rows) {
      const info = scene.describe(r.key);
      if (!info) continue;
      r.readout.textContent = info.active ? `${info.sunAu.toFixed(2)} AU` : "dormant";
      r.row.classList.toggle("disabled", !info.active);
      r.row.classList.toggle("focused", r.key === this.selectedKey);
    }

    if (!this.selectedKey) return;
    const info = scene.describe(this.selectedKey);
    if (!info) return;

    const lines = [
      `Sun distance: ${info.sunAu.toFixed(3)} AU`,
      `Earth distance: ${info.earthAu.toFixed(3)} AU`
    ].map(text => {
      const div = document.createElement("div");
      div.textContent = text;
      return div;
    });
    $("solarInfo").replaceChildren(...lines);
  }
}