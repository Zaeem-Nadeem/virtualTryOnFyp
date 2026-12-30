import * as THREE from 'three';
import { sunlit } from './sun';
import type { FrameSpec } from '../frame/spec';
import { baseSpec } from '../frame/spec';

// The things on the ledge. All of them are modelled here from a profile and some noise.

export const noise = (() => {
  const p = new Float32Array(4096); let s = 5; for (let i = 0; i < 4096; i++) p[i] = (s = (s * 48271) % 2147483647) / 2147483647;
  const at = (x: number, y: number, z: number) => p[((x & 15) + (y & 15) * 16 + (z & 15) * 256) & 4095], f = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number, z = 0) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = f(x - i), v = f(y - j), w = f(z - k); let r = 0; for (let c = 0; c < 8; c++) r += at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2)) * ((c & 1) ? u : 1 - u) * ((c & 2) ? v : 1 - v) * ((c & 4) ? w : 1 - w); return r; };
})();
const fbm = (x: number, y: number, z = 0) => noise(x, y, z) * 0.55 + noise(x * 2.1, y * 2.1, z * 2.1) * 0.28 + noise(x * 4.3, y * 4.3, z * 4.3) * 0.17;

/** Turns a profile of [radius, height] into a closed skin, then lets a rule push it around. */
export function turned(profile: [number, number][], push?: (p: THREE.Vector3, a: number, t: number) => void, nu = 112, nv = 88) {
  const c = new THREE.CatmullRomCurve3(profile.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal'), P: number[] = [], U: number[] = [], I: number[] = [], v = new THREE.Vector3();
  const pts = c.getSpacedPoints(nv);
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const a = (i / nu) * Math.PI * 2, r = Math.max(0, pts[j].x); v.set(Math.sin(a) * r, pts[j].y, Math.cos(a) * r); push?.(v, a, j / nv); P.push(v.x, v.y, v.z); U.push(i / nu, j / nv); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
  const n = g.attributes.normal; for (let j = 0; j <= nv; j++) { const a = j * (nu + 1), b = a + nu; v.set(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); }
  return g;
}
type Px = (u: number, v: number, a: number) => [number, number, number];
/** Paints a skin once into a texture. Colours are 0 to 255. */
function skin(f: Px, h?: (u: number, v: number) => number, w = 512, ht = 256) {
  const mk = (fn: (u: number, v: number) => [number, number, number], srgb: boolean) => { const c = document.createElement('canvas'); c.width = w; c.height = ht; const g = c.getContext('2d')!, im = g.createImageData(w, ht); for (let y = 0; y < ht; y++) for (let x = 0; x < w; x++) { const q = fn(x / w, 1 - (y + 0.5) / ht), o = (y * w + x) * 4; im.data[o] = q[0]; im.data[o + 1] = q[1]; im.data[o + 2] = q[2]; im.data[o + 3] = 255; } g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { map: mk((u, v) => f(u, v, u * Math.PI * 2), true), bump: h ? mk((u, v) => { const k = h(u, v) * 255; return [k, k, k]; }, false) : null };
}
const mixc = (a: number[], b: number[], t: number) => [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * Math.min(1, Math.max(0, t))) as [number, number, number];
const ring = (a: number, k: number) => [Math.sin(a) * k + 8, Math.cos(a) * k + 8] as const;          // seamless noise coordinates
const S = THREE.MathUtils.smoothstep;
const phys = (o: THREE.MeshPhysicalMaterialParameters) => sunlit(new THREE.MeshPhysicalMaterial(o));

export interface Face { w: number; y: number; z: number; tilt?: number; lid: string; iris: string }   // width at the eyes, eye height, front of the face
export interface Thing { name: string; says: string; group: THREE.Group; body: THREE.Group; face?: Face; spec: FrameSpec; colour: number; weight: number; note: number; r: number; h: number }

/** What the mirror sees: the other side of the room, out of focus. */
function roomInMirror() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!, G = g.createLinearGradient(0, 0, 0, 256); G.addColorStop(0, '#8fb2e2'); G.addColorStop(0.62, '#b9cdea'); G.addColorStop(0.66, '#8aa3c9'); G.addColorStop(1, '#6f8bb8'); g.fillStyle = G; g.fillRect(0, 0, 256, 256);
  g.filter = 'blur(7px)'; g.fillStyle = '#fff7e6'; g.save(); g.translate(150, 40); g.transform(1, 0.12, 0, 1, 0, 0); g.fillRect(0, 0, 34, 104); g.fillRect(41, 0, 34, 104); g.restore(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o; };
const style = (o: Partial<FrameSpec>): FrameSpec => ({ ...baseSpec, colour: '#ffffff', ...o });

export function makeThings(env: THREE.Texture): Thing[] {
  const out: Thing[] = [], add = (t: Omit<Thing, 'group' | 'body'>, ...parts: THREE.Object3D[]) => { const group = new THREE.Group(), body = new THREE.Group(); body.add(...parts); group.add(body); out.push({ ...t, group, body }); };

  { // stone
    const g = turned([[0, 0], [24, 1], [45, 12], [48, 29], [38, 47], [17, 55], [0, 56]], (p, a) => { p.z *= 0.74; const n = fbm(p.x * 0.028 + 3, p.y * 0.034, p.z * 0.03); p.multiplyScalar(0.9 + n * 0.24); p.x += p.y * 0.08; void a; });
    const s = skin((u, v, a) => { const [x, y] = ring(a, 2.4), n = fbm(x, y, v * 5), q = noise(x * 14, y * 14, v * 60), band = Math.abs(v - 0.6 - (fbm(x * 0.8, y * 0.8) - 0.5) * 0.35); let c = mixc([116, 121, 127], [152, 154, 153], n * 1.5 - 0.3); c = mixc(c, [92, 97, 104], q > 0.7 ? 0.35 : 0); return mixc(c, [236, 231, 220], S(0.03, band - 0.012, band + 0.012) * 0.95); }, (u, v) => { const [x, y] = ring(u * 6.283, 9); return 0.4 + 0.4 * fbm(x * 2, y * 2, v * 26); });
    add({ name: 'Stone', says: 'Eleven thousand years I waited.', face: { w: 88, y: 30, z: 33, lid: '#8b8f93', iris: '#5b7f9c' }, spec: style({ square: 0.85, lensW: 53, lensH: 38, rim: 5.4, brow: 2.6, bridge: 18, taper: 0.3, keyhole: 0 }), colour: 4, weight: 2.2, note: 0, r: 46, h: 56 }, mesh(g, phys({ map: s.map, bumpMap: s.bump, bumpScale: 1.4, roughness: 0.86, envMapIntensity: 0.5 })));
  }
  { // egg in its cup
    const g = turned([[0, 21], [12, 22.5], [20.5, 31], [23, 43], [20.5, 58], [13, 70], [5, 75.4], [0, 76]]);
    const s = skin((u, v, a) => { const [x, y] = ring(a, 7), q = noise(x * 3.4, y * 3.4, v * 44), n = fbm(x * 0.4, y * 0.4, v * 3); return mixc(mixc([222, 170, 128], [236, 194, 156], n), [150, 92, 58], S(q, 0.78, 0.84) * 0.75); });
    const cup = turned([[0, 0], [17, 0], [18, 2], [9, 7], [6, 12], [9, 17], [20, 23], [26, 33], [27, 39], [25.6, 40], [24, 38], [22, 30], [10, 21], [0, 19]], undefined, 72, 90);
    add({ name: 'Egg', says: 'Please nobody mention breakfast.', face: { w: 46, y: 53, z: 22, lid: '#dba983', iris: '#6d4a2c' }, spec: style({ square: 0, lensW: 49, lensH: 47, bridge: 20, rim: 3.8, brow: 0.3, taper: 0, lift: 0 }), colour: 0, weight: 0.8, note: 4, r: 27, h: 76 }, mesh(g, phys({ map: s.map, roughness: 0.58, sheen: 0.4, sheenRoughness: 0.6, sheenColor: new THREE.Color('#ffd9b8'), envMapIntensity: 0.6 })), mesh(cup, phys({ color: '#2f63b8', roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.05 })));
  }
  { // blueberry
    const g = turned([[0, 0], [8, 1], [13.6, 7], [14, 13], [11, 20.4], [6.6, 23], [5, 22], [0, 20.6]], (p, a, t) => { if (t > 0.74 && t < 0.93) { const k = 1 + 0.16 * Math.cos(a * 5) * S(t, 0.74, 0.84); p.x *= k; p.z *= k; p.y += 1.1 * Math.cos(a * 5) * S(t, 0.76, 0.84); } }, 80, 60);
    const s = skin((u, v, a) => { const [x, y] = ring(a, 2), n = fbm(x, y, v * 4); return mixc(mixc([42, 50, 110], [98, 118, 176], n * 1.7 - 0.45), [24, 24, 58], S(v, 0.8, 0.95)); });
    add({ name: 'Blueberry', says: 'You are all enormous.', face: { w: 28, y: 12.5, z: 13.6, lid: '#4a568f', iris: '#c9862e' }, spec: style({ square: 0.1, lensW: 50, lensH: 46, bridge: 18, rim: 4.6, brow: 0.8, taper: 0.1 }), colour: 2, weight: 0.45, note: 12, r: 14, h: 23 }, mesh(g, phys({ map: s.map, roughness: 0.62, sheen: 0.7, sheenRoughness: 0.5, sheenColor: new THREE.Color('#9db4ee'), envMapIntensity: 0.5 })));
  }
  { // lemon
    const g = turned([[0, -46], [4, -45], [7, -41], [15, -36], [26, -22], [30, 0], [26, 22], [15, 35], [6.6, 40], [4, 43], [0, 44]], (p, a) => { const n = 1 + (fbm(p.x * 0.05 + 4, p.y * 0.05, p.z * 0.05) - 0.5) * 0.12; p.x *= n; p.z *= n; void a; }); g.rotateZ(Math.PI / 2 - 0.06); g.translate(0, 29, 0);
    const s = skin((u, v, a) => { const [x, y] = ring(a, 2), n = fbm(x, y, v * 5), tip = Math.min(v, 1 - v); return mixc(mixc([246, 196, 22], [252, 220, 62], n * 1.6 - 0.3), [168, 176, 58], S(tip, 0.13, 0.02) * 0.7); }, (u, v) => { const [x, y] = ring(u * 6.283, 26); return 1 - 0.8 * S(noise(x, y, v * 74), 0.62, 0.9); }, 768, 384);
    add({ name: 'Lemon', says: 'I was told I look sour. Rude.', face: { w: 74, y: 33, z: 28.5, lid: '#f0c52e', iris: '#5d8f3a' }, spec: style({ square: 0.35, lift: 0.95, lensW: 52, lensH: 38, bridge: 19, rim: 4.2, brow: 1.8, taper: 0.7 }), colour: 3, weight: 1, note: 7, r: 42, h: 58 }, mesh(g, phys({ map: s.map, bumpMap: s.bump, bumpScale: 1.1, roughness: 0.38, clearcoat: 0.35, clearcoatRoughness: 0.35, envMapIntensity: 0.8 })));
  }
  { // pear
    const g = turned([[0, 4], [7, 1.4], [20, 0], [34, 10], [39.5, 29], [35, 49], [25.5, 66], [21.5, 80], [18, 92], [10, 99], [3, 98.4], [0, 96]], (p, a, t) => { const n = 1 + (fbm(p.x * 0.03 + 9, p.y * 0.03, p.z * 0.03) - 0.5) * 0.14; p.x *= n; p.z *= n; p.x += S(p.y, 40, 100) * 5; void a; void t; });
    const s = skin((u, v, a) => { const [x, y] = ring(a, 2), n = fbm(x, y, v * 5), d = noise(x * 13, y * 13, v * 70), blush = S(Math.cos(a - 1.2), 0.0, 1) * S(v, 0.12, 0.5); let c = mixc([166, 178, 58], [206, 202, 84], n * 1.7 - 0.4); c = mixc(c, [206, 92, 48], blush * 0.62 * (0.6 + n * 0.7)); c = mixc(c, [138, 98, 46], S(d, 0.8, 0.88) * 0.65); return mixc(c, [142, 104, 50], S(v, 0.9, 0.98) * 0.8); });
    const stem = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(5, 94, 0), new THREE.Vector3(6, 104, 0), new THREE.Vector3(10, 113, 1), new THREE.Vector3(17, 118, 2)]), 24, 1.7, 9), phys({ color: '#5c3d22', roughness: 0.8 })); stem.castShadow = true;
    const lf = new THREE.PlaneGeometry(1, 1, 14, 24), lp = lf.attributes.position; for (let i = 0; i < lp.count; i++) { const y = lp.getY(i) + 0.5, w = Math.sin(Math.PI * Math.pow(y, 0.8)) * 11, x = lp.getX(i) * 2 * w; lp.setXYZ(i, x, y * 36 - 1, Math.abs(x) * 0.34 - y * y * 9 + Math.sin(y * 16) * 0.5); } lf.computeVertexNormals();
    const leaf = mesh(lf, phys({ color: '#5e8f3a', roughness: 0.5, side: THREE.DoubleSide })); leaf.position.set(8, 109, 1); leaf.rotation.set(0.5, 0.5, 1.25); leaf.name = 'leaf';
    add({ name: 'Pear', says: 'So that is what a window does.', face: { w: 50, y: 70, z: 25, lid: '#b7b04a', iris: '#4f7a4a' }, spec: style({ square: 0.18, lift: 0.2, lensW: 51, lensH: 45, bridge: 20, rim: 4, brow: 1.4, taper: 0.4 }), colour: 1, weight: 1.2, note: 2, r: 40, h: 112 }, mesh(g, phys({ map: s.map, roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.4, envMapIntensity: 0.7 })), stem, leaf);
  }
  { // cactus
    const R = 15, g = turned([[0, 38], [20, 40], [35, 50], [39, 66], [34, 84], [20, 97], [6, 100], [0, 98]], (p, a, t) => { const k = 1 - 0.17 * Math.pow(Math.abs(Math.sin((a * R) / 2)), 0.7) * S(t, 0, 0.12) * S(1 - t, 0, 0.1); p.x *= k; p.z *= k; }, 240, 60);
    const s = skin((u, v, a) => { const [x, y] = ring(a, 2), n = fbm(x, y, v * 5), rib = Math.pow(Math.abs(Math.sin((a * R) / 2)), 0.8); return mixc(mixc([92, 158, 104], [58, 120, 82], n), [34, 82, 62], rib * 0.8); });
    const pot = turned([[0, 0], [25, 0], [27, 2], [33, 36], [38, 37], [39.5, 40], [39, 50], [36, 51], [34.5, 48], [33, 43], [0, 42]], (p, a) => { const n = 1 + (noise(p.x * 0.08 + 2, p.y * 0.1, p.z * 0.08) - 0.5) * 0.012; p.x *= n; p.z *= n; void a; }, 80, 110), ps = skin((u, v, a) => { const [x, y] = ring(a, 3), n = fbm(x, y, v * 12); return mixc(mixc([190, 98, 64], [214, 124, 86], n * 1.4 - 0.2), [232, 206, 184], S(fbm(x * 1.7, y * 1.7, v * 6), 0.6, 0.78) * 0.5); });
    const sp = new THREE.InstancedMesh(new THREE.ConeGeometry(0.28, 6.4, 4).translate(0, 3.2, 0), phys({ color: '#fff3d9', roughness: 0.6 }), R * 7 * 4), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0); let n = 0;
    const pc = new THREE.CatmullRomCurve3([[0, 38], [20, 40], [35, 50], [39, 66], [34, 84], [20, 97], [6, 100], [0, 98]].map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal').getSpacedPoints(60);
    for (let i = 0; i < R; i++) for (let j = 0; j < 7; j++) for (let k = 0; k < 4; k++) { const a = ((i) / R) * Math.PI * 2, P = pc[Math.round(12 + j * 6.4)], o = new THREE.Vector3(Math.sin(a) * P.x, P.y, Math.cos(a) * P.x), d = new THREE.Vector3(Math.sin(a), (P.y - 66) / 40, Math.cos(a)).normalize(); const face = o.z > 18 && o.y > 56 && o.y < 82 && Math.abs(o.x) < 33; d.x += (noise(i * 3.1, j * 2.7, k * 1.9) - 0.5) * 1.7; d.y += (noise(i * 2.3 + 5, j * 3.7, k * 2.9) - 0.5) * 1.7; q.setFromUnitVectors(up, d.normalize()); m4.compose(o, q, new THREE.Vector3(1, 1, 1).multiplyScalar(face ? 0.001 : 1)); sp.setMatrixAt(n++, m4); }
    const fl = new THREE.Group(), pm = phys({ color: '#ff5d8f', roughness: 0.5, side: THREE.DoubleSide, sheen: 1, sheenColor: new THREE.Color('#ffc2d6') }); for (let i = 0; i < 16; i++) { const pg = new THREE.SphereGeometry(1, 12, 8).scale(3, 1, 9).translate(0, 0, 8), p = mesh(pg, pm), h = new THREE.Group(); p.rotation.x = -0.45 - (i % 2) * 0.5; h.rotation.y = (i / 16) * Math.PI * 2; h.add(p); fl.add(h); } const mid = mesh(new THREE.SphereGeometry(3.4, 16, 12), phys({ color: '#ffd23e', roughness: 0.7 })); mid.position.y = 3.6; fl.add(mid); fl.position.set(7, 99, 3); fl.rotation.set(0.25, 0, -0.25);
    add({ name: 'Cactus', says: 'Come closer. Actually, stay there.', face: { w: 76, y: 69, z: 38.5, lid: '#4f9468', iris: '#7a4a86' }, spec: style({ square: 0.05, drop: 0.7, lensW: 56, lensH: 47, bridge: 17, rim: 3.4, brow: 1.2, taper: 0.45, keyhole: 0.4 }), colour: 0, weight: 1.4, note: 9, r: 40, h: 108 }, mesh(g, phys({ map: s.map, roughness: 0.6, envMapIntensity: 0.6 })), mesh(pot, phys({ map: ps.map, roughness: 0.9, envMapIntensity: 0.4 })), sp, fl);
  }
  { // the mirror, which is for you
    const brass = phys({ color: '#d7a654', metalness: 1, roughness: 0.24, envMapIntensity: 1.2 }), glass = new THREE.MeshStandardMaterial({ color: '#000', emissive: '#fff', emissiveMap: roomInMirror(), metalness: 0, roughness: 0.04, envMap: env, envMapIntensity: 0.8 });
    glass.name = 'glass'; const rim = mesh(new THREE.TorusGeometry(50, 3.2, 18, 90), brass), disc = new THREE.Mesh(new THREE.CircleGeometry(49.5, 72), glass), back = mesh(new THREE.CylinderGeometry(49, 49, 2, 60).rotateX(Math.PI / 2), brass); back.position.z = -2; const hd = new THREE.Group(); disc.name = 'disc'; hd.add(rim, disc, back); hd.position.y = 108; hd.rotation.x = -0.1; hd.name = 'glass';
    const post = mesh(turned([[0, 0], [31, 0], [32, 2.4], [26, 5], [8, 8], [3.6, 13], [3, 28], [5, 33], [3, 38], [2.6, 56], [0, 57]], undefined, 60, 80), brass);
    add({ name: 'Mirror', says: 'Your turn.', spec: style({ square: 0.3, lensW: 50, lensH: 43 }), colour: 0, weight: 3, note: 16, r: 50, h: 160 }, hd, post);
  }
  return out;
}
