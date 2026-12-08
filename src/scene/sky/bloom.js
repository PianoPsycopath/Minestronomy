import * as THREE from "three";

const LEVELS = 5;

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

// 4-tap downsample. With threshold > 0 it also acts as the bright pass.
const DOWN_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 texel;
uniform float threshold;
varying vec2 vUv;
vec3 tap(vec2 uv) { return max(texture2D(tSrc, uv).rgb - vec3(threshold), vec3(0.0)); }
void main() {
  vec2 o = texel * 0.5;
  vec3 c = tap(vUv + vec2(-o.x, -o.y)) + tap(vUv + vec2(o.x, -o.y))
         + tap(vUv + vec2(-o.x, o.y)) + tap(vUv + vec2(o.x, o.y));
  gl_FragColor = vec4(c * 0.25, 1.0);
}`;

const BLUR_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 dir;
varying vec2 vUv;
void main() {
  vec3 r = texture2D(tSrc, vUv).rgb * 0.227027;
  r += (texture2D(tSrc, vUv + dir).rgb + texture2D(tSrc, vUv - dir).rgb) * 0.1945946;
  r += (texture2D(tSrc, vUv + dir * 2.0).rgb + texture2D(tSrc, vUv - dir * 2.0).rgb) * 0.1216216;
  r += (texture2D(tSrc, vUv + dir * 3.0).rgb + texture2D(tSrc, vUv - dir * 3.0).rgb) * 0.054054;
  r += (texture2D(tSrc, vUv + dir * 4.0).rgb + texture2D(tSrc, vUv - dir * 4.0).rgb) * 0.016216;
  gl_FragColor = vec4(r, 1.0);
}`;

const COMP_FRAG = /* glsl */ `
uniform sampler2D tScene, t0, t1, t2, t3, t4;
uniform float strength;
uniform float whiten;
varying vec2 vUv;
vec3 toSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
void main() {
  vec3 c = texture2D(tScene, vUv).rgb;
  vec3 b = texture2D(t0, vUv).rgb * 1.0 + texture2D(t1, vUv).rgb * 0.9 + texture2D(t2, vUv).rgb * 0.8
         + texture2D(t3, vUv).rgb * 0.4 + texture2D(t4, vUv).rgb * 0.25;
  c += b * strength;
  // Hue-preserving highlight: scale by the brightest channel instead of clipping each channel, so a
  // yellow texture stays yellow. `whiten` mixes a little white back into very bright areas.
  float m = max(c.r, max(c.g, c.b));
  if (m > 1.0) c = mix(c / m, vec3(1.0), clamp((m - 1.0) * whiten, 0.0, 1.0));
  gl_FragColor = vec4(toSrgb(c), 1.0);
}`;

export class Bloom {
  constructor(renderer, { threshold = 1.5, strength = 0.6, whiten = 0.06 } = {}) {
    this.whiten = whiten;
    this.r = renderer;
    this.threshold = threshold;
    this.strength = strength;
    this.w = 0;
    this.h = 0;
    this.size = new THREE.Vector2();
    this.rtScene = null;
    this.A = [];
    this.B = [];

    this.quadScene = new THREE.Scene();
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);

    const mk = (fragmentShader, uniforms) =>
      new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false });
    this.down = mk(DOWN_FRAG, { tSrc: { value: null }, texel: { value: new THREE.Vector2() }, threshold: { value: 0 } });
    this.blur = mk(BLUR_FRAG, { tSrc: { value: null }, dir: { value: new THREE.Vector2() } });
    const u = { tScene: { value: null }, strength: { value: strength }, whiten: { value: whiten } };
    for (let i = 0; i < LEVELS; i++) u[`t${i}`] = { value: null };
    this.comp = mk(COMP_FRAG, u);
  }

  makeRT(w, h, extra = {}) {
    return new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      ...extra
    });
  }

  disposeTargets() {
    this.rtScene?.dispose();
    for (const t of [...this.A, ...this.B]) t.dispose();
    this.A = [];
    this.B = [];
  }

  resize(w, h) {
    this.disposeTargets();
    this.rtScene = this.makeRT(w, h, { depthBuffer: true, samples: 4 });
    for (let i = 0; i < LEVELS; i++) {
      const lw = Math.max(1, w >> (i + 1));
      const lh = Math.max(1, h >> (i + 1));
      this.A.push(this.makeRT(lw, lh));
      this.B.push(this.makeRT(lw, lh));
    }
  }

  pass(material, target) {
    this.quad.material = material;
    this.r.setRenderTarget(target);
    this.r.render(this.quadScene, this.quadCam);
  }

  render(scene, camera) {
    const r = this.r;
    r.getDrawingBufferSize(this.size);
    const w = Math.max(1, this.size.x | 0);
    const h = Math.max(1, this.size.y | 0);
    if (w !== this.w || h !== this.h) {
      this.w = w;
      this.h = h;
      this.resize(w, h);
    }

    const prev = r.getRenderTarget();
    r.setRenderTarget(this.rtScene);
    r.render(scene, camera);

    let src = this.rtScene;
    for (let i = 0; i < LEVELS; i++) {
      const a = this.A[i];
      const b = this.B[i];
      this.down.uniforms.tSrc.value = src.texture;
      this.down.uniforms.texel.value.set(1 / src.width, 1 / src.height);
      this.down.uniforms.threshold.value = i === 0 ? this.threshold : 0;
      this.pass(this.down, a);

      this.blur.uniforms.tSrc.value = a.texture;
      this.blur.uniforms.dir.value.set(1 / a.width, 0);
      this.pass(this.blur, b);
      this.blur.uniforms.tSrc.value = b.texture;
      this.blur.uniforms.dir.value.set(0, 1 / a.height);
      this.pass(this.blur, a);
      src = a;
    }

    const u = this.comp.uniforms;
    u.tScene.value = this.rtScene.texture;
    u.strength.value = this.strength;
    u.whiten.value = this.whiten;
    for (let i = 0; i < LEVELS; i++) u[`t${i}`].value = this.A[i].texture;
    this.pass(this.comp, null);
    r.setRenderTarget(prev);
  }

  dispose() {
    this.disposeTargets();
    this.down.dispose();
    this.blur.dispose();
    this.comp.dispose();
    this.quad.geometry.dispose();
  }
}