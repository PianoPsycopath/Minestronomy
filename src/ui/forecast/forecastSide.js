import { el } from "../dom.js";
import { PH } from "../../config/index.js";
import { calc } from "../../core/astronomy/index.js";
import { getCalendarInfo } from "../../core/calendar.js";
import { buildEventDetail } from "./forecastEventViews.js";
import { popIn } from "./forecastMotion.js";

// The day shown in the side panel: the hovered day, else the pinned day, else today.
function dayToShow(panel, c) {
  if (panel.hover !== null) return panel.hover;
  if (panel.pinned !== null && panel.pinned >= c.g0 && panel.pinned < c.g1) return panel.pinned;
  if (c.todayDay >= c.g0 && c.todayDay < c.g1) return c.todayDay;
  return c.m0;
}

export function renderSide(panel) {
  const side = document.getElementById("fcSide");
  const c = panel.ctx;
  if (!side || !c) return;

  const day = dayToShow(panel, c);
  const cal = getCalendarInfo(day);
  const evs = c.byDay.get(day) || [];
  const moonPhase = PH[calc(day + 0.9, c.Z, panel.catalog).ph];

  side.innerHTML = "";
  side.appendChild(
    el(
      "div",
      "side-head",
      `<div class="side-dow">${cal.dowShort} • YEAR ${cal.year}${day === c.todayDay ? " • SKY DATE" : ""}</div>
       <div class="side-date">${cal.month} ${cal.dayOrd}</div>
       <div class="side-sub">Day ${day} • Moon: ${moonPhase}</div>`
    )
  );

  const list = el("div", "side-events");
  if (!evs.length) list.appendChild(el("div", "side-empty", "No events this day."));
  for (const ev of evs) list.appendChild(buildEventDetail(panel, ev));
  side.appendChild(list);

  if (panel.sideDay !== day) {
    panel.sideDay = day;
    popIn(side.querySelectorAll(".side-head, .side-ev"));
  }
}
