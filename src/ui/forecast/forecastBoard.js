import { el } from "../dom.js";
import { getCalendarInfo } from "../../core/calendar.js";
import { buildEventChip, buildEventCard } from "./forecastEventViews.js";

const MAX_CHIPS = 3;

function buildDayCell(panel, d, ctx) {
  const { view, m0, m1, byDay, todayDay } = ctx;
  const cal = getCalendarInfo(d);
  const evs = byDay.get(d) || [];
  const cell = el(
    "div",
    `fc-day${d === todayDay ? " today" : ""}${d < m0 || d >= m1 ? " outside" : ""}${d === panel.pinned ? " pinned" : ""}`
  );

  cell.dataset.day = d;

  cell.appendChild(
    el(
      "div",
      "fc-day-head",
      view === "week"
        ? `<span class="fc-day-dow">${cal.dowShort}</span><span class="fc-day-num">${cal.monthShort} ${cal.dayOrd}</span>`
        : `<span class="fc-day-num">${cal.dayOfMonth}</span>${cal.dayOfMonth === 1 ? `<span class="fc-day-mon">${cal.monthShort}</span>` : ""}`
    )
  );

  const list = el("div", "fc-day-events");
  const shown = view === "month" ? evs.slice(0, MAX_CHIPS) : evs;
  for (const ev of shown) list.appendChild(view === "week" ? buildEventCard(panel, ev) : buildEventChip(panel, ev));
  if (view === "month" && evs.length > MAX_CHIPS) {
    const more = el("button", "fc-more", `+${evs.length - MAX_CHIPS} more`);
    more.type = "button";
    more.onclick = e => {
      e.stopPropagation();
      panel.showWeekOf(d);
    };
    list.appendChild(more);
  }
  cell.appendChild(list);

  cell.onmouseenter = () => {
    panel.hover = d;
    panel.renderSide();
  };
  cell.onclick = () => {
    const { state, time } = panel.app;
    panel.pinned = d;
    time.setT(d + (state.t - Math.floor(state.t)));
    panel.update();
  };
  return cell;
}

export function buildWeekBlock(panel, w, ctx) {
  const week = el("div", "fc-week");
  const days = el("div", "fc-days");
  for (let i = 0; i < 7; i++) days.appendChild(buildDayCell(panel, w + i, ctx));
  week.appendChild(days);
  return week;
}

export function buildDayOfWeekRow() {
  const dow = el("div", "fc-dow-row");
  ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].forEach(n => dow.appendChild(el("span", "", n)));
  return dow;
}
