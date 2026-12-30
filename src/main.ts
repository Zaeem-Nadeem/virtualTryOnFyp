import '@fontsource-variable/schibsted-grotesk/wght.css';
import './ui/style.css';
import * as THREE from 'three';
import { Frame } from './frame/build';
import { baseSpec } from './frame/spec';
import { coatedLens, daylight } from './scene/light';
import { SPAN, sunlit, sunUniforms, Tint } from './scene/sun';
import { makeThings, noise } from './scene/things';
import { Alive } from './scene/alive';
import { startMirror } from './mirror';

const $ = <T extends Element>(q: string) => document.querySelector(q) as T, canvas = $<HTMLCanvasElement>('#gl'), note = $<HTMLElement>('#note'), hint = $<HTMLElement>('#hint');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, small = matchMedia('(pointer: coarse)').matches, { clamp } = THREE.MathUtils, byHand = !!(window as unknown as { hand?: boolean }).hand;
const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.transmissionResolutionScale = 0.5;
const scene = new THREE.Scene(); scene.background = new THREE.Color('#7f9cc0'); const cam = new THREE.PerspectiveCamera(22, 1, 50, 6000), env = daylight(r); scene.environment = env; scene.environmentIntensity = 0.42;
scene.add(new THREE.HemisphereLight('#6fa6ff', '#7aa0dc', 1.8));
// Built-in graphics get a lighter sun: smaller shadow maps, redrawn every other frame.
const weak = small || /intel|mali|adreno|powervr|swiftshader|basic render/i.test(String(r.getContext().getParameter(r.getContext().RENDERER)));
const sunL = new THREE.DirectionalLight('#ffe9cb', 4.4); sunL.castShadow = true; sunL.shadow.mapSize.setScalar(weak ? 1536 : 2560); Object.assign(sunL.shadow.camera, { left: -SPAN / 2, right: SPAN / 2, top: SPAN / 2, bottom: -SPAN / 2, near: 400, far: 2400 }); sunL.shadow.normalBias = 0.8; sunL.shadow.radius = 2.6; scene.add(sunL, sunL.target);
const tint = new Tint(weak ? 768 : 1280), lensMat = coatedLens(env); lensMat.envMapIntensity = 0.2;

/* ---- glasses ---- */
const COLOURS = [{ c: '#ff3c14', glow: '#ff4a1a', d: 8 }, { c: '#0c8f5a', glow: '#4cc38a', d: 8 }, { c: '#ff9d1c', glow: '#ffc646', d: 9 }, { c: '#1296c4', glow: '#4db4e0', d: 9 }, { c: '#4a4441', glow: '#7a736c', d: 7 }];
const glasses: { mesh: THREE.Mesh; glow: string | null }[] = [];
function makePair(spec: typeof baseSpec, ci: number, scale: number, coarse = 1.5) {
  const f = new Frame(spec, lensMat, coarse), c = COLOURS[ci]; Object.assign(f.mat, { transmission: 1, thickness: 7, ior: 1.49, roughness: 0.18, clearcoat: 0.9, clearcoatRoughness: 0.05, envMapIntensity: 1.5, attenuationDistance: c.d * scale * 0.72 }); f.mat.color.set('#fff'); f.mat.attenuationColor.set(c.c);
  f.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.castShadow = false; m.layers.enable(1); m.frustumCulled = false; glasses.push({ mesh: m, glow: f.lenses.includes(m) ? null : c.glow }); }); f.splay(0.03, 1); return f;
}
function drop(f: Frame) { for (let i = glasses.length - 1; i >= 0; i--) { let o: THREE.Object3D | null = glasses[i].mesh; while (o && o !== f) o = o.parent; if (o === f) glasses.splice(i, 1); } f.removeFromParent(); f.traverse(o => (o as THREE.Mesh).geometry?.dispose()); }

