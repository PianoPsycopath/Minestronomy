import { $, el, tintRgb } from "../dom.js";
import { readObserver } from "../observer.js";
import { cap } from "../../core/math.js";
import { getCalendarInfo, getMonthSpan } from "../../core/calendar.js";
import { EVENT_KINDS, allBodies, bodiesKey, keepComets, findEventsInRange, findCometSpans } from "../../forecast/index.js";
import { getForecastRange } from "./forecastRange.js";
import { buildWeekBlock, buildDayOfWeekRow } from "./forecastBoard.js";
import { renderSide } from "./forecastSide.js";
import { renderNextBar } from "./forecastNext.js";
import { readSpan, paintCometMarkers, renderCometList, renderCometDay } from "./cometView.js";
import { BoardMotion } from "./forecastMotion.js";

const RESCAN_DELAY_MS = 150;
const CHIPS_PER_PAGE = 8;

const GROUP_KINDS = { planets: ["mm", "pp", "opp"], comets: ["com"] };

const FOCUS_KINDS = { sun: ["sol"], moon: ["lun", "mm"], planet: ["mm", "pp", "opp"], comet: ["com"] };

function groupByDay(events) {
  const byDay = new Map();
  for (const ev of events) {
    const d = Math.floor(ev.t);
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d).push(ev);
  }
  return byDay;
}

export class ForecastPanel {
  constructor(app) {
    this.app = app;
    this.catalog = app.state.catalog;
    // Month gives an overview first. index.html mirrors this default.
    this.view = "month";
    // A null anchor means the board follows the current sky day.
    this.anchor = null;
    this.cats = new Set([...Object.keys(EVENT_KINDS), "vis"]);
    this.bodies = allBodies(this.catalog);
    this.knownKeys = { planets: new Set(), comets: new Set() };
    this.bodyChips = [];
    this.bodyGroups = [];
    this.focused = null;
    this.filtersOpen = false;
    this.openSection = null;
    this.chipPage = { planets: 0, comets: 0 };
    this.scan = null;
    this.cache = null;
    this.comets = [];
    this.ctx = null;
    this.hover = null;
    this.pinned = null;
    this.nextKind = "lun";
    this.nextPage = 0;
    this.nextCache = null;
    this.timer = null;
    this.motion = new BoardMotion($("fcBoard"));
    this.pendingMotion = null;
    this.rangeKey = null;
    this.sideDay = null;
    this.bind();
    this.bindDisclosures();
    this.buildBodyBar();
    this.catalog.subscribe(() => this.onCatalogChange());
  }

  bind() {
    $("viewGroup").querySelectorAll(".wii-seg").forEach(btn => {
      btn.onclick = () => {
        const view = btn.dataset.view;
        if (view !== this.view) this.queueMotion("morph");
        this.markView(view);
        this.view = view;
        this.update();
      };
    });

    $("fcPrev").onclick = () => this.shift(-1);
    $("fcNext").onclick = () => this.shift(1);
    $("fcPrevYear").onclick = () => this.shiftYear(-1);
    $("fcNextYear").onclick = () => this.shiftYear(1);
    $("fcToday").onclick = () => {
      this.queueMotion("fade");
      this.anchor = null;
      this.pinned = null;
      this.update();
    };

    $("catGroup").querySelectorAll(".wii-seg").forEach(btn => {
      btn.onclick = () => {
        const k = btn.dataset.cat;
        if (this.cats.has(k)) this.cats.delete(k);
        else this.cats.add(k);
        btn.classList.toggle("active", this.cats.has(k));
        this.syncBodyBar();
        this.update();
      };
    });

    $("nextKindGroup").querySelectorAll(".wii-seg").forEach(btn => {
      btn.onclick = () => {
        this.setNextKind(btn.dataset.next);
        renderNextBar(this);
      };
    });

    $("fcBoard").onmouseleave = () => {
      this.hover = null;
      this.renderSide();
    };

    const search = $("bodySearch");
    if (search) {
      search.oninput = () => this.renderHits(search.value);
      search.onkeydown = e => {
        if (e.key === "Escape") {
          search.value = "";
          this.renderHits("");
          return;
        }
        if (e.key !== "Enter") return;
        const hits = this.searchHits(search.value);
        if (hits.length === 1) this.jumpToBody(hits[0]);
      };
    }

    $("fcReset").onclick = () => this.resetFilters();
  }

