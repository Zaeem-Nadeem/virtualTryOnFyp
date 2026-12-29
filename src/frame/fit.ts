import * as THREE from 'three';
import { Frame, wrapZ } from './build';

/** What the frame needs to know about a head, in millimetres from the midpoint of the pupils. */
export interface HeadShape {
  pd: number; width: number; noseWidth: number;
  ridge: (y: number) => number;      // how far forward the nose bridge is at height y
  side: (z: number) => number;       // half width of the head at brow level, ears left out
  ear: { x: number; y: number; z: number };
}

export function shapeOf(g: THREE.BufferGeometry, skin: number, pd: number): HeadShape {
  const p = g.attributes.position, idx = g.index!, seen = new Uint8Array(p.count), v: [number, number, number][] = [];
  for (let i = 0; i < skin; i++) { const k = idx.getX(i); if (!seen[k]) { seen[k] = 1; v.push([p.getX(k), p.getY(k), p.getZ(k)]); } }
  const ridgeT: number[] = [], sideT: number[] = [];
  for (let y = -30; y <= 24; y += 2) { let m = -99; for (const q of v) if (Math.abs(q[0]) < 2.2 && Math.abs(q[1] - y) < 3) m = Math.max(m, q[2]); ridgeT.push(m); }
  for (let z = 0; z >= -110; z -= 5) { let m = 0; for (const q of v) if (Math.abs(q[2] - z) < 5 && q[1] > 14 && q[1] < 26) m = Math.max(m, q[0]); sideT.push(m); }
  for (let i = 1; i < sideT.length; i++) if (sideT[i] < 20) sideT[i] = sideT[i - 1];
  const lerpT = (t: number[], f: number) => { const c = Math.min(t.length - 1.001, Math.max(0, f)), i = Math.floor(c); return t[i] + (t[i + 1] - t[i]) * (c - i); };
  const side = (z: number) => lerpT(sideT, -z / 5), ridge = (y: number) => lerpT(ridgeT, (y + 30) / 2);
  // The ear is whatever sticks out past the side of the head.
  let top = -99, ez = -85, ex = 80;
  for (const q of v) if (q[2] < -55 && q[2] > -115 && q[0] > side(q[2]) + 5 && q[1] < 30 && q[1] > top) { top = q[1]; ez = q[2]; ex = q[0]; }
  // Width of the nose 9 mm behind its ridge, just under pupil level.
  let nw = 0; const r = ridge(-4);
  for (const q of v) if (Math.abs(q[1] + 4) < 3 && Math.abs(q[2] - (r - 9)) < 2.5 && q[0] > 0 && q[0] < 16) nw = Math.max(nw, q[0]);
  return { pd, width: side(-60) * 2, noseWidth: nw * 2 || 16, ridge, side, ear: { x: ex, y: top, z: ez } };
}

/** Seats the frame on the nose and rests the arms on the ears. */
export function seat(f: Frame, h: HeadShape) {
  const s = f.spec, metal = s.material === 'metal';
  const y = -2.5 - Math.max(0, s.lensH - 40) * 0.12;               // pupils sit a little above the lens centre
  const bridgeY = y + s.lensH * 0.17 - 2;
  let z = h.ridge(bridgeY) + (metal ? 4.6 : 3.0);
  z = Math.max(z, 13.5);                                           // keep the lashes off the lens
  f.position.set(0, y, z);
  const [hx, hy] = f.front.hinge, hz = z + wrapZ(hx) - 2;
  let open = -0.12;
  for (let d = 6; d < 88; d += 4) open = Math.max(open, Math.atan2(h.side(hz - d) + 1.4 + (metal ? 0.6 : 1.8) - hx, d));
  const drop = Math.atan2(y + hy - (h.ear.y - 1.5), Math.max(50, hz - h.ear.z));
  f.splay(open, 1);
  for (const a of f.arms) a.rotation.x -= THREE.MathUtils.clamp(drop, -0.12, 0.2);
}
