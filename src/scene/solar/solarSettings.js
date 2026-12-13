export const FOV = 45;
// Converts a fraction of viewport height into Three.js screen-space sprite scale (sizeAttenuation: false).
export const NDC_PER_VH = 2 * Math.tan((FOV * Math.PI) / 360);

export const ORBIT_SAMPLES = 192;
export const COMET_SAMPLES = 240;
export const RING_SAMPLES = 128;
export const RING_AU = [1, 2, 5, 10];
export const STAR_COUNT = 900;
export const STAR_RADIUS = 3000;

// Square-root spacing keeps Mercury and Saturn on one screen.
export const COMPRESSION_UNIT = 3;

export const MOON_AU = 0.00257;
// The real Moon orbit is too small to show apart from the Earth. The view uses a larger radius.
export const MOON_DISPLAY_RADIUS = 0.35;
export const MOON_LABEL_MAX_DISTANCE = 10;

// Sprite heights as a fraction of viewport height.
export const BODY_SCREEN_SIZE = 0.032;
export const SUN_SCREEN_SIZE = 0.042;
export const EARTH_CUBE_SCREEN_SIZE = 0.017;
export const COMET_COMA_SCREEN_SIZE = 0.048;
export const SELECTED_SCALE = 1.2;
export const SUN_GLOW_RATIO = 4.2;
export const LABEL_HEIGHT = 0.04;

// Planet spyglass view activates when selected, focused, and zoomed inside SPYGLASS_START_DISTANCE.
export const SPYGLASS_START_DISTANCE = 4.5;
export const SPYGLASS_FULL_DISTANCE = 1.4;
export const SPYGLASS_SCREEN_SIZE = 0.22;
export const SPYGLASS_MAX_ZOOM_BOOST = 0.5;
export const SPYGLASS_FALLBACK_GROWTH = 1.4;

// Moon phase zoom activates closer than FOCUS_DISTANCE.moon (2.2) so clicking Moon shows its orbit first.
export const MOON_SPYGLASS_START_DISTANCE = 1.65;
export const MOON_SPYGLASS_FULL_DISTANCE = 0.65;
export const MOON_SPYGLASS_SCREEN_SIZE = 0.2;

export const PLANET_ORBIT_WIDTH_PX = 2.0;
export const PLANET_ORBIT_SELECTED_WIDTH_PX = 2.7;
export const ORBIT_OPACITY = 0.46;
export const ORBIT_SELECTED_OPACITY = 0.86;
export const COMET_ORBIT_DORMANT_OPACITY = 0.18;
export const COMET_ORBIT_ACTIVE_OPACITY = 0.34;
export const COMET_ORBIT_SELECTED_OPACITY = 0.78;

export const TAIL_LENGTH = 1.7;
export const TAIL_WIDTH_RATIO = 0.28;

export const MIN_DISTANCE = 0.35;
export const MAX_DISTANCE = 600;
export const FOCUS_DISTANCE = { sun: 24, planet: 7, moon: 2.2, comet: 5 };
export const FOCUS_RATE = 8;
export const DRAG_DEGREES_PER_PX = 0.3;
export const ZOOM_STEP = 0.1;
export const PICK_RADIUS_PX = 20;
