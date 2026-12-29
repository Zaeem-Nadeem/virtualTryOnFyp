import { FrameSpec } from '../frame/spec';
import type { HeadShape } from '../frame/fit';
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Style comes from whoever lent the pair. Size comes from the face. */
export function cut(style: FrameSpec, h: HeadShape): FrameSpec {
  const bridge = clamp(h.noseWidth + (style.bridge - 20) * 0.4 + 2.5, 15, 24), lensW = clamp(h.pd + 5 - bridge, 42, 58) * (1 + (style.lensW - 50) * 0.008), k = lensW / style.lensW;
  return { ...style, bridge, lensW, lensH: style.lensH * k, rim: style.rim * 0.86, brow: style.brow * 0.86, temple: Math.round((h.width / 2 + 72) / 5) * 5 };
}

type Grip = { kind: 'side' | 'top' | 'bridge'; x: number; y: number; from: FrameSpec; sx: number; sy: number };
/** Pulling a rim. Points are in frame millimetres, x to the wearer's left. */
export function grab(p: { x: number; y: number }, s: FrameSpec, loops: [number, number][][], reach: number): Grip | null {
  let best = reach, at: [number, number] | null = null; for (const l of loops) for (let i = 0; i < l.length; i += 2) { const d = Math.hypot(l[i][0] - p.x, l[i][1] - p.y); if (d < best) { best = d; at = l[i]; } } if (!at) return null;
  const cx = s.bridge / 2 + s.lensW / 2, dx = (Math.abs(at[0]) - cx) / s.lensW, dy = at[1] / s.lensH, kind = Math.abs(at[0]) < s.bridge / 2 + 2 ? 'bridge' : Math.abs(dy) > Math.abs(dx) ? 'top' : 'side'; return { kind, x: p.x, y: p.y, from: { ...s }, sx: Math.sign(at[0]) || 1, sy: Math.sign(at[1]) || 1 };
}
const soft = (v: number, a: number, b: number) => (v < a ? a - (a - v) / (1 + (a - v) * 0.35) : v > b ? b + (v - b) / (1 + (v - b) * 0.35) : v);
export function pull(g: Grip, p: { x: number; y: number }): { spec: FrameSpec; says: string } {
  const s = { ...g.from }, dx = p.x - g.x, dy = p.y - g.y;
  if (g.kind === 'side') { s.lensW = soft(g.from.lensW + dx * g.sx, 38, 64); s.square = clamp(g.from.square + dy * g.sy * 0.02, 0, 0.95); return { spec: s, says: `Lens ${s.lensW.toFixed(1)} mm wide` }; }
  if (g.kind === 'top') { s.lensH = soft(g.from.lensH + dy * g.sy * 1.3, 26, 60); if (g.sy > 0) s.lift = clamp(g.from.lift + dx * g.sx * 0.02, 0, 1); else s.drop = clamp(g.from.drop + dx * g.sx * 0.02, 0, 0.9); return { spec: s, says: `Lens ${s.lensH.toFixed(1)} mm tall` }; }
  s.bridge = soft(g.from.bridge + dx * g.sx * 1.2, 13, 27); s.keyhole = clamp(g.from.keyhole + dy * 0.05, 0, 1); return { spec: s, says: `Bridge ${s.bridge.toFixed(1)} mm` };
}
