import { COMETS, COMET_BASE, EARTH_RADIUS_BLOCKS } from "../../../config/index.js";
import { buildCometKeplerStatements, cometTailIdentifier } from "../molang/comet.js";
import { num } from "../molang/format.js";

const DEFERRED_ALPHA = "query.graphics_mode_is_any('deferred') ? variable.vis * variable.bright";
const v = n => `variable.${n}`;

function cometOf(ref) {
  if (typeof ref !== "string") return ref;
  const C = COMETS[ref];
  if (!C) throw new Error(`Unknown comet "${ref}"`);
  return C;
}

// Shared orbit, Earth-distance brightness, and sky-visibility Molang statements for both coma and tail particles.
function commonStatements(C) {
  const activeRadius = C.activeRadius ?? COMET_BASE.activeRadius;
  const fadeSpan = C.fadeSpan ?? COMET_BASE.fadeSpan;
  const earthPower = C.earthPower ?? COMET_BASE.earthPower;
  const earthGain = (C.earthRef ?? COMET_BASE.earthRef) * (C.brightScale ?? 1);
  const visBase = C.visBase ?? COMET_BASE.visBase;
  const visGain = C.visGain ?? COMET_BASE.visGain;
  const visSpan = C.visSpan ?? COMET_BASE.visSpan;

  return [
    `${v("t")} = query.day + query.time_of_day - (query.time_of_day < 0.25 ? 0 : 1);`,
    ...buildCometKeplerStatements(C, v, v("t")),
    `${v("me")} = (${v("t")} - 3) / 365.25 * 360;`,
    `${v("ls")} = (${v("t")} - 80) / 365.25 * 360 + 1.915 * math.sin(${v("me")}) + 0.02 * math.sin(2 * ${v("me")});`,
    `${v("er")} = 1 - 0.0167 * math.cos(${v("me")});`,
    `${v("gx")} = ${v("hx")} + ${v("er")} * math.cos(${v("ls")});`,
    `${v("gy")} = ${v("hy")} + ${v("er")} * math.sin(${v("ls")});`,
    `${v("gz")} = ${v("hz")};`,
    `${v("dist")} = math.max(math.sqrt(${v("gx")} * ${v("gx")} + ${v("gy")} * ${v("gy")} + ${v("gz")} * ${v("gz")}), 0.001);`,
    `${v("ey")} = ${v("gy")} * math.cos(23.5) - ${v("gz")} * math.sin(23.5);`,
    `${v("ez")} = ${v("gy")} * math.sin(23.5) + ${v("gz")} * math.cos(23.5);`,
    `${v("ra")} = math.atan2(${v("ey")}, ${v("gx")});`,
    `${v("dec")} = math.asin(${v("ez")} / ${v("dist")});`,
    `${v("gate")} = math.clamp((${num(activeRadius)} - ${v("r")}) / ${num(fadeSpan)}, 0, 1);`,
    `${v("bright")} = ${v("gate")} > 0 ? math.clamp(math.pow(1 / ${v("dist")}, ${num(earthPower)}) * ${num(earthGain)}, 0, 1) * ${v("gate")} * ${v("gate")} : 0;`,
    `${v("lm")} = (${v("t")} - 80) / 365.25 * 360;`,
    `${v("phi")} = math.clamp(-query.position(2) / ${EARTH_RADIUS_BLOCKS}, -1, 1) * 90;`,
    `${v("rs")} = math.atan2(math.cos(23.5) * math.sin(${v("ls")}), math.cos(${v("ls")}));`,
    `${v("ds")} = math.asin(math.sin(23.5) * math.sin(${v("ls")}));`,
    `${v("hs")} = query.time_of_day * 360 + 180 + ${v("lm")} - ${v("rs")};`,
    `${v("salt")} = math.asin(math.sin(${v("phi")}) * math.sin(${v("ds")}) + math.cos(${v("phi")}) * math.cos(${v("ds")}) * math.cos(${v("hs")}));`,
    `${v("vis")} = math.clamp((${num(visBase)} + ${num(visGain)} * math.pow(${v("bright")}, 3) - ${v("salt")}) / ${num(visSpan)}, 0, 1);`
  ];
}

