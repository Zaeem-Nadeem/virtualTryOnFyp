import { FrameSpec, Pt, lensOutline } from './spec';

// The front is one solid piece, so it is modelled the way acetate behaves: a distance
// field with the rims, bridge and end pieces melted together, then traced and polished.

function sdPoly(p: Pt[], x: number, y: number): number {
  let d = Infinity, inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const ax = p[j][0], ay = p[j][1], bx = p[i][0], by = p[i][1];
    const ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay;
    const t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey || 1)));
    const dx = wx - ex * t, dy = wy - ey * t;
    d = Math.min(d, dx * dx + dy * dy);
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside ? -Math.sqrt(d) : Math.sqrt(d);
}
const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
function sdSeg(x: number, y: number, ax: number, ay: number, bx: number, by: number) {
  const ex = bx - ax, ey = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey)));
  return Math.hypot(x - ax - ex * t, y - ay - ey * t);
}

export interface Front {
  loops: Pt[][];          // closed, counter-clockwise outer first, then holes
  lens: Pt[];             // right lens outline in frame space
  hinge: Pt;              // where the right arm starts
  width: number;
  height: number;
}

export function traceFront(s: FrameSpec, coarse = 1): Front {
  const cx = s.lensW / 2 + s.bridge / 2;
  const lens = lensOutline(s).map(([x, y]) => [x + cx, y] as Pt);
  const lx = Math.max(...lens.map(p => p[0]));
  const metal = s.material === 'metal';
  const top = Math.max(...lens.map(p => p[1])), bot = Math.min(...lens.map(p => p[1]));

  // The arm meets the front a little above the pupil line, on the outer edge.
  const hy = Math.min(s.lensH * 0.27 + s.lift * 5, top - 4);
  let hx = 0; for (const p of lens) if (Math.abs(p[1] - hy) < 2) hx = Math.max(hx, p[0]);
  hx = Math.max(hx || lx, lx - 6);
  const ext = metal ? 5 : 2.6;
  const hinge: Pt = [hx + s.rim + ext - 1.5, hy];

  const step = (metal ? 0.36 : 0.5) * coarse;
  const x1 = Math.max(hinge[0], lx + s.rim + ext) + 5, y0 = bot - s.rim - 4, y1 = top + s.rim + s.brow + 5;
  const nx = Math.ceil(x1 / step) + 1, ny = Math.ceil((y1 - y0) / step) + 1;
  const half = new Float32Array(nx * ny);
  const by = s.lensH * 0.17;                               // height of the bridge
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = i * step, y = y0 + j * step;
    const dl = sdPoly(lens, x, y);
    const up = Math.max(0, Math.min(1, (y - 2) / (s.lensH * 0.4)));
    const rim = s.rim + s.brow * up * up * (3 - 2 * up);
    let d = dl - rim;
    if (metal) {
      const arch = Math.abs(Math.hypot(x, y - (by - 9)) - 11.5) - 0.85;
      d = smin(d, Math.max(arch, x - s.bridge / 2 - 1, -(y - by + 3)), 1.6);
      d = smin(d, sdSeg(x, y, hx + s.rim * 0.5, hy, hinge[0], hinge[1]) - 1.5, 2.4);
    } else {
      const arch = by + 1.6 - x * x * 0.018;
      const th = 2.6 + s.brow * 0.5 + s.rim * 0.25;
      const bridge = Math.max(Math.abs(y - arch) - th, x - s.bridge * 0.62);
      d = smin(d, bridge, 5.5);
      if (s.keyhole > 0) {
        const key = Math.hypot(x, y - (arch - th - 1.2)) - 3.1 * s.keyhole - 0.6;
        d = Math.max(d, -key);
      }
      d = smin(d, sdSeg(x, y, hx - 7, hy + 1.2, hx + s.rim + ext - 3.4, hy) - 3.9, 8);
      d = -smin(-d, (hx + s.rim + ext - 0.4) - x, 3.5);
    }
    half[j * nx + i] = Math.max(d, -dl + 0.0);
  }
  // Mirror and trace.
  const W = nx * 2 - 1;
  const at = (i: number, j: number) => half[j * nx + Math.abs(i - (nx - 1))];
  const loops = march(W, ny, at).map(l => smooth(l.map(([i, j]) => [(i - (nx - 1)) * step, y0 + j * step] as Pt), metal ? 2 : 3, 0.28 * coarse));
  loops.sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
  loops.forEach((l, k) => { if ((area(l) > 0) !== (k === 0)) l.reverse(); });
  const xs = loops[0].map(p => p[0]), ys = loops[0].map(p => p[1]);
  return { loops: loops.slice(0, 3), lens, hinge: [hinge[0] - 2.2, hinge[1]], width: Math.max(...xs) * 2, height: Math.max(...ys) - Math.min(...ys) };
}

