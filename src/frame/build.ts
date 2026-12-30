import * as THREE from 'three';
import { FrameSpec, Pt } from './spec';
import { traceFront, Front } from './front';

const WRAP = 1 / (2 * 300);          // face-form curve of the front
const PANTO = THREE.MathUtils.degToRad(7);
export const wrapZ = (x: number) => -x * x * WRAP;

const nrm = (l: Pt[], i: number): Pt => {   // outward normal of a loop with solid on its left
  const n = l.length, a = l[(i + n - 2) % n], b = l[(i + 2) % n];
  const dx = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dx, dy) || 1;
  return [dy / m, -dx / m];
};

/** Extrudes the traced loops with a rolled, polished edge. */
export function frontGeometry(f: Front, t: number, r0: number): THREE.BufferGeometry {
  // The flat faces must leave both lens openings open. Where a rolled edge is too wide for a
  // tight corner the triangulator can fill one in, so check the area and roll a little less.
  const signed = (l: Pt[]) => l.reduce((a, p, i) => { const q = l[(i + 1) % l.length]; return a + (p[0] * q[1] - q[0] * p[1]) / 2; }, 0);
  const cap = (r: number) => {
    const rings = f.loops.map(l => { const ns = l.map((_, i) => nrm(l, i)); return l.map((p, i) => [p[0] - ns[i][0] * r, p[1] - ns[i][1] * r] as Pt); }), all = rings.flat(), want = rings.reduce((a, l) => a + signed(l), 0);
    for (const k of [0, 0.0137, -0.021, 0.034]) {
      const v = (l: Pt[]) => l.map(p => new THREE.Vector2(p[0] + p[1] * k, p[1] + p[0] * k * 0.6)), tris = THREE.ShapeUtils.triangulateShape(v(rings[0]), rings.slice(1).map(v));
      const got = tris.reduce((a, [x, y, z]) => a + Math.abs((all[y][0] - all[x][0]) * (all[z][1] - all[x][1]) - (all[z][0] - all[x][0]) * (all[y][1] - all[x][1])) / 2, 0);
      if (Math.abs(got - want) < want * 0.01) return { r, tris };
    }
    return null;
  };
  let r = r0, found = cap(r); while (!found && r > 0.15) { r *= 0.8; found = cap(r); }
  const tris = found?.tris ?? [];
  const P: number[] = [], N: number[] = [], I: number[] = [];
  const S = 5;                                  // steps around each rolled edge
  const prof: [number, number, number, number][] = [];        // inset, z, normal out, normal z
  for (let k = 0; k <= S; k++) { const a = (k / S) * Math.PI / 2; prof.push([r * (1 - Math.sin(a)), t / 2 - r + r * Math.cos(a), Math.sin(a), Math.cos(a)]); }
  for (let k = S; k >= 0; k--) { const [i, z, no, nz] = prof[k]; prof.push([i, -z, no, -nz]); }
  const R = prof.length;
  const bend = (x: number, y: number, z: number) => { P.push(x, y, z + wrapZ(x)); };
  const start: number[] = [];
  for (const l of f.loops) {
    start.push(P.length / 3);
    const n = l.length, ns = l.map((_, i) => nrm(l, i));
    for (let i = 0; i < n; i++) for (const [d, z, no, nz] of prof) {
      bend(l[i][0] - ns[i][0] * d, l[i][1] - ns[i][1] * d, z);
      N.push(ns[i][0] * no, ns[i][1] * no, nz);
    }
    const o = start[start.length - 1];
    for (let i = 0; i < n; i++) for (let k = 0; k < R - 1; k++) {
      const a = o + i * R + k, b = o + ((i + 1) % n) * R + k;
      I.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const map: number[] = [];
  f.loops.forEach((l, k) => l.forEach((_, i) => map.push(start[k] + i * R)));
  for (const [a, b, c] of tris) {
    I.push(map[a], map[b], map[c]);
    I.push(map[a] + R - 1, map[c] + R - 1, map[b] + R - 1);
  }
  const g = geo(P, N, I); g.userData.ok = !!found; return g;
}

function geo(P: number[], N: number[], I: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setIndex(I);
  return g;
}

/** Right arm in hinge space: runs back along -z, bends down behind the ear. */
function armGeometry(s: FrameSpec, coarse: number): THREE.BufferGeometry {
  const metal = s.material === 'metal';
  const straight = s.temple - 42, P: number[] = [], N: number[] = [], I: number[] = [];
  const seg = coarse > 1 ? 34 : 54, ring = coarse > 1 ? 12 : 20;
  const spine: { p: THREE.Vector3; d: THREE.Vector3 }[] = [];
  let y = 0, z = 0, ang = 0;
  const L = s.temple, ds = L / seg;
  for (let i = 0; i <= seg; i++) {
    const u = i * ds;
    const k = u > straight ? 0.042 * Math.min(1, (u - straight) / 5) * (u < straight + 22 ? 1 : 0.15) : 0;
    ang += k * ds;
    spine.push({ p: new THREE.Vector3(0, y, z), d: new THREE.Vector3(0, -Math.sin(ang), -Math.cos(ang)) });
    y -= Math.sin(ang) * ds; z -= Math.cos(ang) * ds;
  }
  for (let i = 0; i <= seg; i++) {
    const u = i / seg, tip = u > 0.72 ? THREE.MathUtils.smoothstep(u, 0.72, 0.84) : 0;
    let h = metal ? THREE.MathUtils.lerp(1.5, 1.1, u) + tip * 2.6 : THREE.MathUtils.lerp(3.2 + s.brow * 0.5, 2.0, Math.min(1, u * 1.4)) + tip * 1.5;
    let w = metal ? 0.65 + tip * 1.1 : 1.75;
    const end = Math.max(0, (u - 0.965) / 0.035); const cap = Math.sqrt(Math.max(0.0004, 1 - end * end));
    const begin = Math.min(1, u / 0.012); h *= cap * (0.86 + 0.14 * begin); w *= cap * (0.8 + 0.2 * begin);
    const { p, d } = spine[i];
    const up = new THREE.Vector3(0, -d.z, d.y).multiplyScalar(d.z < 0 ? 1 : 1);
    for (let k = 0; k < ring; k++) {
      const a = (k / ring) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), e = 0.55;
      const ox = Math.sign(c) * Math.pow(Math.abs(c), e) * w, oy = Math.sign(q) * Math.pow(Math.abs(q), e) * h;
      P.push(p.x + ox, p.y + up.y * oy, p.z + up.z * oy);
      const nx = Math.sign(c) * Math.pow(Math.abs(c), 2 - e) / w, ny = Math.sign(q) * Math.pow(Math.abs(q), 2 - e) / h, m = Math.hypot(nx, ny) || 1;
      N.push(nx / m, (up.y * ny) / m, (up.z * ny) / m);
      if (i < seg) { const b = i * ring + k, n = i * ring + ((k + 1) % ring); I.push(b, b + ring, n, n, b + ring, n + ring); }
    }
  }
  for (const [o, flip] of [[0, false], [seg * ring, true]] as const)
    for (let k = 1; k < ring - 1; k++) flip ? I.push(o, o + k + 1, o + k) : I.push(o, o + k, o + k + 1);
  return geo(P, N, I);
}

function lensGeometry(f: Front, side: number) {
  // Slightly domed, so reflections slide over it when the head turns.
  const c = f.lens.reduce((a, p) => [a[0] + p[0] / f.lens.length, a[1] + p[1] / f.lens.length], [0, 0]);
  const P: number[] = [], N: number[] = [], U: number[] = [], I: number[] = [], rings = 7, n = f.lens.length;
  const hw = Math.max(...f.lens.map(p => p[0] - c[0])), R = 120;
  const add = (x: number, y: number, k: number) => {
    const dx = x - c[0], dy = y - c[1], X = x * side;
    P.push(X, y, wrapZ(x) + (hw * hw - dx * dx - dy * dy) / (2 * R) * 0.55 - 0.2);
    const v = new THREE.Vector3((dx / R) * side + (2 * x * WRAP) * side, dy / R, 1).normalize();
    N.push(v.x, v.y, v.z); U.push(dx / hw, k, dy / hw);
  };
  add(c[0], c[1], 0);
  for (let r = 1; r <= rings; r++) for (const p of f.lens) { const k = r / rings * 1.012; add(c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k, r / rings); }
  const tri = (a: number, b: number, d: number) => (side > 0 ? I.push(a, b, d) : I.push(a, d, b));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n; tri(0, 1 + i, 1 + j);
    for (let r = 0; r < rings - 1; r++) { const a = 1 + r * n; tri(a + i, a + n + i, a + j); tri(a + j, a + n + i, a + n + j); }
  }
  const g = geo(P, N, I); g.setAttribute('lens', new THREE.Float32BufferAttribute(U, 3));
  return g;
}

