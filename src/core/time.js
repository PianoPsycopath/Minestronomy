// The day number of the web page (0-indexed) changes at midnight.
// Minecraft's query.day is 1-indexed (1 on the first day) and increments at sunrise (tick 0, query.time_of_day = 0.25).
// Ticks 18000 to 23999 (midnight to sunrise, query.time_of_day < 0.25) belong to the next calendar day, so worldDay = query.day there and query.day - 1 otherwise.
// The resource pack applies that exact conversion in Molang.
export function getTickInfo(tVal) {
  const day = Math.floor(tVal);
  const tod = tVal - day;
  const sh = tod >= 0.25 ? tod - 0.25 : tod + 0.75;
  const mcDay = tod < 0.25 ? day - 1 : day;
  const totalTicks = Math.round(mcDay * 24000 + sh * 24000);
  const todTicks = ((totalTicks % 24000) + 24000) % 24000;
  return { day, todTicks, totalTicks };
}

export function totalTicksToTime(totalTicks) {
  const day = Math.floor(totalTicks / 24000);
  const todTicks = ((totalTicks % 24000) + 24000) % 24000;
  const sh = todTicks / 24000;
  const tod = (sh + 0.25) % 1;
  return day + tod + (tod < 0.25 ? 1 : 0);
}

export function hhmm24(td) {
  const m = Math.round(td * 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
}

export function hhmm12(td) {
  const m = Math.round(td * 1440) % 1440;
  const h24 = Math.floor(m / 60);
  const min = String(m % 60).padStart(2, "0");
  const ampm = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 || 12;
  return `${h12}:${min} ${ampm}`;
}

// The app starts on the first day at tick 13000 (about 7 PM).
export const DEFAULT_TOTAL_TICKS = 13000;
export const DEFAULT_T = totalTicksToTime(DEFAULT_TOTAL_TICKS);

// Bedrock speed: one day takes 20 real minutes. The unit is days per second.
export const DEFAULT_WARP_D_PER_S = 1 / 1200;