/* ---- the ledge and the wall behind it ---- */
const Z = -120, FRONT = 118;
function plaster(px: number) { const c = document.createElement('canvas'); c.width = c.height = px; const g = c.getContext('2d')!, im = g.createImageData(px, px); for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) { const u = (x / px) * 16, v = (y / px) * 16, h = noise(u * 0.5, v * 0.5) * 0.4 + noise(u, v, 3) * 0.3 + noise(u * 3, v * 3, 5) * 0.2 + noise(u * 8, v * 8, 7) * 0.1, o = (y * px + x) * 4; im.data[o] = im.data[o + 1] = im.data[o + 2] = h * 255; im.data[o + 3] = 255; } g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.anisotropy = 4; return t; }
const grain = plaster(768), wallTex = { t: null as THREE.CanvasTexture | null }, wallMat = sunlit(new THREE.MeshStandardMaterial({ color: '#fff', roughness: 1, bumpMap: grain, bumpScale: 3.4, envMapIntensity: 0 })), ledgeMat = sunlit(new THREE.MeshStandardMaterial({ color: '#efe9e0', roughness: 0.95, bumpMap: grain, bumpScale: 1.1, envMapIntensity: 0 }));
const wall = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), wallMat); wall.receiveShadow = true; wall.position.z = Z; scene.add(wall);
const ledge = (() => { // a slab with a soft hand-worn lip
  const P: number[] = [], U: number[] = [], I: number[] = [], prof: [number, number][] = [[Z, 0]]; const R = 11; for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI / 2; prof.push([FRONT - R + Math.sin(a) * R, -R + Math.cos(a) * R]); } prof.push([FRONT, -420]); const X = 1400; let s = 0;
  prof.forEach(([z, y], i) => { if (i) s += Math.hypot(z - prof[i - 1][0], y - prof[i - 1][1]); P.push(-X, y, z, X, y, z); U.push(-X / 300, s / 300, X / 300, s / 300); if (i) { const k = i * 2; I.push(k - 2, k, k - 1, k - 1, k, k + 1); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); const m = new THREE.Mesh(g, ledgeMat); m.receiveShadow = true; m.castShadow = true; return m; })(); scene.add(ledge);

/* ---- everyone ---- */
const things = makeThings(env), lives = things.map(t => new Alive(t)); things.forEach(t => scene.add(t.group));
const blob = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!, G = g.createRadialGradient(64, 64, 4, 64, 64, 64); G.addColorStop(0, 'rgba(20,26,48,.72)'); G.addColorStop(0.5, 'rgba(20,26,48,.42)'); G.addColorStop(1, 'rgba(20,26,48,0)'); g.fillStyle = G; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
things.forEach(t => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false })), k = (t.name === 'Mirror' ? 32 : t.name === 'Egg' ? 18 : t.name === 'Cactus' ? 27 : t.r * 0.86) * 2.9; m.scale.set(k, 1, k * (t.name === 'Stone' ? 0.8 : 1)); m.position.y = 0.4; m.renderOrder = 1; t.group.add(m); });
const L = Object.fromEntries(lives.map(l => [l.thing.name, l]));

