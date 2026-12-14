import { D, RD } from "../../../core/math.js";
import { COMETS } from "../../../config/index.js";
import { cometElements } from "../../../core/astronomy/index.js";
import { num } from "./format.js";

// Constant A in dt = math.mod(t + A, period) - period / 2. Keeps t + A positive so math.mod stays non-negative.
export function cometPhaseOffset(C) {
  const m = (C.period / 2 - C.perihelionDay) % C.period;
  return num((m + C.period) % C.period);
}

// "astrum:comet_particle" -> "astrum:comet_tail_particle"
export function cometTailIdentifier(C) {
  return C.identifier.replace(/_particle$/, "_tail_particle");
}

// Shared closed-ellipse Keplerian Molang statements (Mikkola cubic starter + 2 Newton steps in degrees).
// Accurate to ~1e-5 deg in 32-bit float across e = 0..0.999 with zero aphelion discontinuity.
export function buildCometKeplerStatements(C, v, tExpr) {
  const el = cometElements(C);
  const invDen = 1 / (4 * el.e + 0.5);
  const alpha = (1 - el.e) * invDen;
  const alphaLit = alpha.toFixed(8).replace(/0+$/, "").replace(/\.$/, "") || "0";
  const halfInvDenLit = (0.5 * D * invDen).toFixed(8).replace(/0+$/, "").replace(/\.$/, "");
  const corrK = num(0.078 / (1 + el.e));
  const eNum = el.e.toFixed(7).replace(/0+$/, "").replace(/\.$/, "");
  const eDeg = num(el.e * RD);
  const aNum = num(el.a);
  const bNum = num(el.b);
  const Ux = num(el.Ux);
  const Uy = num(el.Uy);
  const Uz = num(el.Uz);
  const Vx = num(el.Vx);
  const Vy = num(el.Vy);
  const Vz = num(el.Vz);

  return [
    `${v("dt")} = math.mod(${tExpr} + ${cometPhaseOffset(C)}, ${num(C.period)}) - ${num(C.period / 2)};`,
    `${v("m")} = ${v("dt")} / ${num(C.period)} * 360;`,
    `${v("b")} = math.abs(${v("m")}) * ${halfInvDenLit};`,
    `${v("z")} = math.pow(${v("b")} + math.sqrt(${alphaLit} * ${alphaLit} * ${alphaLit} + ${v("b")} * ${v("b")}), 0.33333333);`,
    `${v("s0")} = ${v("z")} - ${alphaLit} / ${v("z")};`,
    `${v("s")} = ${v("s0")} - ${corrK} * math.pow(${v("s0")}, 5);`,
    `${v("ec")} = (${v("m")} < 0 ? -1 : 1) * (math.abs(${v("m")}) + ${eDeg} * (3 * ${v("s")} - 4 * ${v("s")} * ${v("s")} * ${v("s")}));`,
    `${v("ec")} = ${v("ec")} - (${v("ec")} - ${eDeg} * math.sin(${v("ec")}) - ${v("m")}) / (1 - ${eNum} * math.cos(${v("ec")}));`,
    `${v("ec")} = ${v("ec")} - (${v("ec")} - ${eDeg} * math.sin(${v("ec")}) - ${v("m")}) / (1 - ${eNum} * math.cos(${v("ec")}));`,
    `${v("al")} = ${aNum} * (math.cos(${v("ec")}) - ${eNum});`,
    `${v("ac")} = ${bNum} * math.sin(${v("ec")});`,
    `${v("r")} = math.max(${aNum} * (1 - ${eNum} * math.cos(${v("ec")})), 0.001);`,
    `${v("hx")} = ${v("al")} * ${Ux} + ${v("ac")} * ${Vx};`,
    `${v("hy")} = ${v("al")} * ${Uy} + ${v("ac")} * ${Vy};`,
    `${v("hz")} = ${v("al")} * ${Uz} + ${v("ac")} * ${Vz};`
  ];
}

// Player entity Molang. Drives bone_<key>_pivot and bone_<key>_declination.
export function buildCometMolangLines(ref) {
  const C = typeof ref === "string" ? COMETS[ref] : ref;
  const key = typeof ref === "string" ? ref : C.key;
  const v = n => `variable.astrum_${key}_${n}`;

  return [
    ...buildCometKeplerStatements(C, v, "variable.astrum_t"),
    `${v("gx")} = ${v("hx")} + variable.astrum_er * math.cos(variable.astrum_ls);`,
    `${v("gy")} = ${v("hy")} + variable.astrum_er * math.sin(variable.astrum_ls);`,
    `${v("gz")} = ${v("hz")};`,
    `${v("d")} = math.max(math.sqrt(${v("gx")} * ${v("gx")} + ${v("gy")} * ${v("gy")} + ${v("gz")} * ${v("gz")}), 0.001);`,
    `${v("ey")} = ${v("gy")} * math.cos(23.5) - ${v("gz")} * math.sin(23.5);`,
    `${v("ez")} = ${v("gy")} * math.sin(23.5) + ${v("gz")} * math.cos(23.5);`,
    `${v("ra")} = math.atan2(${v("ey")}, ${v("gx")});`,
    `${v("dec")} = math.asin(${v("ez")} / ${v("d")});`,
    `${v("zrot")} = query.time_of_day * -360 + math.atan2(math.sin(${v("ra")} - variable.astrum_lm), math.cos(${v("ra")} - variable.astrum_lm));`,
    `${v("yrot")} = -math.atan2(math.sin(variable.astrum_sun_ra - ${v("ra")}) * math.cos(variable.astrum_sun_dec), math.cos(${v("dec")}) * math.sin(variable.astrum_sun_dec) - math.sin(${v("dec")}) * math.cos(variable.astrum_sun_dec) * math.cos(variable.astrum_sun_ra - ${v("ra")}));`
  ];
}