let noiseCache: Record<string, THREE.Texture> = {};
/** Acetate is sliced from a poured block, so the figure is a flat pattern in millimetres. */
export function figure(kind: string, colour: string): THREE.Texture | null {
  if (kind === 'plain') return null;
  const id = kind + colour; if (noiseCache[id]) return noiseCache[id];
  const n = 512, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d')!, im = g.createImageData(n, n);
  let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const G = 64, lat = Array.from({ length: G * G }, rnd);
  const vn = (x: number, y: number, p: number) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, s = (t: number) => t * t * (3 - 2 * t);
    const L = (a: number, b: number) => lat[(((b % p) + p) % p) * G + (((a % p) + p) % p)];
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(L(i, j), L(i + 1, j), s(u)), THREE.MathUtils.lerp(L(i, j + 1), L(i + 1, j + 1), s(u)), s(v));
  };
  const base = new THREE.Color(colour).convertLinearToSRGB(), honey = kind === 'horn' ? [214, 190, 150] : [196, 112, 34], deep = kind === 'horn' ? [70, 48, 34] : [34, 14, 8];
  void base;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const sx = kind === 'horn' ? 5 : 11, sy = kind === 'horn' ? 26 : 11;
    const u = x / n, v = y / n, wob = vn(u * 6, v * 6, 6) * 1.6;
    let k = 0.62 * vn(u * sx + wob, v * sy + wob, 64) + 0.28 * vn(u * sx * 2 + 9, v * sy * 2, 64) + 0.1 * vn(u * 44, v * 44, 64);
    k = THREE.MathUtils.smoothstep(k, kind === 'horn' ? 0.25 : 0.42, kind === 'horn' ? 0.8 : 0.6);
    const o = (y * n + x) * 4;
    for (let q = 0; q < 3; q++) im.data[o + q] = honey[q] + (deep[q] - honey[q]) * k;
    im.data[o + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return (noiseCache[id] = t);
}