  bindDisclosures() {
    $("filterToggle").onclick = () => {
      this.filtersOpen = !this.filtersOpen;
      this.syncDisclosures();
    };
    for (const button of $("filterMenu").querySelectorAll("[data-section]")) {
      button.onclick = () => {
        const name = button.dataset.section;
        this.openSection = this.openSection === name ? null : name;
        this.syncDisclosures();
      };
    }
  }

  // The filter menu replaces the event list, and one section opens at a time, so the rail never needs to scroll.
  syncDisclosures() {
    const searching = Boolean($("bodySearch").value.trim());
    $("filterToggle").hidden = searching;
    $("filterToggle").setAttribute("aria-expanded", this.filtersOpen);
    $("filterMenu").hidden = searching || !this.filtersOpen;
    $("nextBlock").hidden = searching || this.filtersOpen;
    for (const button of $("filterMenu").querySelectorAll("[data-section]")) {
      const open = button.dataset.section === this.openSection;
      button.setAttribute("aria-expanded", open);
      $(`section-${button.dataset.section}`).hidden = !open;
    }
  }

  showChipPage(group, page) {
    const chips = this.bodyChips.filter(c => c.group === group);
    const pages = Math.max(1, Math.ceil(chips.length / CHIPS_PER_PAGE));
    const current = Math.min(Math.max(page, 0), pages - 1);
    this.chipPage[group] = current;
    chips.forEach((c, i) => (c.chip.hidden = Math.floor(i / CHIPS_PER_PAGE) !== current));
    const { pager } = this.bodyGroups.find(g => g.id === group);
    pager.hidden = pages === 1;
    const [prev, label, next] = pager.children;
    prev.disabled = current === 0;
    next.disabled = current === pages - 1;
    label.textContent = `${current + 1} / ${pages}`;
  }

  bodyGroupItems() {
    return [
      { id: "planets", label: "Planets", items: this.catalog.planets().map(p => ({ key: p.key, label: p.label ?? cap(p.key), color: `rgb(${p.col})` })) },
      { id: "comets", label: "Comets", items: this.catalog.comets().map(C => ({ key: C.key, label: C.label, color: tintRgb(C.tint, 0, 1) })) }
    ];
  }

  buildBodyBar() {
    const groups = this.bodyGroupItems();
    for (const g of groups) {
      const keys = new Set(g.items.map(i => i.key));
      const selected = this.bodies[g.id];
      for (const k of [...selected]) if (!keys.has(k)) selected.delete(k);
      for (const k of keys) if (!this.knownKeys[g.id].has(k)) selected.add(k);
      this.knownKeys[g.id] = keys;
    }

    this.bodyChips = [];
    this.bodyGroups = [];
    for (const g of groups) {
      const host = $(g.id === "planets" ? "planetBodies" : "cometBodies");
      const box = el("div", "fc-body-group");
      const head = el("div", "fc-body-head");
      head.append(
        this.buildGroupLink("All", () => this.setGroup(g.id, g.items.map(i => i.key))),
        this.buildGroupLink("None", () => this.setGroup(g.id, []))
      );
      box.appendChild(head);

      for (const item of g.items) {
        const chip = el("button", "wii-seg fc-body-chip active");
        chip.type = "button";
        const dot = el("span", "sw-dot");
        dot.style.background = item.color;
        chip.append(dot, document.createTextNode(item.label));
        chip.onclick = () => this.toggleBody(g.id, item.key);
        box.appendChild(chip);
        this.bodyChips.push({ group: g.id, key: item.key, label: item.label, color: item.color, chip });
      }
      const pager = el("div", "fc-chip-pager");
      const step = dir => () => this.showChipPage(g.id, this.chipPage[g.id] + dir);
      const count = el("span");
      pager.append(this.buildGroupLink("Previous", step(-1)), count, this.buildGroupLink("Next", step(1)));
      host.replaceChildren(box, pager);
      this.bodyGroups.push({ id: g.id, box, pager });
      this.showChipPage(g.id, this.chipPage[g.id]);
    }
    const search = $("bodySearch");
    if (search) this.renderHits(search.value);
    this.syncBodyBar();
  }

