import { ParticleLoader } from "./particles/ParticleLoader.js";
import { SkyScene } from "./scene/sky/SkyScene.js";
import { SolarSystemScene } from "./scene/solar/SolarSystemScene.js";
import { UIController } from "./ui/UIController.js";
import { CelestialCatalog } from "./editor/CelestialCatalog.js";
import { loadSave } from "./ui/persist.js";

const MAX_FRAME_SECONDS = 0.1;

async function bootstrap() {
  const particleLoader = new ParticleLoader();
  await particleLoader.loadAll();
  const catalog = new CelestialCatalog();
  const saved = loadSave();
  try {
    if (saved) catalog.applyJSON(saved.catalog);
  } catch (error) {
    console.warn("Could not restore the saved catalog.", error);
  }

  const skyScene = new SkyScene(document.getElementById("c"), particleLoader, catalog);
  const solarScene = new SolarSystemScene(document.getElementById("solarCanvas"), catalog, particleLoader);
  const ui = new UIController(skyScene, particleLoader, solarScene, saved);

  if (import.meta.env.DEV) window.app = ui;

  let last = performance.now();
  function loop(now) {
    const dt = Math.min((now - last) / 1000, MAX_FRAME_SECONDS);
    last = now;
    ui.tick(dt);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}

bootstrap();