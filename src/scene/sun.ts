import * as THREE from 'three';

// One sun for everything. It comes through a window, and whatever passes through the glasses
// on its way picks up their colour. Every surface asks the same two questions: does the
// window let light through here, and what colour is it by now?

export const SPAN = 1000;                                  // width of the lit region, mm
export const sunUniforms = { sunM: { value: new THREE.Matrix4() }, tintMap: { value: null as THREE.Texture | null }, win: { value: new THREE.Vector4(0, 0, 200, 200) } };

const head = `varying vec3 vSun; uniform sampler2D tintMap; uniform vec4 win;
float sEdge(float d, float s){ return smoothstep(-s, s, d); }
vec3 sunThrough(){
  vec2 q = (vSun.xy - .5) * ${SPAN}. - win.xy; float s = 7.;
  float l = sEdge(win.z - abs(q.x), s) * sEdge(win.w - abs(q.y), s);
  l *= 1. - .9 * sEdge(5. - abs(q.x + win.z * .24), s * .7); l *= 1. - .9 * sEdge(5. - abs(q.y - win.w * .3), s * .7);
  return texture2D(tintMap, vSun.xy).rgb * l;
}`;
export function sunlit<T extends THREE.Material>(m: T, extra?: (s: { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> }) => void): T {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, sunUniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSun; uniform mat4 sunM;').replace('#include <project_vertex>', '#include <project_vertex>\nvSun = (sunM * modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + head)
      .replace('#include <lights_fragment_begin>', 'vec3 sunT = sunThrough();\n' + THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= sunT;'));
    extra?.(s);
  };
  m.customProgramCacheKey = () => 'sun' + (extra ? extra.toString().length : ''); return m;
}

/** Colour of the light after the glasses, drawn from the sun's point of view. */
export class Tint {
  cam = new THREE.OrthographicCamera(-SPAN / 2, SPAN / 2, SPAN / 2, -SPAN / 2, 1, 3000);
  private a: THREE.WebGLRenderTarget; private b: THREE.WebGLRenderTarget; private blur: THREE.ShaderMaterial; private qs = new THREE.Scene(); private lens: THREE.ShaderMaterial; private bodies = new Map<string, THREE.ShaderMaterial>();
  constructor(size: number) {
    const o = { type: THREE.HalfFloatType, depthBuffer: false }; this.a = new THREE.WebGLRenderTarget(size, size, o); this.b = new THREE.WebGLRenderTarget(size, size, o); sunUniforms.tintMap.value = this.a.texture;
    this.lens = this.mk('float k = smoothstep(.78, .97, R) * smoothstep(1.03, .985, R); gl_FragColor = vec4(vec3(.84) + k * vec3(1.5, 1.35, 1.1), 1.);', THREE.DoubleSide);
    this.blur = new THREE.ShaderMaterial({ depthTest: false, uniforms: { t: { value: null }, d: { value: new THREE.Vector2() } }, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'varying vec2 v; uniform sampler2D t; uniform vec2 d; void main(){ vec3 s = vec3(0.); float w = 0.; for (int i = -4; i <= 4; i++) { float g = exp(-float(i*i) / 7.); s += texture2D(t, v + d * float(i)).rgb * g; w += g; } gl_FragColor = vec4(s / w, 1.); }' });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.blur); q.frustumCulled = false; this.qs.add(q);
  }
  private mk(body: string, side: THREE.Side, tint = '#fff') { return new THREE.ShaderMaterial({ uniforms: { tint: { value: new THREE.Color(tint) } }, vertexShader: 'attribute vec3 lens; varying float R; void main(){ R = lens.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying float R; uniform vec3 tint; void main(){ ${body} }`, side, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, depthTest: false, depthWrite: false }); }
  body(c: string) { let m = this.bodies.get(c); if (!m) this.bodies.set(c, (m = this.mk('gl_FragColor = vec4(tint, 1.);', THREE.FrontSide, c))); return m; }
  aim(dir: THREE.Vector3, at: THREE.Vector3) { this.cam.position.copy(at).addScaledVector(dir, 1400); this.cam.lookAt(at); this.cam.updateMatrixWorld(); sunUniforms.sunM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(this.cam.projectionMatrix).multiply(this.cam.matrixWorldInverse); }
  /** Glasses live on layer 1 as well, so only they are drawn here. */
  render(r: THREE.WebGLRenderer, scene: THREE.Scene, glasses: { mesh: THREE.Mesh; glow: string | null }[]) {
    const old = glasses.map(g => g.mesh.material); glasses.forEach(g => { g.mesh.material = g.glow ? this.body(g.glow) : this.lens; });
    const bg = scene.background, sh = r.shadowMap.autoUpdate, tm = r.toneMapping, c = new THREE.Color(); r.getClearColor(c); r.shadowMap.autoUpdate = false; r.toneMapping = THREE.NoToneMapping; scene.background = null; r.setClearColor(0xffffff, 1);
    this.cam.layers.set(1); r.setRenderTarget(this.a); r.clear(); r.render(scene, this.cam); glasses.forEach((g, i) => (g.mesh.material = old[i])); scene.background = bg;
    for (const [s, d, x, y] of [[this.a, this.b, 1, 0], [this.b, this.a, 0, 1]] as const) { this.blur.uniforms.t.value = s.texture; this.blur.uniforms.d.value.set(x * 0.0009, y * 0.0009); r.setRenderTarget(d); r.render(this.qs, this.cam); }
    r.setRenderTarget(null); r.shadowMap.autoUpdate = sh; r.toneMapping = tm; r.setClearColor(c, 1);
  }
}
