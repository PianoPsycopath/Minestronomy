import { DEFAULT_T } from "../core/time.js";

export const DEFAULT_FOV = 70;

// State that several UI modules read and write.
export class AppState {
  constructor(catalog) {
    if (!catalog) throw new Error("AppState needs a catalog.");
    // The editor and the export read the same catalog instance.
    this.catalog = catalog;
    this.t = DEFAULT_T;
    this.playing = false;
    // tickMode follows dockMode. Other modules read tickMode.
    this.dockMode = "date";
    this.tickMode = false;
    this.activeTab = "sky";
    this.yaw = 180;
    this.pitch = 25;
    this.fov = DEFAULT_FOV;
    this.camAnim = null;
    this.trackedTarget = null;
    // Set when the lock comes from Find or a sky click. The banner then shows live altitude and azimuth.
    this.trackedLabel = null;
    this.lastRender = null;
  }
}