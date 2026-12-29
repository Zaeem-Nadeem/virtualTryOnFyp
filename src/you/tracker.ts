import * as THREE from 'three';
import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import canon from './canon.json';

// Finds the face, then works out its real size. The coloured part of a human eye is close to
// 11.7 mm across in nearly every adult, so it doubles as a ruler.

export const FOV = 63;                                      // the camera the tracker's own geometry assumes
const IRIS = 11.7, N = 468, C = canon.v as number[];
export const FACES = canon.f as number[];

export interface Seen {
  pose: THREE.Matrix4;                                      // head to camera, mm in head units
  local: Float32Array;                                      // 468 points in head space, this person's own shape
  unit: number;                                             // real mm in one head unit
  frontal: number;                                          // 1 looking at the camera, 0 side on
  eyeY: number; eyeZ: number;                               // pupils in head space
  pd: number;                                               // pupil distance, real mm
  sure: number;                                             // 0 to 1, how settled the measurement is
}

class Euro {                                                // smooth when still, quick when moving
  private x?: number; private dx = 0; constructor(private min: number, private beta: number) {}
  run(v: number, dt: number) { if (this.x === undefined) return (this.x = v); const a = (c: number) => 1 / (1 + 1 / (2 * Math.PI * c * dt)); const d = (v - this.x) / dt; this.dx += (d - this.dx) * a(1); this.x += (v - this.x) * a(this.min + this.beta * Math.abs(this.dx)); return this.x; }
  reset() { this.x = undefined; this.dx = 0; }
}

export class Tracker {
  private lm!: FaceLandmarker; private mode: 'IMAGE' | 'VIDEO' = 'VIDEO'; private last = 0; private n = 0; private units: number[] = []; private pds: number[] = [];
  private pos = [0, 1, 2].map(() => new Euro(1.6, 0.012)); private rot = [0, 1, 2, 3].map(() => new Euro(1.6, 1.4)); private q0 = new THREE.Quaternion();
  local = new Float32Array(N * 3); lost = 0; ms = 0; spent = 0; delegate = 'GPU';

