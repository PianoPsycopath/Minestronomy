import { $, el, esc } from "../dom.js";
import { EVENT_KINDS, bodiesKey, findEventsInRange, findNextEvents } from "../../forecast/index.js";
import { getCalendarInfo } from "../../core/calendar.js";
import { cometKeyOf, cometKeys } from "../../forecast/bodyFilter.js";
import { readObserver } from "../observer.js";

const PAGE_SIZE = 5;
const WINDOW_DAYS = 90;
const HORIZON_DAYS = 365 * 20;
const COMET_POOL = 200;

// Yielding after a frame lets the loading fill paint between synchronous scans.
const nextFrame = () => new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve)));

// Range scans do not return comet events, so comets use the dedicated finder.
function findComets(panel, from, count, { Z, disc, md }) {
  const { bodies, catalog } = panel;
  const known = cometKeys(catalog);
  const events = findNextEvents({ kind: "com", from, count: known.every(k => bodies.comets.has(k)) ? count : COMET_POOL, Z, disc, md, visibleOnly: panel.cats.has("vis"), catalog });
  return events.filter(ev => !known.includes(cometKeyOf(ev)) || bodies.comets.has(cometKeyOf(ev))).slice(0, count);
}

async function scanAhead(panel, from, count, { Z, disc, md }, onProgress) {
  const { nextKind, bodies, catalog } = panel;
  const cats = new Set(panel.cats.has("vis") ? [nextKind, "vis"] : [nextKind]);
  const found = [];
  for (let d0 = from; d0 < from + HORIZON_DAYS && found.length < count; d0 += WINDOW_DAYS) {
    const events = findEventsInRange({ d0, d1: d0 + WINDOW_DAYS, Z, disc, md, cats, bodies, catalog });
    found.push(...events.filter(ev => ev.kind === nextKind).sort((a, b) => a.t - b.t));
    onProgress(Math.max(found.length / count, (d0 + WINDOW_DAYS - from) / HORIZON_DAYS));
    await nextFrame();
  }
  return found.slice(0, count);
}

function setProgress(value) {
  for (const button of $("nextKindGroup").querySelectorAll(".wii-seg")) {
    const loading = value !== null && button.classList.contains("active");
    button.classList.toggle("loading", loading);
    button.style.setProperty("--p", loading ? `${Math.min(100, Math.round(value * 100))}%` : "0%");
  }
}

async function load(panel, key, from, count, observer, quiet) {
  const scan = { key };
  const report = value => panel.scan === scan && !quiet && setProgress(value);
  panel.scan = scan;
  report(0.1);
  await nextFrame();
  if (panel.scan !== scan) return;
  const list = panel.nextKind === "com"
    ? findComets(panel, from, count, observer)
    : await scanAhead(panel, from, count, observer, report);
  if (panel.scan !== scan) return;
  report(1);
  await nextFrame();
  if (panel.scan !== scan) return;
  panel.scan = null;
  panel.nextCache = { key, from, list };
  renderNextBar(panel);
}

function pageButton(panel, text, step, disabled) {
  const button = el("button", "fc-next-more", text);
  button.type = "button";
  button.disabled = disabled;
  button.onclick = () => {
    panel.nextPage += step;
    renderNextBar(panel);
  };
  return button;
}

export function renderNextBar(panel) {
  const list = $("nextList");
  if (!list) return;
  if (!panel.cats.has(panel.nextKind)) {
    panel.scan = null;
    setProgress(null);
    list.innerHTML = "";
    list.appendChild(el("span", "side-empty", "This event type is off in Filters."));
    return;
  }

  const observer = readObserver();
  const { Z, disc, md } = observer;
  const from = Math.floor(panel.app.state.t);
  const { catalog, nextKind, nextPage } = panel;
  const key = [nextKind, nextPage, Z, disc, md, panel.cats.has("vis"), bodiesKey(panel.bodies, catalog), catalog.version].join("|");

  const c = panel.nextCache;
  const sameSearch = c?.key === key;
  // An active comet can start before today, so a result from today must count as fresh or it searches forever.
  const fresh = sameSearch && (from === c.from || (from > c.from && (!c.list.length || c.list[0].t >= from)));
  if (!fresh && panel.scan?.key !== key) {
    // One extra result shows whether a later page exists. A day change refreshes without the loading state.
    load(panel, key, from, (nextPage + 1) * PAGE_SIZE + 1, observer, sameSearch);
  }
  list.innerHTML = "";
  if (!sameSearch) {
    list.appendChild(el("span", "side-empty", "Searching…"));
    return;
  }
  if (fresh) {
    panel.scan = null;
    setProgress(null);
  }

  const start = nextPage * PAGE_SIZE;
  const page = c.list.slice(start, start + PAGE_SIZE);
  if (!page.length) list.appendChild(el("span", "side-empty", "Nothing matches your filters in the next 20 years."));
  for (const ev of page) {
    const d = Math.floor(ev.t);
    const cal = getCalendarInfo(d);
    const chip = el(
      "button",
      `fc-next-chip${d === panel.pinned ? " active" : ""}`,
      `<span class="fc-next-top"><b>${cal.monthShort} ${cal.dayOrd}, Y${cal.year}</b><em>${d - from <= 0 ? "today" : `in ${d - from}d`}</em></span><span>${esc(ev.title)}</span>`
    );
    chip.type = "button";
    chip.style.setProperty("--k", EVENT_KINDS[ev.kind].color);
    chip.title = `${ev.title}\n${ev.sub}`;
    chip.onclick = () => panel.goToDay(d);
    list.appendChild(chip);
  }

  const pager = el("div", "fc-pager");
  pager.append(
    pageButton(panel, "Earlier", -1, nextPage === 0),
    pageButton(panel, "Later", 1, c.list.length <= start + PAGE_SIZE)
  );
  list.appendChild(pager);
}