// Ranges are [min, max]. a is in AU, inc in degrees.
export const PLANET_TEMPLATES = Object.freeze({
  hot_jupiter: { label: "Hot Jupiter", a: [[0.04, 0.1]], e: [0, 0.03], inc: [0, 5], size: [5, 7], rgb: [255, 170, 110] },
  mercury_like: { label: "Mercury-like", a: [[0.3, 0.55]], e: [0.1, 0.25], inc: [3, 9], size: [2, 3], rgb: [200, 190, 180] },
  asteroid: { label: "Asteroid belt", a: [[2.1, 3.3]], e: [0.05, 0.25], inc: [1, 15], size: [1.5, 2], rgb: [170, 160, 145] },
  ice_giant: { label: "Ice giant", a: [[12, 17], [22, 27], [34, 45]], e: [0, 0.08], inc: [0, 3], size: [2, 3], rgb: [150, 210, 240] }
});

export const COMET_TEMPLATES = Object.freeze({
  short: { label: "Short-period", a: [2.2, 4.5], q: [0.35, 1.2], inc: [3, 30], tail: [0.8, 1.1] },
  long: { label: "Long-period", a: [15, 45], q: [0.5, 1.5], inc: [10, 160], tail: [1.1, 1.8] },
  sungrazer: { label: "Sungrazer", a: [10, 30], q: [0.08, 0.2], inc: [30, 150], tail: [0.5, 0.8] }
});

// Random planets use the gaps between stock orbits, from the asteroid belt outward.
const RANDOM_PLANET = { a: [[1.9, 4.2], [6.5, 8.5], [12, 17], [22, 27], [34, 45]], e: [0, 0.15], inc: [0, 8], size: [2, 5] };

const between = ([min, max], digits = 3) => +(min + Math.random() * (max - min)).toFixed(digits);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const periodDays = (a) => +(365.25 * a ** 1.5).toFixed(2);

export function planetFields(id) {
  const t = PLANET_TEMPLATES[id] ?? RANDOM_PLANET;
  const a = between(pick(t.a));
  const e = between(t.e);
  const rgb = t.rgb ?? [between([120, 255], 0), between([120, 255], 0), between([120, 255], 0)];
  // fmax estimates the brightest 1 / (r^2 d^2) reached, as seen from 1 AU.
  const r = a * (1 - e);
  const d = Math.max(Math.abs(r - 1), 0.3);
  return {
    el: [periodDays(a), between([0, 360]), between([0, 360]), e, a, between(t.inc), between([0, 360])],
    peak: a > 12 ? 0.2 : 0.7,
    fmax: +((r < 1 ? 0.35 : 1) / (r * r * d * d)).toPrecision(3),
    size: between(t.size, 1),
    col: rgb.join(","),
    tint: rgb.map((v) => +(v / 255).toFixed(2))
  };
}

export function cometFields(id) {
  const t = COMET_TEMPLATES[id] ?? COMET_TEMPLATES[pick(["short", "long"])];
  const period = periodDays(between(t.a));
  return {
    perihelionDay: between([0, Math.min(period, 1500)], 0),
    period,
    q: between(t.q),
    inc: between(t.inc, 1),
    Om: between([0, 360], 1),
    w: between([0, 360], 1),
    brightScale: between([0.8, 1.4], 2),
    tailScale: between(t.tail, 2),
    tint: [between([0.45, 1], 2), between([0.45, 1], 2), between([0.45, 1], 2)]
  };
}