  buildGroupLink(text, onClick) {
    const b = el("button", "fc-body-link");
    b.type = "button";
    b.textContent = text;
    b.onclick = onClick;
    return b;
  }

  toggleBody(group, key) {
    this.focused = null;
    const set = this.bodies[group];
    if (set.has(key)) set.delete(key);
    else set.add(key);
    this.syncBodyBar();
    this.schedule();
  }

  setGroup(group, keys) {
    this.focused = null;
    this.bodies[group] = new Set(keys);
    this.syncBodyBar();
    this.schedule();
  }

  syncBodyBar() {
    for (const c of this.bodyChips) {
      c.chip.classList.toggle("active", this.bodies[c.group].has(c.key));
      c.chip.classList.toggle("focus", c.group === this.focused?.group && c.key === this.focused.key);
    }
    for (const g of this.bodyGroups) g.box.classList.toggle("idle", !GROUP_KINDS[g.id].some(k => this.cats.has(k)));
    const kinds = Object.keys(EVENT_KINDS);
    $("count-events").textContent = `${kinds.filter(k => this.cats.has(k)).length} of ${kinds.length}`;
    for (const { id } of this.bodyGroups) {
      const chips = this.bodyChips.filter(c => c.group === id);
      $(`count-${id}`).textContent = `${chips.filter(c => this.bodies[id].has(c.key)).length} of ${chips.length}`;
    }
  }

  resetFilters() {
    this.focused = null;
    this.cats = new Set([...Object.keys(EVENT_KINDS), "vis"]);
    this.bodies = allBodies(this.catalog);
    this.syncCatButtons();
    this.syncBodyBar();
    this.update();
  }

  syncCatButtons() {
    $("catGroup").querySelectorAll(".wii-seg").forEach(b => b.classList.toggle("active", this.cats.has(b.dataset.cat)));
  }

  searchHits(query) {
    const q = query.trim().toLowerCase();
    return q ? this.bodyChips.filter(c => c.label.toLowerCase().includes(q)) : [];
  }

  renderHits(query) {
    const hits = this.searchHits(query);
    $("bodyHits").replaceChildren(...hits.map(hit => {
      const row = el("button", "fc-hit");
      row.type = "button";
      const dot = el("span", "sw-dot");
      dot.style.background = hit.color;
      const kind = el("small");
      kind.textContent = hit.group === "planets" ? "Planet" : "Comet";
      row.append(dot, document.createTextNode(hit.label), kind);
      row.onclick = () => this.jumpToBody(hit);
      return row;
    }));
    const empty = $("bodySearchEmpty");
    empty.hidden = !query.trim() || hits.length > 0;
    this.syncDisclosures();
  }

  jumpToBody({ group, key }) {
    this.focusBody(group === "planets" ? { type: "planet", planet: key } : { type: "comet", comet: key });
    $("bodySearch").value = "";
    this.renderHits("");
    this.bodyChips.find(c => c.group === group && c.key === key)?.chip.focus();
  }

  setNextKind(kind) {
    $("nextKindGroup").querySelectorAll(".wii-seg").forEach(b => b.classList.toggle("active", b.dataset.next === kind));
    this.nextKind = kind;
    this.nextPage = 0;
  }

  focusBody(target) {
    const kinds = FOCUS_KINDS[target.type];
    if (!kinds) return;

    this.cats = new Set(this.cats.has("vis") ? [...kinds, "vis"] : kinds);
    this.bodies = allBodies(this.catalog);
    if (target.type === "planet") this.bodies.planets = new Set([target.planet]);
    if (target.type === "comet") this.bodies.comets = new Set([target.comet]);
    this.pinned = null;
    this.focused = null;
    if (target.type === "planet") this.focused = { group: "planets", key: target.planet };
    if (target.type === "comet") this.focused = { group: "comets", key: target.comet };

    this.filtersOpen = true;
    this.openSection = this.focused?.group ?? "events";
    this.syncDisclosures();
    this.syncCatButtons();
    this.syncBodyBar();
    if (this.focused) {
      const { group, key } = this.focused;
      const index = this.bodyChips.filter(c => c.group === group).findIndex(c => c.key === key);
      this.showChipPage(group, Math.floor(index / CHIPS_PER_PAGE));
    }
    this.setNextKind(kinds[0]);
    this.update();
  }

