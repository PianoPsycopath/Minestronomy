import { $, el } from "./dom.js";
import { calc } from "../core/astronomy/index.js";
import { readObserver } from "./observer.js";
import { SolarInspector } from "../editor/SolarInspector.js";
import { MiniSkyPreview } from "../editor/MiniSkyPreview.js";
import { MolangPreview } from "../editor/MolangPreview.js";
import { CATALOG_TABS, DEFAULT_CATALOG_TAB, tabOf, PRESETS } from "../editor/CelestialCatalog.js";

// Planets tab: sorted by semi-major axis. Earth has no orbital elements, so it counts as 1 AU.
const semiMajor = ({ entry }) => (entry.kind === "earth" ? 1 : entry.el?.[4] ?? 0);
const TAB_SORT = {
  planets: (a, b) => semiMajor(a) - semiMajor(b)
};

// Tabs that have an add button. Stars and moons have none yet.
const ADD_BUTTON = { planets: "solarAddPlanet", comets: "solarAddComet" };

// Replays the slide on a tab body. dir is 1 for a tab to the right, -1 for a tab to the left.
function slideIn(node, dir) {
  node.classList.remove("solar-slide-in");
  node.style.setProperty("--slide-from", `${dir * 14}px`);
  void node.offsetWidth; // Forces a reflow so the animation can restart.
  node.classList.add("solar-slide-in");
  // The class comes off afterwards, so reopening a hidden panel does not replay it.
  node.onanimationend = e => {
    if (e.target === node) node.classList.remove("solar-slide-in");
  };
}