const planar = (g: THREE.BufferGeometry, ax: 0 | 2, mm = 62) => {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = (ax ? p.getZ(i) : p.getX(i)) / mm + 0.13; uv[i * 2 + 1] = p.getY(i) / mm + 0.37; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
};

export class Frame extends THREE.Group {
  front!: Front;
  body = new THREE.Group();          // tilted by the pantoscopic angle
  arms: THREE.Group[] = [];
  lenses: THREE.Mesh[] = [];
  mat: THREE.MeshPhysicalMaterial;
  steel = new THREE.MeshStandardMaterial({ color: '#c9ccce', metalness: 1, roughness: 0.28 });
  pad = new THREE.MeshPhysicalMaterial({ color: '#e9e4da', roughness: 0.35, transparent: true, opacity: 0.55 });
  constructor(public spec: FrameSpec, private lensMat: THREE.Material, private coarse = 1) {
    super();
    this.mat = new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.06, roughness: 0.32 });
    this.add(this.body);
    this.build(spec);
  }
  build(spec: FrameSpec) {
    this.spec = spec;
    for (const c of [...this.body.children]) { c.traverse(o => (o as THREE.Mesh).geometry?.dispose()); this.body.remove(c); }
    this.arms = []; this.lenses = [];
    const metal = spec.material === 'metal', f = (this.front = traceFront(spec, this.coarse));
    const m = this.mat, fig = metal ? null : figure(spec.pattern, spec.colour);
    m.map = fig; m.color.set(fig ? '#ffffff' : spec.colour);
    m.metalness = metal ? 1 : 0; m.roughness = metal ? 0.24 : 0.3; m.clearcoat = metal ? 0.2 : 1; m.needsUpdate = true;
    const t = metal ? 1.6 : 4, r = Math.min(metal ? 0.62 : 1.25, spec.rim * 0.42);
    const mesh = new THREE.Mesh(planar(frontGeometry(f, t, r), 0), m); mesh.castShadow = true;
    this.body.add(mesh);
    const [hx, hy] = f.hinge;
    for (const side of [1, -1]) {
      const lens = new THREE.Mesh(lensGeometry(f, side), this.lensMat); lens.renderOrder = 5;
      this.body.add(lens); this.lenses.push(lens);
      const arm = new THREE.Group(); arm.position.set((hx - (metal ? 0 : 0.4)) * side, hy, wrapZ(hx) - t / 2 + 0.6);
      const am = new THREE.Mesh(planar(armGeometry(spec, this.coarse), 2), m); am.castShadow = true;
      arm.add(am);
      const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, metal ? 3 : 6.2, 14), this.steel); arm.add(rivet);
      arm.userData.side = side; this.body.add(arm); this.arms.push(arm);
      // Nose pads
      const pad = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14).scale(metal ? 1.4 : 1.5, metal ? 5.2 : 5.4, metal ? 3.1 : 2.8), metal ? this.pad : m); pad.name = 'pad';
      const px = spec.bridge / 2 - (metal ? 1.4 : -1.6), py = -spec.lensH * 0.06;
      pad.position.set(px * side, py, metal ? -5.2 : -2.6); pad.rotation.set(0.12, side * -0.62, side * 0.3);
      planar(pad.geometry as THREE.BufferGeometry, 0); this.body.add(pad);
      if (metal) {
        const w = new THREE.QuadraticBezierCurve3(new THREE.Vector3((spec.bridge / 2 + 1) * side, py + 3, -0.6), new THREE.Vector3((spec.bridge / 2 + 1.5) * side, py + 3, -5), new THREE.Vector3(px * side, py, -4.8));
        this.body.add(new THREE.Mesh(new THREE.TubeGeometry(w, 10, 0.42, 6), m));
      }
    }
    this.body.rotation.x = PANTO;
    this.splay(0.02, 1);
  }
  /** open 1 = worn, 0 = folded flat. splay widens the arms toward the ears. */
  splay(angle: number, open: number) {
    for (const a of this.arms) { const s = a.userData.side; a.rotation.set(-PANTO, s * (-angle + (1 - open) * 1.52), 0, 'YXZ'); }
  }
}