export const area = (p: Pt[]) => {
  let a = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1];
  return a / 2;
};

function smooth(p: Pt[], times: number, gap = 0.28): Pt[] {
  for (let k = 0; k < times; k++) {
    const q = p, n = q.length;
    p = q.map((_, i) => {
      const a = q[(i + n - 1) % n], b = q[i], c = q[(i + 1) % n];
      return [(a[0] + 2 * b[0] + c[0]) / 4, (a[1] + 2 * b[1] + c[1]) / 4] as Pt;
    });
  }
  // Marching squares leaves tiny edges, drop them.
  const out: Pt[] = [];
  for (const v of p) { const l = out[out.length - 1]; if (!l || Math.hypot(v[0] - l[0], v[1] - l[1]) > gap) out.push(v); }
  while (out.length > 8 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < gap) out.pop();
  return out;
}

function march(nx: number, ny: number, at: (i: number, j: number) => number): Pt[][] {
  const next = new Map<number, number>(), pos = new Map<number, Pt>();
  const H = (i: number, j: number) => (j * nx + i) * 2, V = (i: number, j: number) => (j * nx + i) * 2 + 1;
  const put = (id: number, i: number, j: number, di: number, dj: number, a: number, b: number) => {
    if (!pos.has(id)) { const t = a / (a - b); pos.set(id, [i + di * t, j + dj * t]); }
  };
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
    const k = (a < 0 ? 1 : 0) | (b < 0 ? 2 : 0) | (c < 0 ? 4 : 0) | (d < 0 ? 8 : 0);
    if (k === 0 || k === 15) continue;
    const eb = H(i, j), er = V(i + 1, j), et = H(i, j + 1), el = V(i, j);
    if ((a < 0) !== (b < 0)) put(eb, i, j, 1, 0, a, b);
    if ((b < 0) !== (c < 0)) put(er, i + 1, j, 0, 1, b, c);
    if ((d < 0) !== (c < 0)) put(et, i, j + 1, 1, 0, d, c);
    if ((a < 0) !== (d < 0)) put(el, i, j, 0, 1, a, d);
    const seg = (p: number, q: number) => next.set(p, q);     // solid on the left
    switch (k) {
      case 1: seg(eb, el); break; case 2: seg(er, eb); break; case 3: seg(er, el); break;
      case 4: seg(et, er); break; case 5: seg(eb, er); seg(et, el); break; case 6: seg(et, eb); break;
      case 7: seg(et, el); break; case 8: seg(el, et); break; case 9: seg(eb, et); break;
      case 10: seg(el, eb); seg(er, et); break; case 11: seg(er, et); break; case 12: seg(el, er); break;
      case 13: seg(eb, er); break; case 14: seg(el, eb); break;
    }
  }
  const loops: Pt[][] = [];
  while (next.size) {
    const start = next.keys().next().value as number;
    const loop: Pt[] = []; let e: number | undefined = start;
    while (e !== undefined && next.has(e)) { loop.push(pos.get(e)!); const n: number = next.get(e)!; next.delete(e); e = n; }
    if (loop.length > 12) loops.push(loop);
  }
  return loops;
}