/* ---- layout ---- */
let W = 1, H = 1, vw = 700, vh = 400, tall = false, quality = 1; const CY = 128, shiftY = { v: 0 }, view = { x: 0, y: 0, z: 0, off: 0 };
function layout() {
  W = innerWidth; H = innerHeight; tall = H > W * 1.05; const dpr = Math.max(0.8, Math.min(devicePixelRatio || 1, small ? 1.75 : weak ? 1.25 : 2) * quality); r.setPixelRatio(dpr); r.setSize(W, H, false);
  const spots: Record<string, [number, number, number]> = tall ? { Mirror: [84, -62, -0.12], Pear: [-6, -58, 0], Cactus: [-92, -52, 0.1], Lemon: [44, 38, -0.15], Stone: [-82, 52, 0.12], Egg: [104, 46, -0.1], Blueberry: [-14, 74, 0] } : { Stone: [-246, 14, 0.14], Blueberry: [-168, 58, 0.1], Egg: [-112, -6, 0.06], Lemon: [-14, 34, 0.02], Pear: [84, -20, -0.05], Cactus: [186, 4, -0.1], Mirror: [280, -34, -0.14] };
  for (const t of things) { const s = spots[t.name]; t.group.position.set(s[0], 0, s[1]); t.group.rotation.y = s[2]; } scene.updateMatrixWorld(true);
  const T = Math.tan(THREE.MathUtils.degToRad(11)); vw = tall ? 308 : Math.max(664, 392 * (W / H)); vh = vw * (H / W); const D = vw / (2 * T * (W / H));
  cam.aspect = W / H; const y = tall ? CY + 150 : CY + 34; Object.assign(view, { x: tall ? 6 : 14, y, z: D }); cam.position.set(view.x, y, D); cam.rotation.set(0, 0, 0);
  // Keep the camera level and slide the picture instead, so upright things stay upright.
  const floor = tall ? 0.36 : 0.27; shiftY.v = (0.5 - floor) * vh - y; view.off = (-shiftY.v / vh) * H; cam.setViewOffset(W, H, 0, view.off, W, H); cam.updateProjectionMatrix();
  // Paint the words where they land on screen.
  const k = (D - Z) / D, ww = vw * k, wh = vh * k; wall.scale.set(ww, wh, 1); wall.position.set(cam.position.x, y + shiftY.v * k, Z);
  const c = document.createElement('canvas'), pw = Math.round(W * Math.min(dpr, 2)), ph = Math.round(H * Math.min(dpr, 2)); c.width = pw; c.height = ph; const g = c.getContext('2d')!, q = pw / W; g.fillStyle = '#f1ece4'; g.fillRect(0, 0, pw, ph); g.fillStyle = '#0c2148'; const pad = Math.max(18, Math.min(56, W * 0.034)) * q, F = (wt: number, s: number) => { g.font = `${wt} ${s}px "Schibsted Grotesk Variable"`; g.letterSpacing = `${-0.045 * s}px`; };
  const lines = ['Put them on', 'someone.']; let big = tall ? pw * 0.158 : Math.min(pw * 0.094, ph * 0.17); F(700, big); const m = Math.max(...lines.map(t => g.measureText(t).width)); if (m > pw - 2 * pad) { big *= (pw - 2 * pad) / m; F(700, big); }
  const top = pad + (tall ? 58 : 46) * q; lines.forEach((t, i) => g.fillText(t, pad - big * 0.05, top + big * (0.8 + i * 0.9))); const s = Math.max(24 * q, Math.min(30 * q, pw * 0.0205)); F(750, s); g.fillText('FitViz', pad, pad + s * 0.78);
  wallTex.t?.dispose(); wallTex.t = new THREE.CanvasTexture(c); wallTex.t.colorSpace = THREE.SRGBColorSpace; wallTex.t.anisotropy = 8; wallMat.map = wallTex.t; wallMat.needsUpdate = true; still0 = 0; mirror?.layout(W, H, view);
}

