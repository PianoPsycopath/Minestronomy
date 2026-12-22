// Live editor-only values for the Molang tab. These come from the app's JS astronomy, not a Molang interpreter.
import { D, RD, sin, cos, atan2, asin, wrap } from "../core/math.js";
import { solarTerms, planetOrbit, cometElements, cometDt, solveKeplerDeg } from "../core/astronomy/index.js";

const f = (v, n = 3) => (Number.isFinite(v) ? v.toFixed(Math.abs(v) >= 1000 ? 1 : n) : "?");
const band = v => Math.min(3, Math.floor(v * 4));

// vars maps a variable name (without "astrum_" and the body key) to its value. An array gives one value
// per assignment, in order. rows are [label, text, state, linkedVar]; a change of state flashes the row.
export function liveData(entry, s, phi) {
  const { me } = solarTerms(s.t);
  const vars = { t: s.t, lm: s.lm, me, ls: s.ls, er: s.er, lmoon: s.lmoon, bmoon: s.bmoon };
  const rows = [["day", f(s.t)]];
  const spin = ra => s.tod * -360 + atan2(sin(ra - s.lm), cos(ra - s.lm));
  const position = b => rows.push(["ra", `${f(b.ra, 2)}°`], ["dec", `${f(b.dec, 2)}°`]);
  for (const name of ["sun", "moon"]) {
    Object.assign(vars, { [`${name}_ra`]: s[name].ra, [`${name}_dec`]: s[name].dec, [`${name}_z`]: spin(s[name].ra) });
  }

  if (entry.kind === "planet" && s.pl[entry.key]) {
    const b = s.pl[entry.key];
    const [P, L0, w, e, , , Om] = entry.el;
    const m = L0 - w + (s.t / P) * 360;
    const nu = m + (2 * e - e ** 3 / 4) * RD * sin(m) + 1.25 * e * e * RD * sin(2 * m) + (13 / 12) * e ** 3 * RD * sin(3 * m);
    const o = planetOrbit(entry, s.t);
    const x = o.x + s.er * cos(s.ls);
    const y = o.y + s.er * sin(s.ls);
    Object.assign(vars, {
      m, nu, r: o.r, u: nu + w - Om, x, y, z: [o.z, spin(b.ra)],
      lam: atan2(y, x), beta: atan2(o.z, Math.hypot(x, y)), ra: b.ra, dec: b.dec
    });
    position(b);
    rows.push(["dist", `${f(b.dist)} AU`], ["bright", f(b.bright), band(b.bright)]);
  } else if (entry.kind === "comet" && s.comets[entry.key]) {
    const b = s.comets[entry.key];
    const el = cometElements(entry);
    const dt = cometDt(entry, s.t);
    const m = (dt / entry.period) * 360;
    const ec = solveKeplerDeg(m, el.e);
    const al = el.a * (cos(ec) - el.e);
    const ac = el.b * sin(ec);
    const hx = al * el.Ux + ac * el.Vx;
    const hy = al * el.Uy + ac * el.Vy;
    const hz = al * el.Uz + ac * el.Vz;
    const yrot = -atan2(
      sin(s.sun.ra - b.ra) * cos(s.sun.dec),
      cos(b.dec) * sin(s.sun.dec) - sin(b.dec) * cos(s.sun.dec) * cos(s.sun.ra - b.ra)
    );
    const gx = hx + s.er * cos(s.ls);
    const gy = hy + s.er * sin(s.ls);
    const tilt = 23.5;
    Object.assign(vars, {
      dt, m, ec, al, ac, r: b.r, hx, hy, hz, gx, gy, gz: hz, d: b.dist,
      ey: gy * cos(tilt) - hz * sin(tilt), ez: gy * sin(tilt) + hz * cos(tilt),
      ra: b.ra, dec: b.dec, zrot: spin(b.ra), yrot
    });
    rows.push(
      ["window", b.on ? "active" : "dormant", b.on, "r"],
      ["gate", f(b.gate)],
      ["bright", f(b.bright), band(b.bright)],
      ["tail", f(b.tailSize), b.tailSize > 0],
      ["sun dist", `${f(b.r)} AU`]
    );
    position(b);
  } else if (entry.kind === "sun" || entry.kind === "moon") {
    position(s[entry.kind]);
    const moon = entry.kind === "moon";
    const amount = moon ? s.blood : s.eclipse;
    rows.push(["eclipse", f(amount), amount > 0, `${entry.kind}_dec`]);
    if (moon) rows.push(["phase", String(s.ph), s.ph]);
  } else {
    rows.push(["latitude", `${f(phi, 2)}°`], ["sun dist", `${f(s.er, 4)} AU`]);
  }
  return { vars, rows };
}

export const formatLive = f;