// Manages the Solar System left panel (Catalog tabs <-> View Settings) and the right-hand Object Inspector panel.
export class SolarHud {
  constructor(app) {
    this.app = app;
    this.scene = app.solarScene;
    this.catalog = this.scene.catalog;
    this.rows = [];
    this.selectedKey = null;
    this.leftMode = "catalog";
    this.leftTab = DEFAULT_CATALOG_TAB;

    this.inspector = new SolarInspector(
      this.catalog,
      { nameRoot: $("solarName"), tabsRoot: $("solarTabs"), root: $("solarInspector") },
      {
        particleLoader: app.particleLoader,
        onTextureChange: () => this.onTexturesChanged(),
        onTabChange: id => this.onInspectorTab(id),
        onTabSwitch: dir => slideIn($($("solarInspector").hidden ? "solarMolang" : "solarInspector"), dir)
      }
    );
    this.molang = new MolangPreview(this.catalog, $("solarMolang"));
    this.miniPreview = new MiniSkyPreview(
      $("solarPreviewCanvas"),
      $("solarPreviewCaption"),
      $("solarPreviewBadge"),
      app.particleLoader
    );

    this.buildTabs();
    this.buildCatalogControls();
    this.syncTabBar();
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

  // One button that opens the list of systems. Created here so index.html needs no changes.
  buildCatalogControls() {
    const wrap = el("div", "solar-preset");
    const toggle = el("button", "solar-preset-btn");
    toggle.type = "button";
    const menu = el("div", "solar-preset-menu");
    menu.hidden = true;
    const setOpen = open => {
      menu.hidden = !open;
      toggle.setAttribute("aria-expanded", String(open));
    };
    toggle.onclick = () => setOpen(menu.hidden);
    wrap.onkeydown = e => {
      if (e.key === "Escape") setOpen(false);
    };
    for (const [id, preset] of Object.entries(PRESETS)) {
      const option = el("button", "solar-preset-option");
      option.type = "button";
      option.dataset.preset = id;
      option.textContent = preset.label;
      option.onclick = () => {
        setOpen(false);
        if (id === this.catalog.activePreset) return;
        if (this.catalog.isDirty() && !window.confirm(`Switch to ${preset.label}? Custom bodies and edits are deleted.`)) return;
        this.catalog.applyPreset(id);
      };
      menu.appendChild(option);
    }
    wrap.append(toggle, menu);
    $("solarAddRow").after(wrap);
    this.presetToggle = toggle;
    this.presetMenu = menu;
    setOpen(false);
    this.syncPresetMenu();
  }

  syncPresetMenu() {
    const active = this.catalog.activePreset;
    this.presetToggle.textContent = `System: ${PRESETS[active].label}`;
    for (const option of this.presetMenu.children) {
      option.classList.toggle("active", option.dataset.preset === active);
    }
  }

  buildTabs() {
    $("solarCatalogTabs").replaceChildren(
      ...CATALOG_TABS.map(tab => {
        const btn = el("button", "solar-tab");
        btn.type = "button";
        btn.dataset.tab = tab.id;
        btn.setAttribute("role", "tab");
        btn.textContent = tab.label;
        btn.onclick = () => this.setLeftTab(tab.id);
        return btn;
      })
    );
  }

  // Highlights the active tab and shows only the add button that belongs to it.
  syncTabBar() {
    for (const btn of $("solarCatalogTabs").children) {
      const active = btn.dataset.tab === this.leftTab;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", String(active));
    }
    for (const [tab, id] of Object.entries(ADD_BUTTON)) $(id).hidden = tab !== this.leftTab;
    $("solarAddRow").hidden = !ADD_BUTTON[this.leftTab];
  }

  setLeftTab(id) {
    const next = CATALOG_TABS.some(t => t.id === id) ? id : DEFAULT_CATALOG_TAB;
    if (next === this.leftTab) return;
    const order = CATALOG_TABS.map(t => t.id);
    const dir = order.indexOf(next) > order.indexOf(this.leftTab) ? 1 : -1;
    this.leftTab = next;
    this.syncTabBar();
    this.buildRows();
    this.update();
    const list = $("solarFocusList");
    list.scrollTop = 0;
    slideIn(list, dir);
  }

  // The Molang preview shares the tab body with the editor fields and shows only on its own tab.
  onInspectorTab(id) {
    const molang = id === "molang";
    $("solarInspector").hidden = molang;
    $("solarMolang").hidden = !molang;
    this.molang.setActive(molang);
    if (molang && this.selectedKey) this.molang.show(this.selectedKey);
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

  // Renders only the active tab's bodies.
  buildRows() {
    const list = $("solarFocusList");
    list.replaceChildren();
    this.rows = [];

    this.cometSig = "";
    this.cometDivider = el("div", "solar-catalog-divider");

    const items = [];
    for (const body of this.scene.bodies) {
      const entry = this.catalog.get(body.key);
      if (entry && tabOf(entry) === this.leftTab) items.push({ body, entry });
    }
    const sort = TAB_SORT[this.leftTab];
    if (sort) items.sort(sort);

    if (!items.length) {
      const empty = el("p", "solar-catalog-empty");
      empty.textContent = "Nothing here yet.";
      list.appendChild(empty);
      return;
    }
    for (const { body, entry } of items) this.addRow(list, body, entry, this.leftTab);
  }

  addRow(list, body, entry, group) {
    {
      const row = el("button", "find-row");
      row.type = "button";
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
    this.syncPresetMenu();
    this.buildRows();
    if (type === "add") {
      this.focus(key);
    } else if (type === "reset-all" || (this.selectedKey && !this.catalog.has(this.selectedKey))) {
      this.select(null);
    } else {
      this.syncRightHeader();
      this.syncActions();
    }
    this.update();
    this.renderPreviewNow();
    this.app.music?.sync();
  }

  // Selection and camera focus differ. A dormant comet can be selected and edited even though it cannot take the camera.
  focus(key, options) {
    this.scene.setFocus(key, options);
    this.select(key);
  }

  select(key) {
    const validKey = key && this.catalog.has(key) ? key : null;
    this.selectedKey = validKey;
    if (!validKey) this.molang.setActive(false);
    this.scene.setSelected(validKey);
    // Selecting from the 3D view (or a newly added body) brings its category tab forward.
    if (validKey) this.setLeftTab(tabOf(this.catalog.get(validKey)));

    const isSolarTab = this.app.state.activeTab === "solar";
    this.syncPanelVisibility(isSolarTab);

    if (validKey) {
      this.syncRightHeader();
      this.inspector.show(validKey);
      this.syncActions();
      this.renderPreviewNow();
    }
    this.update();
    this.app.music?.sync();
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
    this.molang.updateLive(s, phi);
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
      `${this.catalog.get("earth").label} distance: ${info.earthAu.toFixed(3)} AU`
    ].map(text => {
      const div = document.createElement("div");
      div.textContent = text;
      return div;
    });
    $("solarInfo").replaceChildren(...lines);
  }
}