import * as THREE from 'three';
import { Frame } from '../frame/build';
import type { Thing } from './things';
import { sunlit } from './sun';

// What happens when a thing gets glasses: eyes, attention, a little weight.

const irisTex = (c: string) => {
  const n = 256, k = document.createElement('canvas'); k.width = k.height = n; const g = k.getContext('2d')!; g.fillStyle = '#fdfaf4'; g.fillRect(0, 0, n, n); const col = new THREE.Color(c), hex = (m: number) => '#' + col.clone().multiplyScalar(m).getHexString();
  const G = g.createRadialGradient(128, 128, 26, 128, 128, 78); G.addColorStop(0, hex(1.9)); G.addColorStop(0.7, hex(0.95)); G.addColorStop(1, hex(0.25)); g.fillStyle = G; g.beginPath(); g.arc(128, 128, 78, 0, 7); g.fill();
  g.globalAlpha = 0.3; g.lineWidth = 1.4; for (let i = 0; i < 80; i++) { const a = i * 0.0785, r = 46 + ((i * 37) % 28); g.strokeStyle = i % 2 ? hex(2.6) : hex(0.2); g.beginPath(); g.moveTo(128 + Math.cos(a) * 44, 128 + Math.sin(a) * 44); g.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); g.stroke(); } g.globalAlpha = 1;
  g.fillStyle = '#0c0a0d'; g.beginPath(); g.arc(128, 128, 49, 0, 7); g.fill(); const t = new THREE.CanvasTexture(k); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
};
const ball = (() => { const g = new THREE.SphereGeometry(1, 40, 28), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, 0.5 + (p.getZ(i) > -0.1 ? p.getX(i) * 0.5 : 0.49), 0.5 + (p.getZ(i) > -0.1 ? p.getY(i) * 0.5 : 0.49)); return g; })();
const lidUp = new THREE.SphereGeometry(1.075, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2 + 0.02), lidLo = new THREE.SphereGeometry(1.07, 40, 16, 0, Math.PI * 2, Math.PI / 2 - 0.02, Math.PI / 2 + 0.02);

const spring = (s: { x: number; v: number }, to: number, k: number, c: number, dt: number) => { for (let i = 0; i < 3; i++) { const h = dt / 3; s.v += ((to - s.x) * k - s.v * c) * h; s.x += s.v * h; } return s.x; };