function headStatements(C) {
  const comaBase = C.comaBase ?? COMET_BASE.comaBase;
  const comaGain = C.comaGain ?? COMET_BASE.comaGain;
  const comaScale = Math.sqrt(C.tailScale ?? 1);

  return [
    ...commonStatements(C),
    `${v("size")} = (${num(comaBase)} + ${num(comaGain)} * ${v("gate")} / math.clamp(${v("dist")}, 0.45, 3)) * ${num(comaScale)};`
  ];
}

function tailStatements(C) {
  const tailSunRef = C.tailSunRef ?? COMET_BASE.tailSunRef;
  const tailBase = C.tailBase ?? COMET_BASE.tailBase;
  const tailGain = C.tailGain ?? COMET_BASE.tailGain;
  const tailScale = C.tailScale ?? 1;

  return [
    ...commonStatements(C),
    // Tail size depends on distance from the Sun r, projected onto the sky with foreshortening fl.
    // Tail orientation is driven by bone_<comet>'s radial Y rotation in star.animation.json, because Bedrock's emitter_transform_xz ignores 2D particle roll.
    `${v("tf")} = ${v("gate")} > 0 ? math.clamp(${num(tailSunRef)} / ${v("r")}, 0, 1) : 0;`,
    `${v("size")} = (${num(tailBase)} + ${num(tailGain)} * math.pow(${v("tf")}, 1.35)) * ${v("gate")} * ${num(tailScale)};`,
    `${v("ty")} = ${v("hy")} * math.cos(23.5) - ${v("hz")} * math.sin(23.5);`,
    `${v("tz")} = ${v("hy")} * math.sin(23.5) + ${v("hz")} * math.cos(23.5);`,
    `${v("te")} = -math.sin(${v("ra")}) * ${v("hx")} + math.cos(${v("ra")}) * ${v("ty")};`,
    `${v("tn")} = -math.sin(${v("dec")}) * (math.cos(${v("ra")}) * ${v("hx")} + math.sin(${v("ra")}) * ${v("ty")}) + math.cos(${v("dec")}) * ${v("tz")};`,
    `${v("fl")} = math.clamp(math.sqrt(${v("te")} * ${v("te")} + ${v("tn")} * ${v("tn")}) / ${v("r")}, 0, 1);`,
    `${v("tv")} = math.clamp((${v("fl")} - 0.05) / 0.25, 0, 1);`
  ];
}

function particleJson({ identifier, material, texture, offsetY, expr, size, alpha, tint }) {
  const components = {
    "minecraft:emitter_local_space": { position: true, rotation: true },
    "minecraft:emitter_rate_instant": { num_particles: 1 },
    "minecraft:emitter_lifetime_looping": { active_time: 1 },
    "minecraft:emitter_shape_point": { offset: [0, offsetY, 0] },
    "minecraft:particle_lifetime_expression": { max_lifetime: 1 },
    "minecraft:particle_initialization": { per_update_expression: expr },
    "minecraft:particle_initial_speed": 0,
    "minecraft:particle_appearance_billboard": { size, facing_camera_mode: "emitter_transform_xz" },
    "minecraft:particle_appearance_tinting": { color: [tint[0], tint[1], tint[2], alpha] }
  };

  return {
    format_version: "1.10.0",
    particle_effect: {
      description: { identifier, basic_render_parameters: { material, texture } },
      components
    }
  };
}

// The bright round head of the comet: base/particles/<key>_particle.json
export function buildCometParticleJson(ref = "comet") {
  const C = cometOf(ref);
  return particleJson({
    identifier: C.identifier,
    material: C.material,
    texture: C.texture,
    offsetY: C.emitterDistance,
    expr: headStatements(C).join(" "),
    size: ["variable.size", "variable.size"],
    alpha: `${DEFERRED_ALPHA} : 0.0`,
    tint: C.tint
  });
}

// The tail of the comet: base/particles/<key>_tail_particle.json
export function buildCometTailParticleJson(ref = "comet") {
  const C = cometOf(ref);
  const widthRatio = num(C.tailWidthRatio ?? COMET_BASE.tailWidthRatio);
  return particleJson({
    identifier: cometTailIdentifier(C),
    material: C.material,
    texture: C.tailTexture,
    offsetY: C.emitterDistance,
    expr: tailStatements(C).join(" "),
    size: [`variable.size * ${widthRatio}`, "variable.size * math.max(variable.fl, 0.25)"],
    alpha: `${DEFERRED_ALPHA} * variable.tv : 0.0`,
    tint: C.tint
  });
}
