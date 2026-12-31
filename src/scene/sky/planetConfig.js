const SHARED_PLANET_TEXTURE = "textures/environment/planet";

// A particle texture is a star shape that takes the planet color.
// A swap changes the shape only. The material and the glow stay the same.
export function withOwnTexture(loader, body, cfg) {
  const image = loader?.textures?.[body.texture];
  if (!cfg || !image || body.texture === SHARED_PLANET_TEXTURE) return cfg;
  // A new shape without its own MER map uses the shared one.
  const merImage = loader.textures[`${body.texture}_mer`] ?? cfg.merImage;
  return { ...cfg, image, merImage, texturePath: body.texture };
}