  /** Fetches the tracker once, both files side by side, and says how far along it is. */
  got = 0; private bytes?: Promise<[ArrayBuffer, ArrayBuffer]>;
  fetch(base = import.meta.env.BASE_URL) {
    const get = async (u: string) => { const r = await fetch(base + u); if (!r.ok || !r.body) throw new Error(`${r.status}`); const parts: Uint8Array[] = [], rd = r.body.getReader(); let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; this.got += value.length / __TRACKER_BYTES__; } const o = new Uint8Array(n); n = 0; for (const q of parts) { o.set(q, n); n += q.length; } return o.buffer; };
    return (this.bytes ??= Promise.all([get(`${__TRACKER_DIR__}/vision_wasm_internal.wasm`), get('models/face_landmarker.task')]).catch(e => { this.bytes = undefined; this.got = 0; throw e; }));
  }
  async load(base = import.meta.env.BASE_URL) {
    const [{ FaceLandmarker: L }, [wasm, model]] = await Promise.all([import('@mediapipe/tasks-vision'), this.fetch(base)]), url = URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' }));
    const files = { wasmLoaderPath: `${base}${__TRACKER_DIR__}/vision_wasm_internal.js`, wasmBinaryPath: url };
    const make = (delegate: 'GPU' | 'CPU') => L.createFromOptions(files as never, { baseOptions: { modelAssetBuffer: new Uint8Array(model.slice(0)), delegate }, runningMode: this.mode, numFaces: 1, outputFacialTransformationMatrixes: true, minFaceDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
    try { this.lm = await make('GPU'); } catch { this.delegate = 'CPU'; this.lm = await make('CPU'); }
    URL.revokeObjectURL(url);
  }
  forget() { this.n = 0; this.units = []; this.pds = []; this.lost = 0; this.pos.forEach(e => e.reset()); this.rot.forEach(e => e.reset()); }

  async setMode(m: 'IMAGE' | 'VIDEO') { if (m !== this.mode) { this.mode = m; await this.lm.setOptions({ runningMode: m }); } }

  see(src: HTMLVideoElement | HTMLCanvasElement, w: number, h: number, now: number): Seen | null {
    const t0 = performance.now(), out = this.mode === 'VIDEO' ? this.lm.detectForVideo(src, Math.max(now, this.last + 1)) : this.lm.detect(src); this.spent = performance.now() - t0; this.ms += (this.spent - this.ms) * 0.1;
    const dt = Math.min(0.2, Math.max(0.005, (now - this.last) / 1000)); this.last = Math.max(now, this.last + 1);
    const p = out.faceLandmarks[0], M = out.facialTransformationMatrixes[0]; if (!p || !M) { this.lost += dt; return null; }
    if (this.lost > 0.5) { this.pos.forEach(e => e.reset()); this.rot.forEach(e => e.reset()); } this.lost = 0;

    // Pose, smoothed. The tracker's units are cm, everything here is mm.
    const m = new THREE.Matrix4().fromArray(M.data), T = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(); m.decompose(T, Q, S); T.multiplyScalar(10);
    if (this.mode === 'VIDEO') { if (Q.dot(this.q0) < 0) Q.set(-Q.x, -Q.y, -Q.z, -Q.w); T.set(this.pos[0].run(T.x, dt), this.pos[1].run(T.y, dt), this.pos[2].run(T.z, dt)); Q.set(this.rot[0].run(Q.x, dt), this.rot[1].run(Q.y, dt), this.rot[2].run(Q.z, dt), this.rot[3].run(Q.w, dt)).normalize(); this.q0.copy(Q); }
    const pose = new THREE.Matrix4().compose(T, Q, new THREE.Vector3(S.x, S.y, S.z)), inv = pose.clone().invert();

    // Put each landmark back in front of the camera at its own depth.
    const th = Math.tan(THREE.MathUtils.degToRad(FOV / 2)), asp = w / h, v = new THREE.Vector3(), cz = (i: number) => v.set(C[i * 3], C[i * 3 + 1], C[i * 3 + 2]).applyMatrix4(pose).z;
    const ref = [33, 263, 168, 6, 234, 454, 152, 10]; let d0 = 0, z0 = 0; for (const i of ref) { d0 -= cz(i) / ref.length; z0 += p[i].z / ref.length; }
    const per = 2 * th * asp * d0;                           // mm across the picture at that depth
    const lift = (i: number, o: THREE.Vector3) => { const D = d0 + (p[i].z - z0) * per; return o.set((p[i].x * 2 - 1) * th * asp * D, (1 - p[i].y * 2) * th * D, -D); };
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(Q), frontal = THREE.MathUtils.smoothstep(fwd.z / Math.max(0.001, fwd.length()), 0.8, 0.975);
    const first = this.n === 0, rate = first ? 1 : Math.max(0.02, 1 / (this.n + 1)) * (0.15 + 0.85 * frontal); this.n = Math.min(90, this.n + (first ? 1 : frontal));
    for (let i = 0; i < N; i++) { lift(i, v).applyMatrix4(inv); const k = i * 3; this.local[k] += (v.x - this.local[k]) * rate; this.local[k + 1] += (v.y - this.local[k + 1]) * rate; this.local[k + 2] += (v.z - this.local[k + 2]) * rate; }

    // Iris height, not width: on the bench the width read 9% too large and shrank when the head
    // turned, while the height stayed within 6% on heads of known size.
    const a = new THREE.Vector3(), b = new THREE.Vector3(), eyes: THREE.Vector3[] = []; let dia = 0;
    for (const c of [468, 473]) {
      const D = d0 + (p[c].z - z0) * per, at = (i: number, o: THREE.Vector3) => o.set((p[i].x * 2 - 1) * th * asp * D, (1 - p[i].y * 2) * th * D, -D);
      at(c + 2, a); at(c + 4, b); dia += a.distanceTo(b) / 2; eyes.push(lift(c, new THREE.Vector3()).applyMatrix4(inv));
    }
    const pdU = Math.hypot(eyes[0].x - eyes[1].x, eyes[0].y - eyes[1].y), unitNow = IRIS / dia;
    if (first || frontal > 0.5) { this.units.push(unitNow); this.pds.push(pdU); if (this.units.length > 60) { this.units.shift(); this.pds.shift(); } }
    const med = (x: number[]) => [...x].sort((q, r) => q - r)[x.length >> 1], unit = med(this.units);
    return { pose, local: this.local, unit, frontal, eyeY: (eyes[0].y + eyes[1].y) / 2, eyeZ: (eyes[0].z + eyes[1].z) / 2, pd: med(this.pds) * unit, sure: Math.min(1, this.units.length / 14) };
  }
}
