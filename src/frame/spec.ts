// A frame is a short list of millimetres. Everything on screen is drawn from these.
export type Material = 'acetate' | 'metal';

export interface FrameSpec {
  lensW: number;      // boxed lens width, the first number inside a real temple arm
  lensH: number;
  bridge: number;     // the second number
  temple: number;     // the third number
  square: number;     // 0 round, 1 square
  lift: number;       // outer corner raised, mm at full
  drop: number;       // 0..1, teardrop toward the cheek
  taper: number;      // 0..1, wider at the brow than the cheek
  rim: number;        // rim thickness, mm
  brow: number;       // extra thickness along the top, mm
  keyhole: number;    // 0 saddle bridge, 1 keyhole
  material: Material;
  colour: string;
  pattern: 'plain' | 'tortoise' | 'horn';
  tint: number;       // 0 clear, 1 dark lens
  tintColour: string;
}

export const baseSpec: FrameSpec = {
  lensW: 48, lensH: 40, bridge: 20, temple: 145,
  square: 0.25, lift: 0.1, drop: 0, taper: 0.3, rim: 3.4, brow: 1.2, keyhole: 0.7,
  material: 'acetate', colour: '#17181a', pattern: 'plain', tint: 0, tintColour: '#2b2f2a',
};

export const label = (s: FrameSpec) =>
  `${Math.round(s.lensW)}\u25A1${Math.round(s.bridge)}\u2009\u2013\u2009${Math.round(s.temple)}`;

export type Pt = [number, number];

/** Right-hand lens outline, centred on the boxing centre, +x toward the ear. */
export function lensOutline(s: FrameSpec, n = 112): Pt[] {
  const a = s.lensW / 2, b = s.lensH / 2;
  const e = 2 / (2 + s.square * 3.2);
  const pts: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2, c = Math.cos(t), q = Math.sin(t);
    let x = Math.sign(c) * Math.pow(Math.abs(c), e);
    let y = Math.sign(q) * Math.pow(Math.abs(q), e);
    const x0 = x, y0 = y;
    x *= 1 + s.taper * 0.13 * y0;                                   // narrower at the cheek
    x += y0 < 0 ? s.drop * 0.2 * y0 * -(x0 < 0 ? 1 : 0.15) : 0;      // cut away beside the nose
    y -= s.drop * 0.16 * Math.max(0, -y0) * (1 + x0 * 0.35);        // hang toward the cheek
    const out = Math.max(0, x0 + 0.15);
    y += s.lift * 0.34 * out * out * (y0 > 0 ? 1 : 0.28);
    pts.push([x * a, y * b]);
  }
  // Re-box, so lensW and lensH stay true whatever the styling does.
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const sx = s.lensW / (x1 - x0), sy = s.lensH / (y1 - y0), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return pts.map(([x, y]) => [(x - cx) * sx, (y - cy) * sy]);
}
