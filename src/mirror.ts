import * as THREE from 'three';
import type { Frame } from './frame/build';
import type { FrameSpec } from './frame/spec';
import type { Alive } from './scene/alive';
import { Reflection } from './you/reflection';
import { Tracker } from './you/tracker';
import type { Look } from './you/eye';
import { cut, grab, pull } from './you/fitting';

// The visitor's turn. The view moves up to the mirror, and the mirror shows them.

interface Room { r: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.PerspectiveCamera; wall: THREE.Object3D; hand: THREE.Object3D; env: THREE.Texture; L: Record<string, Alive>; lives: Alive[]; small: boolean; still: boolean; makePair(s: FrameSpec, colour: number): Frame; drop(f: Frame): void; ready: Map<Alive, Frame>; colours: { c: string }[]; redraw(): void; steady(): boolean; sing(n: number, soft?: number): void }
interface View { x: number; y: number; z: number; off: number; ox?: number }
const $ = <T extends Element>(q: string) => document.querySelector(q) as T, { clamp, lerp } = THREE.MathUtils;

export function startMirror(R: Room) {
  const you = $<HTMLElement>('#you'), ask = $<HTMLElement>('#ask'), bar = $<HTMLElement>('#bar'), lend = $<HTMLElement>('#lend'), beads = $<HTMLElement>('#beads'), size = $<HTMLElement>('#size'), msg = $<HTMLElement>('#msg'), enter = $<HTMLButtonElement>('#enter'), file = $<HTMLInputElement>('#file'), faceB = $<HTMLButtonElement>('#face');
  const M = R.L.Mirror, group = M.thing.group, glassHead = group.getObjectByName('glass')!, disc = group.getObjectByName('disc') as THREE.Mesh, mat = disc.material as THREE.MeshStandardMaterial, roomMap = mat.emissiveMap; disc.layers.enable(3);
  const ref = new Reflection(R.r, R.small ? 896 : 1280, R.env, s => R.makePair(s, colour), R.drop); ref.rt.texture.wrapS = THREE.RepeatWrapping; ref.rt.texture.repeat.x = -1; ref.rt.texture.offset.x = 1;
  const people = R.lives.filter(l => l.thing.face), tracker = new Tracker(); let loaded: Promise<void> | undefined, colour = 1, from: Alive = R.L.Pear, spec: FrameSpec | null = null, own = false;
  let on = false, m = 0, W = 1, H = 1, base: View = { x: 0, y: 0, z: 0, off: 0 }, near: View = { ...base }, yaw0 = group.rotation.y, wallX = 0, slide = 0, tilt0 = -0.1, aside: { g: THREE.Object3D; x: number; to: number }[] = [], dirty = false, sayFor = 0, live = 0, stream: MediaStream | null = null, still: THREE.Texture | null = null, portraits = false;
  const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true }), pages = [0, 1].map(() => document.createElement('canvas')), pens = pages.map(c => c.getContext('2d', { alpha: false })!); let vtex = new THREE.CanvasTexture(pages[0]); vtex.colorSpace = THREE.SRGBColorSpace; let news = false, quiet = false, owed = 0, fresh = false, busy = false, got: Look | null = null, page = 0; const watch = new THREE.Vector3();

  const tell = (t: string, secs = 0) => { msg.textContent = t; msg.classList.toggle('on', !!t); sayFor = secs; };
  function show(live: boolean) { mat.emissiveMap = live ? ref.rt.texture : roomMap; mat.toneMapped = !live; mat.envMapIntensity = live ? 0.12 : 0.8; mat.needsUpdate = true; if (M.frame) M.frame.visible = !live; ask.hidden = live; bar.hidden = !live; fitView(); }
  function sizes(s: FrameSpec) { size.textContent = `Lens ${Math.round(s.lensW)}, bridge ${Math.round(s.bridge)}, arm ${s.temple} mm` + (ref.shape ? `\nPupils about ${Math.round(ref.shape.pd)} mm apart` : ''); }
  function dress(drop = true) { if (!ref.shape) return; if (!own || !spec) spec = cut(from.thing.spec, ref.shape); ref.dress(spec, drop && !R.still); sizes(spec); }
  function choose(l: Alive) { from = l; own = false; colour = l.thing.colour; marks(); dress(); R.sing(l.thing.note); l.poke(); }
  function marks() { lend.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(people[i] === from))); beads.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === colour))); }

  // Portraits of everyone who lends a pair.
  people.forEach(l => { const b = document.createElement('button'), c = document.createElement('canvas'); c.width = c.height = 168; b.append(c); b.setAttribute('aria-label', `Borrow the ${l.thing.name.toLowerCase()}'s pair`); b.title = `The ${l.thing.name.toLowerCase()}'s pair`; b.onclick = () => choose(l); lend.append(b); });
  R.colours.forEach((c, i) => { const b = document.createElement('button'); b.style.setProperty('--c', c.c); b.setAttribute('aria-label', ['Tomato', 'Bottle green', 'Honey', 'Lagoon', 'Smoke'][i]); b.onclick = () => { colour = i; marks(); dress(false); }; beads.append(b); });
  function portrait() {
    if (portraits || !R.steady()) return; portraits = true; R.redraw(); const held = R.hand.visible, cam = new THREE.PerspectiveCamera(20, 1, 20, 3000), px = 168, dpr = R.r.getPixelRatio(), vis = R.lives.map(l => l.thing.group.visible), rot = R.lives.map(l => l.thing.group.rotation.y), at = R.lives.map(l => l.thing.group.position.clone());
    const bg = R.scene.background; R.wall.visible = R.hand.visible = false; R.scene.background = new THREE.Color('#a9bbdf');
    people.forEach((l, i) => {
      const f = l.frame ?? R.ready.get(l) ?? R.makePair(l.thing.spec, l.thing.colour), back = l.on && l.landed ? null : l.sit(f); if (back) f.splay(-0.2, 1); R.lives.forEach(o => (o.thing.group.visible = o === l)); const g = l.thing.group, F = l.thing.face!, w = Math.max(F.w * 1.5, 34); g.rotation.y = -0.22; g.position.set(-112, 0, -6);
      const c = new THREE.Vector3(0, F.y + (l.thing.name === 'Blueberry' ? 0 : w * 0.04), 0).add(g.position); cam.position.copy(c).add(new THREE.Vector3(0, w * 0.1, (w * 0.5) / Math.tan(THREE.MathUtils.degToRad(10)) + F.z)); cam.lookAt(c); R.scene.updateMatrixWorld(true);
      R.r.setViewport(0, 0, px / dpr, px / dpr); R.r.setScissor(0, 0, px / dpr, px / dpr); R.r.setScissorTest(true); R.r.render(R.scene, cam); const k = lend.children[i].firstChild as HTMLCanvasElement; k.getContext('2d')!.drawImage(R.r.domElement, 0, R.r.domElement.height - px, px, px, 0, 0, px, px); back?.(); g.rotation.y = rot[R.lives.indexOf(l)]; g.position.copy(at[R.lives.indexOf(l)]);
    });
    R.lives.forEach((l, i) => (l.thing.group.visible = vis[i])); R.wall.visible = true; R.hand.visible = held; R.scene.background = bg; R.r.setScissorTest(false); R.r.setViewport(0, 0, W, H); R.redraw();
  }

  /* ---- three ways in ---- */
  let waiting = false; const load = () => (loaded ??= tracker.load().catch(e => { loaded = undefined; throw e; }).finally(() => (waiting = false)));
  function fail(t: string) { stop(); show(false); tell(t); }
  async function camera() {
    tell('Asking your browser for the camera.'); let s: MediaStream; try { s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); } catch (e) { const n = (e as Error).name; fail(n === 'NotAllowedError' ? 'The camera is blocked for this site. A photo or a borrowed face works too.' : n === 'NotFoundError' ? "I can't find a camera here. A photo or a borrowed face works too." : 'The camera would not start. A photo or a borrowed face works too.'); return; }
    if (!on) { s.getTracks().forEach(t => t.stop()); return; } stop(); stream = s; video.srcObject = s; await video.play().catch(() => 0); { const w = video.videoWidth || 1280, h = video.videoHeight || 720, k = Math.min(1, (R.small ? 960 : 1280) / Math.max(w, h)); pages.forEach(c => { c.width = Math.round(w * k); c.height = Math.round(h * k); }); const shot = pages[0]; page = 0; pens[0].drawImage(video, 0, 0, shot.width, shot.height); vtex.dispose(); vtex = new THREE.CanvasTexture(shot); vtex.colorSpace = THREE.SRGBColorSpace; ref.picture(vtex, shot.width, shot.height); } mat.emissiveMap = ref.rt.texture; mat.toneMapped = false; mat.needsUpdate = true; show(true); live = 0.5; const beat = () => { if (stream !== s) return; fresh = true; video.requestVideoFrameCallback?.(beat); }; 'requestVideoFrameCallback' in video ? video.requestVideoFrameCallback(beat) : (fresh = true); waiting = true;
    try { await load(); if (stream !== s) return; waiting = false; await tracker.setMode('VIDEO'); } catch { fail('The face tracker would not load. Check your connection and try again.'); return; }
    tracker.forget(); live = 1; own = false; ref.shape = undefined; tell('Look straight into the mirror for a second.');
  }
  async function photo(src: Blob | HTMLCanvasElement) {
    tell('Looking for a face.'); waiting = true; let c: HTMLCanvasElement; try { if (src instanceof Blob) { const b = await createImageBitmap(src, { imageOrientation: 'from-image' }), k = Math.min(1, 1600 / Math.max(b.width, b.height)); c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext('2d')!.drawImage(b, 0, 0, c.width, c.height); } else c = src; } catch { tell('I can’t open that file. A JPG or PNG photo works.', 6); return false; }
    try { await load(); waiting = false; await tracker.setMode('IMAGE'); } catch { fail('The face tracker would not load. Check your connection and try again.'); return false; }
    tracker.forget(); const got = await tracker.look(c), seen = tracker.see(got, c.width, c.height, performance.now()); if (!seen) { tell('I can’t find a face in that photo. One face, looking at the camera, works best.', 7); return false; }
    stop(); still?.dispose(); still = new THREE.CanvasTexture(c); still.colorSpace = THREE.SRGBColorSpace; ref.picture(still, c.width, c.height); for (let i = 0; i < 40; i++) ref.update(seen, got.light); ref.center(); ref.settle(); own = false; dress(); show(true); tell(''); faceB.hidden = true; return true;
  }
  async function borrow(next = false) { tell(''); if (!next) stop(); await ref.borrow(next ? ref.who + 1 : ref.who); if (next) ref.turn -= 1.6; own = false; dress(); show(true); faceB.hidden = false; tell(next ? '' : 'Drag to turn the head.', 4); }
  function stop() { live = 0; got = null; waiting = false; stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; ref.off(); faceB.hidden = true; }

  $<HTMLButtonElement>('#cam').onclick = () => void camera(); $<HTMLButtonElement>('#pic').onclick = () => file.click(); file.onchange = () => { const f = file.files?.[0]; file.value = ''; if (f) void photo(f); }; $<HTMLButtonElement>('#bust').onclick = () => void borrow(); faceB.onclick = () => void borrow(true); $<HTMLButtonElement>('#back').onclick = close; $<HTMLButtonElement>('#leave').onclick = close; enter.onclick = () => open();
  $<HTMLButtonElement>('#other').onclick = () => { stop(); show(false); tell(''); };
  addEventListener('keydown', e => { if (on && e.key === 'Escape') close(); }); document.addEventListener('visibilitychange', () => { if (document.hidden && stream) { stop(); show(false); tell('Camera off while you were away.', 5); } });

  $<HTMLButtonElement>('#save').onclick = () => {
    R.redraw(); const src = R.r.domElement, k = src.width / W, c = document.createElement('canvas'); c.width = 1080; c.height = 1350; const g = c.getContext('2d')!, v = new THREE.Vector3().setFromMatrixPosition(disc.matrixWorld), n = v.clone().add(new THREE.Vector3(53, 0, 0)).project(R.cam); v.project(R.cam); const x = ((v.x + 1) / 2) * W, y = ((1 - v.y) / 2) * H, s = Math.min(((n.x - v.x) / 2) * W * 1.1, y * 0.955, x, W - x); g.fillStyle = '#93a5c9'; g.fillRect(0, 0, 1080, 1350); const w = s * 2, h = w * (1130 / 1080);
    g.drawImage(src, (x - s) * k, Math.max(0, y - h / 2) * k, w * k, h * k, 0, 0, 1080, 1130); g.fillStyle = '#f3ede4'; g.fillRect(0, 1130, 1080, 220); g.fillStyle = '#0c2148'; g.font = '750 64px "Schibsted Grotesk Variable"'; g.letterSpacing = '-3px'; g.fillText('FitViz', 56, 1222); g.letterSpacing = '0px'; g.font = '600 34px "Schibsted Grotesk Variable"'; g.fillText(spec ? `Lens ${Math.round(spec.lensW)}, bridge ${Math.round(spec.bridge)}, arm ${spec.temple} mm` : '', 56, 1286);
    c.toBlob(b => { if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'FitViz.jpg'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); tell('Saved to your downloads.', 3); }, 'image/jpeg', 0.93); R.sing(16, 0.8);
  };

  /* ---- pulling the rim, or turning the borrowed head ---- */
  const cast = new THREE.Raycaster(); let grip: ReturnType<typeof grab> = null, turning: { x: number } | null = null;
  const hit = (x: number, y: number) => { cast.setFromCamera(new THREE.Vector2((x / W) * 2 - 1, 1 - (y / H) * 2), R.cam); const h = cast.intersectObject(disc, false)[0]; return h?.uv ? { u: 1 - h.uv.x, v: h.uv.y } : null; };
  const canvas = R.r.domElement;
  function down(x: number, y: number) { const h = hit(x, y), p = h && ref.touch(h.u, h.v); if (p && ref.frame) { grip = grab(p, ref.frame.spec, ref.frame.front.loops, R.small ? 9 : 6); if (grip) return true; } if (ref.mode === 'bust') { turning = { x }; return true; } return false; }
  function move(x: number, y: number) { if (grip) { const h = hit(x, y), p = h && ref.touch(h.u, h.v); if (!p) return; const o = pull(grip, p); spec = o.spec; own = true; dirty = true; size.textContent = o.says + '\n '; } else if (turning) { ref.turnTo = clamp(ref.turnTo - (x - turning.x) * 0.008, -1.25, 1.25); turning.x = x; } }
  const up = () => { if (grip && spec) sizes(spec); grip = null; turning = null; };
  canvas.addEventListener('pointerdown', e => { if (on && bar.hidden === false && down(e.clientX, e.clientY)) canvas.setPointerCapture(e.pointerId); });
  addEventListener('pointermove', e => { if (!on) return; move(e.clientX, e.clientY); if (e.pointerType === 'mouse' && !grip && !turning) { const h = !bar.hidden && hit(e.clientX, e.clientY), p = h && ref.touch(h.u, h.v); canvas.style.cursor = p && ref.frame && grab(p, ref.frame.spec, ref.frame.front.loops, 6) ? 'grab' : 'default'; } }); addEventListener('pointerup', up); addEventListener('pointercancel', up);

  /* ---- moving up to it and back ---- */
  function open() { if (on) return; on = true; document.body.classList.add('at-mirror'); you.hidden = false; show(false); tell(''); fitView(); if (!R.still) R.sing(16, 0.6); portrait(); marks(); void load().catch(() => 0); $<HTMLButtonElement>('#cam').focus({ preventScroll: true }); }
  function close() { if (!on) return; on = false; stop(); show(false); document.body.classList.remove('at-mirror'); you.hidden = true; canvas.style.cursor = ''; enter.focus({ preventScroll: true }); }
  function fitView() {
    const T = Math.tan(THREE.MathUtils.degToRad(R.cam.fov / 2)), side = matchMedia('(max-height: 520px) and (orientation: landscape)').matches, panel = bar.hidden ? ask : bar, foot = side ? 0 : panel.offsetHeight || 200, wide = side ? W - (you.offsetWidth || 300) : W, room = Math.max(160, H - foot), px = Math.min(wide * 0.95, room * 0.94), vis = (107 / px) * H; near = { x: group.position.x, y: group.position.y + 108, z: group.position.z + 6 + vis / (2 * T), off: H / 2 - room / 2 - 2, ox: (W - wide) / 2 }; ref.sharp(px * (100 / 107) * R.r.getPixelRatio() * 1.08); slide = Math.max(0, near.x + (near.z - R.wall.position.z) * T * (W / H) * 1.02 - wallX - R.wall.scale.x / 2);
    for (const a of aside) { const z = a.g.position.z, k = (near.z - group.position.z) / Math.max(20, near.z - z), side = Math.sign(a.x - group.position.x) || 1, r = R.lives.find(l => l.thing.group === a.g)!.thing.r; a.to = z > group.position.z ? group.position.x + side * Math.max(Math.abs(a.x - group.position.x), (50 + r * k) / k) : a.x; }
  }
  function layout(w: number, h: number, v: View) { W = w; H = h; base = { ...v }; yaw0 = group.rotation.y; wallX = R.wall.position.x; aside = R.lives.filter(l => l !== M).map(l => ({ g: l.thing.group, x: l.thing.group.position.x, to: 0 })); fitView(); }

  function update(dt: number) {
    const to = on ? 1 : 0; m = R.still ? to : clamp(m + Math.sign(to - m) * dt * 0.95, 0, 1); if (Math.abs(m - to) < 0.001) m = to; const e = m * m * m * (m * (m * 6 - 15) + 10);
    if (m > 0 || R.cam.position.z !== base.z) { near.x = group.position.x; R.cam.position.set(lerp(base.x, near.x, e), lerp(base.y, near.y, e), Math.exp(lerp(Math.log(base.z), Math.log(near.z), e))); R.cam.setViewOffset(W, H, lerp(0, near.ox ?? 0, e), lerp(base.off, near.off, e), W, H); R.cam.near = lerp(50, 12, e); R.cam.updateProjectionMatrix(); group.rotation.y = lerp(yaw0, 0, e); glassHead.rotation.x = lerp(tilt0, 0, e); R.wall.position.x = wallX + slide * e; const half = (near.z - group.position.z) * Math.tan(THREE.MathUtils.degToRad(R.cam.fov / 2)) * (W / H); for (const a of aside) a.g.visible = m < 0.97 || (a.g.position.z < near.z - 30 && Math.abs(a.g.position.x - group.position.x) < half * 1.25 + 60); for (const a of aside) a.g.position.x = lerp(a.x, a.to, e); }
    if (waiting) tell(tracker.got < 0.995 ? `Fetching the face tracker, ${Math.round(tracker.got * 100)}%.` : 'Getting ready to measure.'); tracker.spent = 0; watch.set(group.position.x, 100, group.position.z + 90); if (sayFor > 0 && (sayFor -= dt) <= 0) tell('');
    if (got) {
      news = true; page = 1 - page; vtex.image = pages[page]; const s = tracker.see(got, pages[page].width, pages[page].height, performance.now()); vtex.needsUpdate = true; ref.update(s, got.light); got = null;
      if (s) { if (s.sure >= 1 && live === 1) { live = 2; dress(); tell('Pull the rim to change the shape.', 5); } else if (live === 2 && msg.textContent?.startsWith('I can')) tell(''); } else if (tracker.lost > 1.2) tell('I can’t see a face. More light helps.');
    }
    // Two pictures take turns: one is on show while the face is found in the other. They swap together,
    // so the glasses always belong to the picture under them.
    if (live && stream && !busy && video.readyState >= 2 && (fresh || !('requestVideoFrameCallback' in video))) {
      fresh = false; const n = live < 1 ? page : 1 - page, shot = pages[n], from = stream; pens[n].drawImage(video, 0, 0, shot.width, shot.height); if (live < 1) vtex.needsUpdate = true; else { busy = true; tracker.look(shot).then(o => { busy = false; if (stream === from) got = o; }, () => { busy = false; }); }
    }
    if (dirty && spec) { dirty = false; ref.dress(spec, false); }
    // With the camera on, draw when there is a new picture. That leaves the graphics chip free to look at the next one.
    owed += dt; quiet = live >= 1 && m === 1 && !!stream && !news && !grip && ref.falling < 0.03 && owed < 0.25; if (quiet) return;
    ref.render(owed); owed = 0; news = false;
  }
  return { get on() { return on; }, get still() { return m === 1; }, get quiet() { return quiet; }, get live() { return live === 2 && m === 1 && !!stream; }, early: portrait, prefetch: () => void tracker.fetch().catch(() => 0), watch, open, close, layout, update, photo, borrow, ref, tracker, down, move, up, choose, people };
}
