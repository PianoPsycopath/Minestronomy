const between = (min, max, digits = 3) => +(min + Math.random() * (max - min)).toFixed(digits);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const periodDays = (a) => +(365.25 * a ** 1.5).toFixed(2);

// Estimates the brightest 1 / (r^2 d^2) reached, as seen from 1 AU.
export function fmaxFor(a, e) {
  const r = a * (1 - e);
  const d = Math.max(Math.abs(r - 1), 0.05);
  return +((r < 1 ? 0.35 : 1) / (r * r * d * d)).toPrecision(3);
}

export function planetFields() {
  const a = between(...pick([[1.9, 4.2], [6.5, 8.5], [12, 17], [22, 27], [34, 45]]));
  const e = between(0, 0.15);
  const rgb = [0, 1, 2].map(() => between(120, 255, 0));
  return {
    el: [periodDays(a), between(0, 360), between(0, 360), e, a, between(0, 8), between(0, 360)],
    peak: a > 12 ? 0.2 : 0.7,
    fmax: fmaxFor(a, e),
    size: between(2, 5, 1),
    col: rgb.join(","),
    tint: rgb.map((v) => +(v / 255).toFixed(2))
  };
}

export function cometFields() {
  const period = periodDays(between(...pick([[2.2, 4.5], [15, 45]])));
  return {
    perihelionDay: between(0, Math.min(period, 1500), 0),
    period,
    q: between(0.35, 1.2),
    inc: between(3, 150, 1),
    Om: between(0, 360, 1),
    w: between(0, 360, 1),
    brightScale: between(0.8, 1.4, 2),
    tailScale: between(0.8, 1.6, 2),
    tint: [0, 1, 2].map(() => between(0.45, 1, 2))
  };
}