/* ---- the pair in your hand ---- */
const order = [0, 3, 1, 2, 4]; let nth = 0; const hand = new THREE.Group(); scene.add(hand); let pair: Frame | null = null; const HS = 0.5;
function newPair() { pair = makePair({ ...baseSpec, square: 0.2, lift: 0.15, lensW: 50, lensH: 44, bridge: 20, rim: 4, brow: 1.4, taper: 0.4, colour: '#ffffff' }, order[nth++ % 5], HS, 1.4); pair.userData.grow = 0; hand.add(pair); }
const ptr = new THREE.Vector2(0.1, 0.15), hv = new THREE.Vector3(), hp = new THREE.Vector3(120, 210, 150), goal = new THREE.Vector3(), ray = new THREE.Raycaster(), pl = new THREE.Plane(new THREE.Vector3(0, 0, 1), -150); let used = false, idle = 0, over: Alive | null = null, dwell = 0, cool = 0;
const v = new THREE.Vector3(), scr = (p: THREE.Vector3) => { v.copy(p).project(cam); return [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H] as const; };
function under(x: number, y: number): Alive | null { let best: Alive | null = null, bd = 1; for (const l of lives) { const g = l.thing.group.position, a = scr(goal.set(g.x, g.y + l.thing.h * (l.thing.name === 'Mirror' ? 0.67 : l.thing.name === 'Cactus' ? 0.6 : 0.52), g.z)), mm = W / vw, rx = Math.max(24, l.thing.r * mm * 1.02), ry = Math.max(26, l.thing.h * mm * (l.thing.name === 'Mirror' ? 0.36 : 0.56)), d = Math.hypot((x - a[0]) / rx, (y - a[1]) / ry); if (d < bd) { bd = d; best = l; } } return best; }

const tune = { keep: 40, again: 4 }; let still0 = 0;
const shotScene = new THREE.Scene(), shotCam = new THREE.Camera(), shotTex: { t: THREE.FramebufferTexture | null } = { t: null }, shotMat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { t: { value: null } }, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'varying vec2 v; uniform sampler2D t; void main(){ gl_FragColor = vec4(texture2D(t, v).rgb, 1.); }' });
scene.children.forEach(o => { if ((o as THREE.Light).isLight) o.layers.enable(3); });
{ const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shotMat); q.frustumCulled = false; shotScene.add(q); }
function keep() { const w = canvas.width, h = canvas.height; if (shotTex.t?.image.width !== w || shotTex.t?.image.height !== h) { shotTex.t?.dispose(); shotTex.t = new THREE.FramebufferTexture(w, h); shotMat.uniforms.t.value = shotTex.t; } r.copyFramebufferToTexture(shotTex.t!); }
function paste() { r.render(shotScene, shotCam); const a = r.autoClear, b = scene.background; r.autoClear = false; scene.background = null; cam.layers.set(3); r.shadowMap.autoUpdate = false; r.render(scene, cam); cam.layers.set(0); r.autoClear = a; scene.background = b; }
let beat = 0, mirror: ReturnType<typeof startMirror> | undefined;
let ac: AudioContext | undefined; 
function sing(n: number, soft = 1) { if (!ac) return; const t = ac.currentTime, f = 261.6 * Math.pow(2, n / 12); for (const [m, a, d] of [[1, 0.16, 0.9], [3.98, 0.05, 0.25], [9.2, 0.02, 0.08]]) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f * m; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a * soft, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d); } }
addEventListener('pointerdown', () => { try { ac ??= new AudioContext(); void ac.resume(); } catch { /* quiet is fine */ } });

