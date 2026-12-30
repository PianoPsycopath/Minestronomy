export const PLN = {
  mercury: {
    el: [87.969, 252.25032, 77.4578, 0.20563593, 0.38709927, 7.00497902, 48.33076593],
    peak: 0.55,
    fmax: 6.4068,
    size: 3,
    col: "216,210,198",
    tint: [0.85, 0.82, 0.78],
    texture: "textures/environment/planet",
    material: "starfield:sun_moon",
    // Zoomed (spyglass) version. Mirrors base/particles/zmercury.particle.json.
    hires: {
      texture: "textures/environment/planet_mercury",
      material: "particles_alpha",
      size: 4,
      tint: [1.0, 1.0, 1.0]
    }
  },
  venus: {
    el: [224.701, 181.9791, 131.60247, 0.00677672, 0.72333566, 3.39467605, 76.67984255],
    peak: 1.0,
    fmax: 3.0007,
    size: 5,
    col: "255,247,224",
    tint: [1.0, 0.97, 0.88],
    texture: "textures/environment/planet",
    material: "starfield:sun_moon",
    // Zoomed (spyglass) version. Mirrors base/particles/zvenus.particle.json.
    hires: {
      texture: "textures/environment/planet_venus",
      material: "particles_alpha",
      size: 6,
      tint: [1.0, 1.0, 1.0]
    }
  },
  mars: {
    el: [686.98, 355.45332, 336.04084, 0.0933941, 1.52371034, 1.84969142, 49.55953891],
    peak: 0.75,
    fmax: 3.7634,
    size: 4,
    col: "255,89,51",
    tint: [1.0, 0.35, 0.2],
    texture: "textures/environment/planet",
    material: "starfield:sun_moon",
    // Zoomed (spyglass) version. Mirrors base/particles/zmars.particle.json.
    hires: {
      texture: "textures/environment/planet_mars",
      material: "particles_alpha",
      size: 5,
      tint: [1.0, 1.0, 1.0]
    }
  },
  jupiter: {
    el: [4332.59, 34.39644, 14.72848, 0.04838624, 5.202887, 1.30439695, 100.47390909],
    peak: 0.85,
    fmax: 0.0026,
    size: 4.5,
    col: "255,235,204",
    tint: [1.0, 0.92, 0.8],
    texture: "textures/environment/planet",
    material: "starfield:sun_moon",
    // Zoomed (spyglass) version. Mirrors base/particles/zjupiter.particle.json.
    hires: {
      texture: "textures/environment/planet_jupiter",
      material: "starfield:sun_moon",
      size: 7,
      tint: [1.0, 1.0, 1.0]
    }
  },
  saturn: {
    el: [10759.22, 49.95424, 92.59888, 0.05386179, 9.53667594, 2.48599187, 113.66242448],
    peak: 0.6,
    fmax: 0.0002,
    size: 4,
    col: "255,224,153",
    tint: [1.0, 0.88, 0.6],
    texture: "textures/environment/planet",
    material: "starfield:sun_moon",
    // Zoomed (spyglass) version. Mirrors base/particles/zsaturn.particle.json.
    hires: {
      texture: "textures/environment/planet_saturn",
      material: "particles_alpha",
      size: 9,
      tint: [1.0, 1.0, 1.0]
    }
  },
  uranus: {
    el: [30688.5, 313.23810451, 170.9542763, 0.04725744, 19.18916464, 0.77263783, 74.01692503],
    peak: 0.18,
    fmax: 1e-05,
    size: 2.5,
    col: "175,230,235",
    tint: [0.69, 0.9, 0.92],
    texture: "textures/environment/planet",
    material: "starfield:sun_moon",
    hires: {
      texture: "textures/environment/planet_uranus",
      material: "particles_alpha",
      size: 3.5,
      tint: [1.0, 1.0, 1.0]
    }
  },
  neptune: {
    el: [60182, 304.87997031, 44.96476227, 0.00859048, 30.06992276, 1.77004347, 131.78422574],
    peak: 0.09,
    fmax: 1.4e-06,
    size: 2,
    col: "120,160,255",
    tint: [0.47, 0.63, 1.0],
    texture: "textures/environment/planet",
    material: "starfield:sun_moon",
    hires: {
      texture: "textures/environment/planet_neptune",
      material: "particles_alpha",
      size: 3,
      tint: [1.0, 1.0, 1.0]
    }
  },
  ceres: {
    el: [1681.6, 160.1, 153.9, 0.0758, 2.7675, 10.59, 80.33],
    peak: 0.12,
    fmax: 0.063,
    size: 1.5,
    col: "180,176,168",
    tint: [0.71, 0.69, 0.66],
    texture: "textures/environment/planet",
    material: "starfield:sun_moon",
    hires: { texture: "textures/environment/planet", material: "starfield:sun_moon", size: 2.5, tint: [0.71, 0.69, 0.66] }
  },
  pluto: {
    el: [90560, 238.929, 224.069, 0.24883, 39.4821, 17.14, 110.304],
    peak: 0.05,
    fmax: 1.4e-06,
    size: 1.5,
    col: "214,190,165",
    tint: [0.84, 0.75, 0.65],
    texture: "textures/environment/planet",
    material: "starfield:sun_moon",
    hires: { texture: "textures/environment/planet", material: "starfield:sun_moon", size: 2.5, tint: [0.84, 0.75, 0.65] }
  }
};

// Sun altitude range (degrees) in which each planet fades in. First value: fully visible. Second value: fully hidden.
export const VIS = {
  mercury: [-5, -1],
  venus: [-6, 0],
  mars: [-9, -3],
  jupiter: [-8, -2],
  saturn: [-10, -4],
  uranus: [-14, -8],
  neptune: [-16, -10],
  ceres: [-14, -8],
  pluto: [-18, -12]
};