  onCatalogChange() {
    this.buildBodyBar();
    this.cache = null;
    this.nextCache = null;
    this.schedule();
  }

  markView(view) {
    $("viewGroup").querySelectorAll(".wii-seg").forEach(b => b.classList.toggle("active", b.dataset.view === view));
  }

  renderSide() {
    renderSide(this);
    renderCometDay(this);
  }

  schedule() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.update(), RESCAN_DELAY_MS);
  }

  queueMotion(kind, day) {
    this.pendingMotion = { kind, day };
  }

  shift(dir) {
    this.queueMotion(dir > 0 ? "next" : "prev");
    const a = this.anchor ?? Math.floor(this.app.state.t);
    if (this.view === "week") {
      this.anchor = a + 7 * dir;
    } else {
      const m = getMonthSpan(a);
      this.anchor = dir > 0 ? m.end : m.start - 1;
    }
    this.update();
  }

  shiftYear(dir) {
    this.queueMotion(dir > 0 ? "next" : "prev");
    const a = this.anchor ?? Math.floor(this.app.state.t);
    // Every calendar year has 365 days, so a fixed offset never drifts.
    this.anchor = a + 365 * dir;
    this.update();
  }

  goToDay(d) {
    this.queueMotion("fade");
    this.anchor = d;
    this.pinned = d;
    this.update();
  }

  showWeekOf(d) {
    this.queueMotion("morph");
    this.view = "week";
    this.anchor = d;
    this.markView("week");
    this.update();
  }

  renderRangeLabel({ a, g0, g1 }) {
    const anchorDate = getCalendarInfo(a);
    $("fcYear").textContent = `Year ${anchorDate.year}`;

    // The year control already shows the year; a week spanning two years would be ambiguous without it.
    if (this.view === "week") {
      const c0 = getCalendarInfo(g0);
      const c1 = getCalendarInfo(g1 - 1);
      const spansYears = c0.year !== c1.year;
      const label = c => `${c.monthShort} ${c.dayOrd}${spansYears ? `, Y${c.year}` : ""}`;
      $("fcRange").textContent = `${label(c0)} – ${label(c1)}`;
    } else {
      $("fcRange").textContent = anchorDate.month;
    }
  }

  update() {
    // A queued motion must not wait for a later update, so it is cleared first.
    const motion = this.pendingMotion;
    this.pendingMotion = null;
    if ($("panel-forecast").hidden) return;

    const { Z, phi, disc, md } = readObserver();
    const t = this.app.state.t;
    const range = getForecastRange(this.view, this.anchor, t);
    const { g0, g1, m0, m1 } = range;

    // Only a changed range plays a motion. A pin, a filter, or a day tick must not move the board.
    const rangeKey = `${this.view}|${g0}|${g1}`;
    const play = Boolean(motion) && this.rangeKey !== null && rangeKey !== this.rangeKey;
    this.rangeKey = rangeKey;

    const key = [g0, g1, Z, disc, md, [...this.cats].sort().join(","), bodiesKey(this.bodies, this.catalog), this.catalog.version].join("|");
    if (!this.cache || this.cache.key !== key) {
      this.cache = {
        key,
        events: findEventsInRange({ d0: g0, d1: g1, Z, disc, md, cats: this.cats, bodies: this.bodies, catalog: this.catalog }),
        spans: this.cats.has("com") ? keepComets(findCometSpans(g0, g1, Z, this.catalog), this.bodies) : []
      };
    }
    const { events, spans } = this.cache;
    this.comets = spans.map(span => readSpan(span, this.catalog)).filter(Boolean);

    this.renderRangeLabel(range);
    this.ctx = { view: this.view, g0, g1, m0, m1, byDay: groupByDay(events), Z, phi, todayDay: Math.floor(t) };

    const board = $("fcBoard");
    if (play) this.motion.before(motion.kind);
    board.innerHTML = "";
    board.className = `fc-board ${this.view}`;
    board.appendChild(buildDayOfWeekRow());
    for (let w = g0; w < g1; w += 7) board.appendChild(buildWeekBlock(this, w, this.ctx));

    paintCometMarkers(this, board);
    renderCometList(this);
    renderNextBar(this);
    this.renderSide();
    if (play) this.motion.after();
  }
}