const ready = new Map<Alive, Frame>();                 // everyone's pair is cut before they need it
let gaze: { at: Alive; t: number } | null = null, saying: Alive | null = null, sayT = 0, party = 0;
function give(l: Alive) {
  if (l.on || !pair) return; const from = pair; const f = ready.get(l) ?? makePair(l.thing.spec, l.thing.colour, l.scale); ready.delete(l); hand.updateMatrixWorld(true); l.give(f, from); f.position.copy(l.from); f.scale.setScalar(l.fromS); if (l.thing.face) f.splay(-0.2, 1); drop(from); pair = null; cool = 0.85; hint.classList.add('gone');
  l.onLand = () => { sing(l.thing.note); say(l); gaze = { at: l, t: 1.5 }; if (lives.every(a => a.on)) party = 1.6; if (l === L.Mirror) setTimeout(() => mirror?.open(), still ? 0 : 520); };
}
function say(l: Alive) { saying = l; sayT = 0; const s = l.thing.spec, k = l.scale; note.replaceChildren(Object.assign(document.createElement('strong'), { textContent: l.thing.says }), document.createTextNode(l.thing.face ? ` ${l.thing.name}, lens ${Math.round(s.lensW * k)} mm, bridge ${Math.round(s.bridge * k)} mm` : ' Step in front of the mirror.')); note.classList.add('on'); }
function point(x: number, y: number) { ptr.set((x / W) * 2 - 1, 1 - (y / H) * 2); used = true; idle = 0; }
addEventListener('pointermove', e => { if (mirror?.on) { if (e.pointerType === 'mouse') point(e.clientX, e.clientY); return; } if (e.pointerType === 'mouse') { point(e.clientX, e.clientY); const u = under(e.clientX, e.clientY); if (u !== over) { over = u; dwell = 0; } canvas.style.cursor = u ? 'pointer' : 'none'; } });
canvas.addEventListener('click', e => { if (mirror?.on) return; point(e.clientX, e.clientY); const l = under(e.clientX, e.clientY); if (!l) return; if (l === L.Mirror && l.on) { mirror?.open(); return; } if (l.on && l.landed) { l.poke(); sing(l.thing.note + 12, 0.7); say(l); } else give(l); });
canvas.addEventListener('touchmove', e => point(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
addEventListener('keydown', e => { if (mirror?.on) return; const i = +e.key - 1; if (lives[i]) lives[i].on ? (lives[i] === L.Mirror ? mirror?.open() : lives[i].poke()) : give(lives[i]); });

const about = $<HTMLDialogElement>('#about'); $<HTMLButtonElement>('#more').onclick = () => { about.showModal(); about.querySelector('h2')!.focus(); about.scrollTop = 0; }; about.addEventListener('click', e => { if (e.target === about) about.close(); });
const sun = new THREE.Vector3(), at = new THREE.Vector3(0, 60, -30), es = new THREE.Vector2(0.1, 0.1); let last = performance.now(), T = 0, slow = 0;
function step(now: number) {
  const dt = clamp((now - last) / 1000, 0, 0.05); last = now; T += dt; idle += dt; cool -= dt;
  if (T > 3 && !byHand) { slow = slow * 0.95 + Math.max(0, dt - (mirror?.tracker.spent ?? 0) / 1000) * 0.05; if (slow > 0.0215 && quality > 0.56) { quality *= 0.87; slow = 0.014; layout(); } }
  es.lerp(ptr, 1 - Math.exp(-dt * 2.5));
  // Nobody touching anything? The glasses show what they do.
  if (!used && T > 1.9 && !L.Pear.on && !mirror?.on) give(L.Pear); if (used && idle > 7 && !small && !over && pair) { idle = 0; }
  if (over && !over.on && pair && !mirror?.on) { dwell += dt; if (dwell > 0.09) give(over); }
  if (!pair && cool < 0 && lives.some(l => !l.on)) newPair();
  ray.setFromCamera(ptr, cam); ray.ray.intersectPlane(pl, goal); if (!used) goal.set((tall ? 20 : 150) + Math.sin(T * 0.8) * 10, (tall ? 215 : 205) + Math.sin(T * 1.3) * 5, 120);
  const near = new THREE.Vector3().copy(goal); near.y = Math.max(near.y, 26); for (let i = 0; i < 3; i++) { const h = dt / 3; hv.x += ((near.x - hp.x) * 90 - hv.x * 15) * h; hv.y += ((near.y - hp.y) * 90 - hv.y * 15) * h; hv.z += ((near.z - hp.z) * 90 - hv.z * 15) * h; hp.addScaledVector(hv, h); }
  hand.position.copy(hp); hand.scale.setScalar(HS * (tall ? 0.8 : 1)); hand.rotation.set(0.12 + hv.y * 0.0006, -0.35 + hv.x * 0.0011, -hv.x * 0.0005, 'YXZ');
  hand.visible = !mirror?.on;
  if (pair) { pair.userData.grow = Math.min(1, pair.userData.grow + dt * 3.4); const g = pair.userData.grow as number; pair.scale.setScalar(Math.max(0.001, 1 + 2.2 * Math.pow(g - 1, 3) + 1.2 * Math.pow(g - 1, 2))); }

  if (gaze && (gaze.t -= dt) < 0) gaze = null; if (party > 0 && (party -= dt) <= 0) { lives.forEach((l, i) => setTimeout(() => { l.poke(); sing(l.thing.note, 0.6); }, i * 90)); hint.textContent = 'Everyone can see you now.'; hint.classList.remove('gone'); }
  const watch = mirror?.on ? mirror.watch : null;
  for (const l of lives) { if (watch) l.look.lerp(watch, 1 - Math.exp(-dt * 4)); else if (gaze && gaze.at !== l) l.look.lerp(v.copy(gaze.at.thing.group.position).setY(gaze.at.thing.h * 0.6), 1 - Math.exp(-dt * 7)); else l.look.lerp(v.copy(goal).setZ(goal.z + 130), 1 - Math.exp(-dt * 7)); l.update(dt, still); }

  mirror?.update(dt);
  sun.set(-0.62 + es.x * 0.1, 0.62 + es.y * 0.06, 0.86).normalize(); sunL.position.copy(at).addScaledVector(sun, 1400); sunL.target.position.copy(at); tint.aim(sun, at); sunUniforms.win.value.set(tall ? 6 : 36, tall ? 26 : 22, tall ? 150 : 262, tall ? 205 : 158);
  if ((window as unknown as { skip?: boolean }).skip || mirror?.quiet) return;
  scene.updateMatrixWorld(); const rest = ++beat % (mirror?.still ? 8 : weak ? 2 : 1) !== 0; if (!rest) tint.render(r, scene, glasses); r.shadowMap.autoUpdate = !rest;
  // While the camera is on, everything around the mirror is a photograph of itself most of the time.
  if (mirror?.live) { if (still0 <= 0) { r.render(scene, cam); keep(); still0 = lives.some(l => l.on && l.thing.group.visible && l !== L.Mirror) ? tune.again : tune.keep; } else { still0--; paste(); } } else { still0 = 0; r.render(scene, cam); }
  r.shadowMap.autoUpdate = true;

  if (T > 2.2) mirror?.early();
  if (mirror?.on) { note.classList.remove('on'); saying = null; }
  if (saying) { sayT += dt; if (sayT > 5.5 && !(over === saying)) { note.classList.remove('on'); saying = null; } else { const g = saying.thing.group.position, a = scr(goal.set(g.x, -6, tall ? g.z + 26 : FRONT)), w = note.offsetWidth; note.style.transform = `translate(${clamp(a[0] - w / 2, 14, W - w - 14).toFixed(1)}px, ${Math.min(a[1] + 14, H - note.offsetHeight - 14).toFixed(1)}px)`; } }
}
document.fonts.load('700 60px "Schibsted Grotesk Variable"').catch(() => 0).then(() => { layout(); addEventListener('resize', layout); newPair(); lives.forEach((l, i) => setTimeout(() => { if (!l.on) ready.set(l, makePair(l.thing.spec, l.thing.colour, l.scale)); }, 300 + i * 160)); r.compile(scene, cam); mirror = startMirror({ r, scene, cam, wall, hand, env, L, lives, small, still, makePair: (s, c) => makePair(s, c, 1, 1.25), drop, ready, colours: COLOURS, redraw: () => { tint.render(r, scene, glasses); r.render(scene, cam); }, sing, steady: () => T > 1 }); mirror.layout(W, H, view); if (!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData) setTimeout(mirror.prefetch, 2500); if (location.hash === '#mirror') mirror.open(); if (import.meta.env.DEV || location.search.includes('bench')) Object.assign(window as object, { done: 'ok', fv: { sunL, tint, tune, weak, get mirror() { return mirror; }, step, give, L, lives, point, r, scene, cam, THREE, use() { used = true; } } }); if (!byHand) r.setAnimationLoop(step); });
