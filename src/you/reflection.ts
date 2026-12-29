import * as THREE from 'three';
import { Frame, wrapZ } from '../frame/build';
import type { FrameSpec } from '../frame/spec';
import { HeadShape, seat, shapeOf } from '../frame/fit';
import { loadHeads, HeadSet } from '../scene/head';
import { FACES, FOV, Seen } from './tracker';

// What the mirror shows. The picture, the face as an invisible solid so things can go behind it,
// and the glasses in between, all drawn into one texture.

const D = THREE.MathUtils.degToRad, { clamp, lerp } = THREE.MathUtils;

export class Reflection {
  rt: THREE.WebGLRenderTarget; scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(FOV, 16 / 9, 5, 20000);
  private back: THREE.Mesh; private backMat: THREE.ShaderMaterial; private head = new THREE.Group(); private face: THREE.Mesh; private skull: THREE.Mesh; private shade: THREE.Mesh;
  private key = new THREE.DirectionalLight('#fff', 2.6); private hemi = new THREE.HemisphereLight('#fff', '#998', 0.9); private clip = new THREE.Plane(); private aspect = 16 / 9;
  frame?: Frame; unit = 1; shape?: HeadShape; private seated = new THREE.Vector3(); private seen: Seen | null = null; private drop = 0; private show = 0; private settled = 0;
  mode: 'none' | 'live' | 'bust' = 'none'; private heads?: HeadSet; private bust?: THREE.Mesh; who = 0; private PD = [63.12, 59.29, 68.32]; turn = 0.3; turnTo = 0.3; private room: THREE.Color = new THREE.Color('#8fa9cf');
  private light = { r: 0.6, g: 0.6, b: 0.6, side: 0 }; private tiny = document.createElement('canvas');

