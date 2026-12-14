// Shared physical constants for all comets. Every comet uses the same Keplerian orbit and brightness/tail model.
// - Orbit: closed Keplerian ellipse from (perihelionDay, period, q, inc, Om, w) with semi-major axis a = (period / 365.25)^(2/3).
// - Solar sublimation gate: gate = clamp((activeRadius - r) / fadeSpan, 0, 1) as heliocentric distance r drops inside activeRadius.
// - Brightness: driven by distance from Earth (1 / dist^earthPower), gated smoothly by solar sublimation (gate^2).
// - Tail size: driven by distance from the Sun (tailSunRef / r)^1.35 * gate * tailScale.
export const COMET_BASE = {
  material: "starfield:sun_moon",
  texture: "textures/environment/comet_coma",
  tailTexture: "textures/environment/comet_tail",
  activeRadius: 2.6,
  fadeSpan: 1.1,
  earthPower: 1.35,
  earthRef: 0.65,
  tailSunRef: 0.45,
  comaBase: 10,
  comaGain: 18,
  tailBase: 24,
  tailGain: 150,
  tailWidthRatio: 0.65,
  visBase: -4,
  visGain: 24,
  visSpan: 6,
  emitterDistance: 250
};

export const COMETS = {
  // Encke-class inner short-period comet (~3.4 years, aphelion 4.1 AU).
  comet: {
    key: "comet",
    label: "Iron",
    short: "COM",
    identifier: "astrum:comet_particle",
    ...COMET_BASE,
    perihelionDay: 75,
    period: 1240,
    q: 0.38,
    inc: 13,
    Om: 48,
    w: 115,
    brightScale: 1.0,
    tailScale: 0.9,
    tint: [1.0, 1.0, 1.0]
  },
  // Jupiter-family short-period green comet (~4.7 years, aphelion 5.0 AU).
  comet_annual: {
    key: "comet_annual",
    label: "Emerald",
    short: "ANN",
    identifier: "astrum:comet_annual_particle",
    ...COMET_BASE,
    perihelionDay: 245,
    period: 1720,
    q: 0.58,
    inc: 19,
    Om: 210,
    w: 65,
    brightScale: 0.95,
    tailScale: 0.85,
    tint: [0.55, 1, 0.7]
  },
  // Saturn-family medium-period blue comet (~8.7 years, aphelion 7.7 AU).
  comet_medium: {
    key: "comet_medium",
    label: "Lapis",
    short: "MED",
    identifier: "astrum:comet_medium_particle",
    ...COMET_BASE,
    perihelionDay: 1180,
    period: 3180,
    q: 0.72,
    inc: 31,
    Om: 125,
    w: 25,
    brightScale: 1.15,
    tailScale: 1.0,
    tint: [0.65, 0.8, 1]
  },
  // Halley-type inclined green great comet (~20.4 years, aphelion 14.5 AU).
  comet_great_green: {
    key: "comet_great_green",
    label: "Jade",
    short: "GGR",
    identifier: "astrum:comet_great_green_particle",
    ...COMET_BASE,
    perihelionDay: 2800,
    period: 7450,
    q: 0.42,
    inc: 48,
    Om: 295,
    w: 155,
    brightScale: 1.45,
    tailScale: 1.25,
    tint: [0.45, 1, 0.6]
  },
  // High-inclination retrograde crimson great comet (~28.2 years, aphelion 18.2 AU).
  comet_great_red: {
    key: "comet_great_red",
    label: "Ruby",
    short: "GRD",
    identifier: "astrum:comet_great_red_particle",
    ...COMET_BASE,
    perihelionDay: 4200,
    period: 10300,
    q: 0.32,
    inc: 122,
    Om: 72,
    w: 35,
    brightScale: 1.6,
    tailScale: 1.35,
    tint: [1, 0.45, 0.35]
  },
  // Deep-space steeply inclined sapphire great comet (~50.4 years, aphelion 27.0 AU).
  comet_great_blue: {
    key: "comet_great_blue",
    label: "Sapphire",
    short: "GBL",
    identifier: "astrum:comet_great_blue_particle",
    ...COMET_BASE,
    perihelionDay: 11000,
    period: 18400,
    q: 0.24,
    inc: 64,
    Om: 330,
    w: 205,
    brightScale: 1.85,
    tailScale: 1.5,
    tint: [0.5, 0.7, 1]
  },
  // Century Great Comet (~100 years, aphelion 41.8 AU), passing behind Earth near opposition so it peaks at midnight in Year 0.
  comet_super: {
    key: "comet_super",
    label: "Super",
    short: "SUP",
    identifier: "astrum:comet_super_particle",
    ...COMET_BASE,
    perihelionDay: 20,
    period: 36525,
    q: 1.3,
    inc: 32,
    Om: 137,
    w: 343,
    brightScale: 0.44,
    tailScale: 2.7,
    tint: [1, 0.93, 0.75]
  }
};
