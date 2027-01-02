import { $ } from "./dom.js";
import { D, clamp, lerp } from "../core/math.js";

const CLICK_MOVE_LIMIT_PX = 5;
const CAMERA_MOVE_SECONDS = 0.85;
const LOCK_FOV = 35;
const LENS_FOV = 12;
const LENS_FOV_MIN = 10;
const LENS_FOV_MAX = 15;
const LENS_DEAD_ZONE = 0.45; // radius with no motion
const LENS_FULL_SPEED = 0.95; // radius where the speed stops increasing
const LENS_MAX_SPEED = 2;     // lens widths each second
const MIN_COS_PITCH = 0.2;    // limits the yaw speed near the zenith

// Drag, wheel, click, and the animated move of the sky camera.
//
// Spyglass rule: the pointer steers like a joystick. More distance from the center gives more speed.
// A drag also moves the view. After a press, the steering waits for the pointer to return to the center,
// so the picture stays where the user put it.
// The lens has its own FOV. Lens off returns to the view from before lens on.
export class SkyCamera {
  constructor(app) {
    this.app = app;
    this.lensFov = LENS_FOV;
    this.pointer = null;
    this.armed = true;
    this.dragging = false;
    this.home = null; // the view from before lens on
    this.bind(app.skyScene.cv);
  }

  bind(canvas) {
    const { state } = this.app;
    let drag = null;
    let downAt = null;
    let moved = false;

    canvas.onpointerdown = e => {
      drag = [e.clientX, e.clientY];
      downAt = [e.clientX, e.clientY];
      moved = false;
      this.dragging = true;
      state.camAnim = null;
      this.app.pickCard.hide();
      canvas.setPointerCapture(e.pointerId);
    };

    canvas.onpointerup = e => {
      const wasClick = drag && !moved;
      drag = null;
      this.dragging = false;
      this.armed = false;
      if (wasClick) this.app.pickCard.handleSkyClick(e.clientX, e.clientY);
    };

    canvas.onpointercancel = () => {
      drag = null;
      this.dragging = false;
    };

    // A pointer on a panel or on a different monitor must not steer.
    canvas.onpointerleave = () => (this.pointer = null);
    window.addEventListener("blur", () => (this.pointer = null));

    canvas.onpointermove = e => {
      // Touch has no hover. A touch drag must only move the view center.
      if (e.pointerType !== "touch") this.pointer = [e.clientX, e.clientY];
      if (!drag) return;
      if (Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > CLICK_MOVE_LIMIT_PX) moved = true;
      const k = this.view().fov / window.innerHeight;
      state.yaw = (state.yaw - (e.clientX - drag[0]) * k + 360) % 360;
      state.pitch = clamp(state.pitch + (e.clientY - drag[1]) * k, -85, 89);
      drag = [e.clientX, e.clientY];
    };

    canvas.onwheel = e => {
      e.preventDefault();
      const zoom = 1 + Math.sign(e.deltaY) * 0.08;
      if (this.lensOn) {
        this.lensFov = clamp(this.lensFov * zoom, LENS_FOV_MIN, LENS_FOV_MAX);
        return;
      }
      state.camAnim = null;
      state.fov = clamp(state.fov * zoom, 3, 100);
    };
  }

  // Starts a smooth move to the altitude and azimuth in pos. The camera takes the shortest way round in yaw.
  moveTo(pos) {
    const { state } = this.app;
    // The target must stay in the middle until the user steers again.
    this.armed = false;
    const dYaw = ((pos.az - state.yaw + 540) % 360) - 180;
    state.camAnim = {
      startYaw: state.yaw,
      targetYaw: state.yaw + dYaw,
      startPitch: state.pitch,
      targetPitch: clamp(pos.alt, -85, 89),
      startFov: state.fov,
      targetFov: LOCK_FOV,
      elapsed: 0,
      duration: CAMERA_MOVE_SECONDS
    };
    // Lens off must not undo a new lock.
    if (this.home) this.home = { yaw: pos.az, pitch: clamp(pos.alt, -85, 89) };
  }

  get lensOn() {
    return $("skySpyglass").checked && this.app.state.activeTab === "sky";
  }

  // The view that the renderer must draw.
  view() {
    const { yaw, pitch, fov } = this.app.state;
    const lens = this.lensOn;
    return { yaw, pitch, fov: lens ? this.lensFov : fov, lens };
  }

  // The radius comes from the shorter window side. A very wide window does not change the feel.
  steer(dt) {
    if (!this.pointer) return;
    const x = this.pointer[0] - window.innerWidth / 2;
    const y = this.pointer[1] - window.innerHeight / 2;
    const distance = Math.hypot(x, y);
    const radius = distance / (Math.min(window.innerWidth, window.innerHeight) / 2);
    if (radius <= LENS_DEAD_ZONE) {
      this.armed = true;
      return;
    }
    if (!this.armed || this.dragging || this.app.state.camAnim) return;

    const { state } = this.app;
    const push = clamp((radius - LENS_DEAD_ZONE) / (LENS_FULL_SPEED - LENS_DEAD_ZONE), 0, 1);
    // The square gives fine control near the dead zone.
    const step = push * push * LENS_MAX_SPEED * this.lensFov * Math.min(dt, 0.1);
    const cos = Math.max(Math.cos(state.pitch * D), MIN_COS_PITCH);
    state.yaw = (state.yaw + ((x / distance) * step) / cos + 360) % 360;
    state.pitch = clamp(state.pitch - (y / distance) * step, -85, 89);
  }

  updateLens(dt) {
    const { state } = this.app;
    const checked = $("skySpyglass").checked;
    if (checked && !this.home) {
      this.home = { yaw: state.yaw, pitch: state.pitch };
      this.armed = true;
    } else if (!checked && this.home) {
      Object.assign(state, this.home);
      this.home = null;
    }
    const on = this.lensOn;
    $("skyLens").hidden = !on;
    if (on) this.steer(dt);
    else this.pointer = null;
  }

  update(dt) {
    this.animate(dt);
    this.updateLens(dt);
  }

  animate(dt) {
    const { state } = this.app;
    const anim = state.camAnim;
    if (!anim) return;

    anim.elapsed += dt;
    const u = clamp(anim.elapsed / anim.duration, 0, 1);
    const ease = 1 - Math.pow(1 - u, 3);
    state.yaw = (lerp(anim.startYaw, anim.targetYaw, ease) + 360) % 360;
    state.pitch = lerp(anim.startPitch, anim.targetPitch, ease);
    state.fov = lerp(anim.startFov, anim.targetFov, ease);
    if (u >= 1) state.camAnim = null;
  }
}