import * as THREE from 'three';
import url from '../assets/heads.bin?inline';

// Display heads. Shapes from USC ICT-FaceKit (MIT). See NOTICE.md.
export interface HeadSet { count: number; geometry(i: number): THREE.BufferGeometry; skinCount: number }

export async function loadHeads(): Promise<HeadSet> {
  const raw64 = atob(url.slice(url.indexOf(',') + 1)), b = Uint8Array.from(raw64, c => c.charCodeAt(0)).buffer, d = new DataView(b);
  const nv = d.getUint32(0, true), ni = d.getUint32(4, true), skinCount = d.getUint32(8, true), q = d.getFloat32(12, true);
  const count = Math.round((b.byteLength - 16 - ni * 2) / (nv * 7));
  const index = new Uint16Array(b.slice(16 + nv * 6 * count, 16 + nv * 6 * count + ni * 2));
  return {
    count, skinCount,
    geometry(i) {
      const raw = new Int16Array(b, 16 + nv * 6 * i, nv * 3), p = new Float32Array(nv * 3);
      for (let k = 0; k < p.length; k++) p[k] = raw[k] / q;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p, 3));
      // Baked shade: how much of the room each point can see. Warmer where light bounces off skin-close folds.
      const ao = new Uint8Array(b, 16 + nv * 6 * count + ni * 2 + nv * i, nv), col = new Float32Array(nv * 3);
      for (let k = 0; k < nv; k++) { const a = Math.min(1, ao[k] / 236); col[k * 3] = Math.pow(a, 0.72); col[k * 3 + 1] = Math.pow(a, 0.98); col[k * 3 + 2] = Math.pow(a, 1.12); }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setIndex(new THREE.BufferAttribute(index, 1));
      g.computeVertexNormals(); g.addGroup(0, skinCount, 0); g.addGroup(skinCount, ni - skinCount, 1);
      return g;
    },
  };
}