  constructor(private r: THREE.WebGLRenderer, private most: number, env: THREE.Texture, private make: (s: FrameSpec, scale: number) => Frame, private free: (f: Frame) => void) {
    this.rt = new THREE.WebGLRenderTarget(most, most, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.backMat = new THREE.ShaderMaterial({ depthWrite: false, depthTest: false, toneMapped: false, uniforms: { t: { value: null }, on: { value: 0 } }, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 v; uniform sampler2D t; void main(){ gl_FragColor = vec4(texture2D(t, v).rgb, 1.); }' });
    this.back = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.backMat); this.back.renderOrder = -10; this.back.visible = false; this.scene.add(this.back);
    this.scene.environment = env; this.scene.environmentIntensity = 0.8; this.scene.add(this.key, this.key.target, this.hemi, this.head); this.head.matrixAutoUpdate = false;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(468 * 3), 3)); g.setIndex(FACES);
    const solid = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 }); this.face = new THREE.Mesh(g, solid); this.face.renderOrder = -5; this.face.frustumCulled = false;
    this.skull = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), solid); this.skull.renderOrder = -5;
    this.shade = new THREE.Mesh(g, new THREE.ShadowMaterial({ color: '#120a08', opacity: 0.34, transparent: true, depthWrite: false })); this.shade.receiveShadow = true; this.shade.renderOrder = -4; this.shade.frustumCulled = false; this.face.position.z = -7; this.head.add(this.face, this.skull, this.shade);
    this.key.castShadow = true; this.key.shadow.mapSize.set(1024, 1024); this.key.shadow.radius = 5; this.key.shadow.bias = -0.0006; this.key.shadow.normalBias = 1.2; Object.assign(this.key.shadow.camera, { left: -110, right: 110, top: 110, bottom: -110, near: 40, far: 700 });
    this.tiny.width = this.tiny.height = 16;
  }

  picture(tex: THREE.Texture, w: number, h: number) { this.mode = 'live'; this.aspect = w / h; this.backMat.uniforms.t.value = tex; this.back.visible = true; if (this.bust) this.bust.visible = false; this.settled = 0; this.show = 0; this.seen = null; this.aim(0.5, 0.5); }
  /** Which square of the picture the mirror shows. Follows the face a little so nobody has to centre themselves. */
  private cx = 0.5; private cy = 0.5;
  private zoom = 1000;
  private aim(x: number, y: number, want = 1000, k = 1) {
    const H = 1000, W = H * this.aspect, most = Math.min(W, H); this.zoom = lerp(this.zoom, clamp(want, most * 0.5, most), k); const s = Math.min(this.zoom, most); this.cx = x; this.cy = y; this.cam.aspect = this.aspect; this.cam.setViewOffset(W, H, clamp(x * W - s / 2, 0, W - s), clamp(y * H - s / 2, 0, H - s), s, s); this.cam.updateProjectionMatrix();
    const far = 6000, th = Math.tan(D(FOV / 2)); this.back.position.set(0, 0, -far); this.back.scale.set(2 * th * far * this.aspect, 2 * th * far, 1);
  }

  dress(spec: FrameSpec, animate = true) { if (this.frame) { this.free(this.frame); this.frame.removeFromParent(); } const f = (this.frame = this.make(spec, 1)); f.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.castShadow = true; }); f.mat.clippingPlanes = [this.clip]; f.mat.clipShadows = true; f.visible = false; (this.mode === 'bust' ? this.bustG : this.head).add(f); this.fit(); if (animate) this.drop = 1; }
  private bustG = new THREE.Group();

  private fit() { const f = this.frame, h = this.shape; if (!f || !h) return; f.scale.setScalar(1); seat(f, h);
    if (this.mode === 'live') { // cheeks: a smile lifts them into the rim, so the glasses ride a little further out
      const a = this.face.geometry.attributes.position.array as Float32Array, y0 = f.position.y; let need = f.position.z;
      for (const l of f.front.loops) for (let i = 0; i < l.length; i += 3) { const [x, y] = l[i]; let sum = 0, w = 0; for (let j = 0; j < 468; j++) { const d = (a[j * 3] - x) ** 2 + (a[j * 3 + 1] - y - y0) ** 2; if (d < 90) { const k = 1 / (d + 3); sum += a[j * 3 + 2] * k; w += k; } } if (w) need = Math.max(need, sum / w + 0.5 - wrapZ(x)); }
      f.position.z = Math.min(need, f.position.z + 5);
    }
    if (this.mode === 'live') f.position.y -= 1.5;
    this.seated.copy(f.position); }

  /** Reads this person's own shape out of the 468 points, in real millimetres from between the pupils. */
  private measure(s: Seen) {
    const L = s.local, u = s.unit, P = (i: number) => [L[i * 3] * u, (L[i * 3 + 1] - s.eyeY) * u, (L[i * 3 + 2] - s.eyeZ) * u] as const, mid = [10, 151, 9, 8, 168, 6, 197, 195, 5, 4].map(P).sort((a, b) => a[1] - b[1]);
    const lin = (t: (readonly [number, number, number])[], x: number, by: 1 | 2, get: 0 | 2) => { if (x <= t[0][by]) return Math.abs(t[0][get]) * (get ? Math.sign(t[0][get]) : 1); for (let i = 1; i < t.length; i++) if (x <= t[i][by]) { const k = (x - t[i - 1][by]) / (t[i][by] - t[i - 1][by] || 1); const v = lerp(t[i - 1][get], t[i][get], k); return get ? v : Math.abs(v); } const e = t[t.length - 1][get]; return get ? e : Math.abs(e); };
    const sides = [[70, 300], [156, 383], [139, 368], [162, 389], [127, 356], [234, 454]].map(([a, b]) => { const p = P(a), q = P(b); return [(Math.abs(p[0]) + Math.abs(q[0])) / 2, 0, (p[2] + q[2]) / 2] as const; }).sort((a, b) => a[2] - b[2]), ear = [P(234), P(454)], w = (Math.abs(P(127)[0]) + Math.abs(P(356)[0]));
    const nose = Math.abs(P(188)[0]) + Math.abs(P(412)[0]), ez = (ear[0][2] + ear[1][2]) / 2 - 6;
    this.shape = { pd: s.pd, width: w, noseWidth: clamp(nose * 0.82, 14, 22), ridge: y => lin(mid, y, 1, 2), side: z => (z < sides[0][2] ? sides[0][0] + (sides[0][2] - z) * 0.05 : lin(sides, z, 2, 0)), ear: { x: w / 2, y: (P(127)[1] + P(356)[1]) / 2 + 3, z: ez } };
  }

  /** A new picture has been looked at. */
  update(s: Seen | null, src?: CanvasImageSource) {
    this.seen = s; if (!s) return; this.unit = s.unit; const pos = this.face.geometry.attributes.position as THREE.BufferAttribute, a = pos.array as Float32Array, u = s.unit;
    for (let i = 0; i < 468; i++) { a[i * 3] = s.local[i * 3] * u; a[i * 3 + 1] = (s.local[i * 3 + 1] - s.eyeY) * u; a[i * 3 + 2] = (s.local[i * 3 + 2] - s.eyeZ) * u; } pos.needsUpdate = true; this.face.geometry.computeVertexNormals();
    // Head space is now real millimetres around the pupils, so the pose carries the scale back.
    this.head.matrix.copy(s.pose).multiply(new THREE.Matrix4().makeTranslation(0, s.eyeY, s.eyeZ)).multiply(new THREE.Matrix4().makeScale(1 / u, 1 / u, 1 / u)); this.head.matrixWorldNeedsUpdate = true;
    { const e = s.pose.elements, yaw = Math.abs(Math.atan2(e[8], e[10])); this.face.position.z = -lerp(15, 5, clamp((yaw - 0.2) / 0.3, 0, 1)); } this.measure(s); const h = this.shape!; this.skull.scale.set(h.width / 2 + 1, 102, 92); this.skull.position.set(0, 18, h.ear.z + 4); this.settled = s.sure;
    this.follow(0.08);
    if (src) this.meter(src);
  }
  /** No point drawing more pixels than the mirror covers on screen. */
  sharp(px: number) { const n = Math.round(Math.min(this.most, Math.max(384, px)) / 64) * 64; if (n !== this.rt.width) this.rt.setSize(n, n); }
  settle() { this.settled = 1; }
  center() { this.follow(1); }
  private follow(k: number) { if (!this.seen || !this.shape) return; const M = this.head.matrix, c = new THREE.Vector3(0, -12, 0).applyMatrix4(M), th = Math.tan(D(FOV / 2)), size = (this.shape.width * new THREE.Vector3().setFromMatrixScale(M).x) / (-c.z * th * 2); this.aim(lerp(this.cx, 0.5 + c.x / (-c.z * th * this.aspect) / 2, k), lerp(this.cy, 0.5 - c.y / (-c.z * th) / 2, k), Math.max((size * 1000) / 0.66, Math.min((size * 1000) / 0.47, 2200 * this.aspect * Math.min(this.cx, 1 - this.cx))), k * 0.7 + (k === 1 ? 0.3 : 0)); }
  /** Copies the light in the room onto the glasses: how bright, what colour, from which side. */
  private meter(src: CanvasImageSource) {
    const g = this.tiny.getContext('2d', { willReadFrequently: true })!; g.drawImage(src, 0, 0, 16, 16); const d = g.getImageData(0, 0, 16, 16).data; let R = 0, G = 0, B = 0, l = 0, r = 0; for (let i = 0; i < 256; i++) { const a = d[i * 4], b = d[i * 4 + 1], c = d[i * 4 + 2]; R += a; G += b; B += c; (i % 16 < 8 ? (l += a + b + c) : (r += a + b + c)); }
    const t = this.light, k = 0.08; t.r = lerp(t.r, R / 65280, k); t.g = lerp(t.g, G / 65280, k); t.b = lerp(t.b, B / 65280, k); t.side = lerp(t.side, (r - l) / (r + l + 1), k);
    const m = Math.max(0.08, (t.r + t.g + t.b) / 3), e = clamp(0.35 + m * 1.35, 0.4, 1.5), col = new THREE.Color(t.r / m, t.g / m, t.b / m).lerp(new THREE.Color(1, 1, 1), 0.55); this.scene.environmentIntensity = e * 0.75; this.key.intensity = 2.2 * e; this.key.color.copy(col); this.hemi.color.copy(col); this.hemi.intensity = 0.8 * e;
  }

  async borrow(i: number) {
    this.heads ??= await loadHeads(); this.who = i % this.heads.count; const g = this.heads.geometry(this.who); this.shape = shapeOf(g, this.heads.skinCount, this.PD[this.who]);
    if (!this.bust) { this.bust = new THREE.Mesh(g, [new THREE.MeshPhysicalMaterial({ color: '#e9e4dc', roughness: 0.45, vertexColors: true, clearcoat: 0.3, clearcoatRoughness: 0.4 }), new THREE.MeshPhysicalMaterial({ color: '#efece6', roughness: 0.15, vertexColors: true, clearcoat: 1 })]); this.bust.castShadow = this.bust.receiveShadow = true; this.bustG.add(this.bust); this.scene.add(this.bustG); } else this.bust.geometry = g;
    this.mode = 'bust'; this.unit = 1; this.back.visible = false; this.bust.visible = true; this.bustG.visible = true; this.scene.background = this.room; this.cam.clearViewOffset(); this.cam.aspect = 1; this.cam.updateProjectionMatrix(); Object.assign(this.key, { intensity: 3 }); this.key.color.set('#fff0dc'); this.hemi.intensity = 0.7; this.hemi.color.set('#bcd2ff'); this.scene.environmentIntensity = 0.6; this.settled = 1;
  }
  off() { this.mode = 'none'; this.seen = null; this.back.visible = false; this.bustG.visible = false; }

  get ready() { return this.mode === 'bust' || this.settled >= 1; }
  render(dt: number) {
    if (this.mode === 'none') return; const r = this.r, f = this.frame, bust = this.mode === 'bust'; if (!bust) { this.scene.background = null; this.bustG.visible = false; } this.head.visible = !bust && !!this.seen;
    if (bust) { this.turn = lerp(this.turn, this.turnTo, 1 - Math.exp(-dt * 5)); this.bustG.rotation.set(0.04, this.turn, 0); this.bustG.position.set(0, -14, -345).sub(new THREE.Vector3(0, -14, -85).applyEuler(this.bustG.rotation)); }
    this.show = lerp(this.show, (bust || this.seen) && this.ready ? 1 : 0, 1 - Math.exp(-dt * 10)); this.drop *= Math.exp(-dt * 6.5);
    if (f) { f.visible = this.show > 0.3; f.position.set(this.seated.x, this.seated.y + this.drop * 34, this.seated.z + this.drop * 60); f.rotation.x = -this.drop * 0.5; }
    this.scene.updateMatrixWorld(true); const M = bust ? this.bustG.matrixWorld : this.head.matrixWorld, h = this.shape;
    if (h) { // nothing of the arms shows once they are behind the ears
      const at = new THREE.Vector3(0, 0, bust ? -400 : h.ear.z).applyMatrix4(M), n = new THREE.Vector3(0, 0, 1).transformDirection(M); this.clip.setFromNormalAndCoplanarPoint(n, at);
      const o = new THREE.Vector3(0, 0, 0).applyMatrix4(M), s = new THREE.Vector3().setFromMatrixScale(M).x; this.key.target.position.copy(o); this.key.position.copy(o).add(new THREE.Vector3(bust ? -150 : clamp(this.light.side * 500, -190, 190), 250, 240).multiplyScalar(s)); const c = this.key.shadow.camera, q = 110 * s; if (Math.abs(c.right - q) > 2) { c.left = c.bottom = -q; c.right = c.top = q; c.far = 700 * s; c.updateProjectionMatrix(); }
    }
    this.scene.updateMatrixWorld(true); const old = r.getRenderTarget(), lc = r.localClippingEnabled, tm = r.toneMapping, cc = new THREE.Color(); r.getClearColor(cc); const au = r.shadowMap.autoUpdate, ts = r.transmissionResolutionScale; r.shadowMap.autoUpdate = true; r.transmissionResolutionScale = 0.6; r.localClippingEnabled = true; r.toneMapping = THREE.NoToneMapping; r.setClearColor(0x000000, 1); r.setRenderTarget(this.rt); r.clear(); r.render(this.scene, this.cam); r.setRenderTarget(old); r.shadowMap.autoUpdate = au; r.transmissionResolutionScale = ts; r.localClippingEnabled = lc; r.toneMapping = tm; r.setClearColor(cc, 1);
  }

  /** Where a touch on the mirror lands on the front of the glasses, in frame millimetres. u and v run 0 to 1. */
  touch(u: number, v: number): THREE.Vector3 | null { const f = this.frame; if (!f?.visible) return null; const c = new THREE.Raycaster(); c.setFromCamera(new THREE.Vector2(u * 2 - 1, v * 2 - 1), this.cam); const rr = c.ray.clone().applyMatrix4(f.body.matrixWorld.clone().invert()), t = -rr.origin.z / rr.direction.z; return rr.at(t, new THREE.Vector3()); }
}