export class Alive {
  on = false; frame?: Frame; t = Math.random() * 9; private eyes: { root: THREE.Group; ball: THREE.Mesh; up: THREE.Mesh; lo: THREE.Mesh }[] = []; private grow = { x: 0, v: 0 }; private open = { x: 0, v: 0 }; squash = { x: 0, v: 0 }; private yaw = { x: 0, v: 0 }; private pitch = { x: 0, v: 0 }; private lean = { x: 0, v: 0 };
  private blink = 2; private shut = 0; joy = 0; hop = 0; private hopV = 0; look = new THREE.Vector3(0, 60, 500); scale = 1; private wake = -1; home = new THREE.Vector3(); private seatPos = new THREE.Vector3(); private rest = 0; fly = 1; from = new THREE.Vector3(); fromQ = new THREE.Quaternion(); fromS = 1; landed = false; onLand?: () => void;
  head: THREE.Object3D;
  constructor(public thing: Thing) {
    this.head = thing.body; const f = thing.face; if (!f) { this.scale = 0.78; this.seatPos.set(0, thing.h * 0.68, 12); return; }
    const s = thing.spec, W = s.lensW * 2 + s.bridge + s.rim * 2 + 4; this.scale = (f.w * 1.05) / W;
    const cx = (s.bridge / 2 + s.lensW / 2) * this.scale * 0.93, R = Math.min(s.lensW, s.lensH) * this.scale * 0.4, lidM = sunlit(new THREE.MeshPhysicalMaterial({ color: f.lid, roughness: 0.6, side: THREE.DoubleSide, envMapIntensity: 0.6 })), bm = sunlit(new THREE.MeshPhysicalMaterial({ map: irisTex(f.iris), roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.1 }));
    // Feel for the surface, so eyes sit in the skin wherever it bulges.
    const ray = new THREE.Raycaster(), skin = thing.body.children[0]; thing.group.updateMatrixWorld(true);
    const touch = (x: number, y: number) => { ray.set(new THREE.Vector3(x, y, 300), new THREE.Vector3(0, 0, -1)); return ray.intersectObject(skin, false)[0]?.point.z ?? f.z * 0.6; };
    const front = Math.max(touch(0, f.y), touch(0, f.y + R * 0.6), touch(0, f.y - R * 0.6));
    for (const k of [-1, 1]) {
      const root = new THREE.Group(), b = new THREE.Mesh(ball, bm), up = new THREE.Mesh(lidUp, lidM), lo = new THREE.Mesh(lidLo, lidM), depth = touch(k * cx, f.y); [b, up, lo].forEach(m => { m.receiveShadow = true; }); up.castShadow = true;
      root.add(b, up, lo); root.position.set(k * cx, f.y, depth - R * 0.42); root.userData.R = R; root.rotation.y = k * 0.16; root.visible = false; thing.body.add(root); this.eyes.push({ root, ball: b, up, lo });
    }
    // Rest at the angle of the face, bottom rim clear of whatever is below.
    const hh = s.lensH * 0.5 * this.scale, lo = touch(cx, f.y - hh), hi = touch(cx, f.y + hh * 0.6); this.rest = -THREE.MathUtils.clamp(Math.atan2(lo - hi, hh * 1.6) * 0.75, -0.12, 0.4);
    this.seatPos.set(0, f.y + 0.5, Math.max(front + 3 * this.scale, (touch(-cx, f.y) + touch(cx, f.y)) / 2 + R * 0.62));
  }
  give(f: Frame, from: THREE.Object3D) { this.on = true; this.frame = f; this.landed = false; this.fly = 0; from.updateWorldMatrix(true, false); const m = this.thing.body.matrixWorld.clone().invert().multiply(from.matrixWorld), s = new THREE.Vector3(); m.decompose(this.from, this.fromQ, s); this.fromS = s.x; this.thing.body.add(f); }
  take() { this.on = false; const f = this.frame; this.frame = undefined; this.landed = false; f?.removeFromParent(); this.wake = -1; this.squash.v -= 3; }
  /** Eyes open, glasses on, for a portrait. Returns a way back. */
  sit(f: Frame) {
    const was = { on: this.on, frame: this.frame, landed: this.landed, wake: this.wake, fly: this.fly, g: { ...this.grow }, o: { ...this.open }, y: { ...this.yaw }, p: { ...this.pitch }, q: { ...this.squash }, joy: this.joy, shut: this.shut };
    this.on = this.landed = true; this.frame = f; this.fly = 1; this.wake = 9; this.grow = { x: 1, v: 0 }; this.open = { x: 1.02, v: 0 }; this.yaw = { x: 0, v: 0 }; this.pitch = { x: 0, v: 0 }; this.squash = { x: 0, v: 0 }; this.shut = 0; this.joy = 0; this.thing.body.add(f); this.update(0, true);
    return () => { if (was.frame !== f) f.removeFromParent(); Object.assign(this, { on: was.on, frame: was.frame, landed: was.landed, wake: was.wake, fly: was.fly, joy: was.joy, shut: was.shut, grow: was.g, open: was.o, yaw: was.y, pitch: was.p, squash: was.q }); this.update(0, true); };
  }
  poke() { this.hopV = 170 / Math.sqrt(this.thing.weight); this.joy = 1.4; this.squash.v -= 7; }
  update(dt: number, still: boolean) {
    this.t += dt; const t = this.t, w = this.thing.weight, b = this.thing.body, f = this.frame;
    if (f && this.fly < 1) {                              // the pair flies over in an arc and lands
      this.fly = Math.min(1, this.fly + dt / (still ? 0.05 : 0.62)); const u = this.fly, e = u * u * (3 - 2 * u);
      f.position.lerpVectors(this.from, this.seatPos, e); f.position.y += Math.sin(Math.PI * e) * 26; f.position.z += Math.sin(Math.PI * e) * 30; f.quaternion.copy(this.fromQ).slerp(new THREE.Quaternion(), e); f.scale.setScalar(this.fromS + (this.scale - this.fromS) * e);
      if (this.fly >= 1) { this.landed = true; this.wake = 0; this.squash.v -= 8 / w; this.onLand?.(); }
    }
    if (this.wake >= 0) this.wake += dt;
    const up = this.landed && this.wake > 0.18, seen = this.landed && this.wake > 0.55;
    if (f && this.landed) { const surprise = Math.exp(-Math.max(0, this.wake - 0.55) * 2.2) * (seen ? 1 : 0); f.position.set(this.seatPos.x, this.seatPos.y + surprise * 1.8 * this.scale * 3 + this.joy * 1.2 * this.scale, this.seatPos.z); f.rotation.set(this.rest - this.pitch.x * 0.12, 0, still ? 0 : Math.sin(t * 0.7) * 0.012); f.scale.setScalar(this.scale); }
    spring(this.grow, up ? 1 : 0, 190, 15, dt);
    this.blink -= dt; if (this.blink < 0 && dt > 0) { this.blink = 1.6 + Math.random() * 4; this.shut = 1; } this.shut = Math.max(0, this.shut - dt * 7); this.joy = Math.max(0, this.joy - dt);
    const lidTo = seen ? 1 : 0; spring(this.open, lidTo, seen ? 130 : 60, 13, dt);
    // Turn toward whatever is interesting, eyes first, body after.
    const eye = new THREE.Vector3(0, this.thing.face?.y ?? 80, 0).applyMatrix4(this.thing.group.matrixWorld), d = this.look.clone().sub(eye), Y = THREE.MathUtils.clamp(Math.atan2(d.x, Math.max(60, d.z)), -0.9, 0.9), P = THREE.MathUtils.clamp(Math.atan2(d.y, Math.hypot(d.x, Math.max(60, d.z))), -0.5, 0.6), a = seen ? 1 : 0;
    spring(this.yaw, Y * 0.55 * a, 34 / w, 8 / Math.sqrt(w), dt); spring(this.pitch, P * a, 40 / w, 9 / Math.sqrt(w), dt); spring(this.lean, Y * 0.12 * a, 26 / w, 6 / Math.sqrt(w), dt); spring(this.squash, still ? 0 : a * Math.sin(t * 2.1) * 0.008, 260 / w, 11 / Math.sqrt(w), dt);
    this.hopV -= 900 * dt; this.hop += this.hopV * dt; if (this.hop <= 0) { if (this.hopV < -60) this.squash.v -= Math.min(9, -this.hopV * 0.04) / w; this.hop = 0; this.hopV = 0; }
    const q = THREE.MathUtils.clamp(this.squash.x, -0.28, 0.28); b.scale.set(1 - q * 0.55, 1 + q, 1 - q * 0.55); b.position.y = this.hop; b.rotation.set(-this.pitch.x * 0.16, this.yaw.x, -this.lean.x, 'YXZ');
    for (const [i, e] of this.eyes.entries()) {
      const g = Math.max(0.001, this.grow.x), R = e.root.userData.R as number; e.root.visible = g > 0.02; e.root.scale.set(R * g, R * g, R * g * 0.86);
      const smile = Math.min(1, this.joy * 2), k = THREE.MathUtils.clamp(this.open.x, 0, 1.25) * (1 - Math.sin(Math.min(1, this.shut) * Math.PI)); e.up.rotation.x = -(0.74 - smile * 0.12) * k + this.pitch.x * -0.35 * k; e.lo.rotation.x = (0.5 - smile * 0.55) * k;
      e.ball.rotation.set(-(P * a) * 0.75, THREE.MathUtils.clamp(Y - this.yaw.x, -0.6, 0.6) * a - (i ? 1 : -1) * 0.12, 0);
    }
    const leaf = b.getObjectByName('leaf'); if (leaf) leaf.rotation.x = 0.5 + this.lean.x * 1.5 + q * 2;
  }
}
