import { Eye } from './eye';

const eye = new Eye(), w = self as unknown as { import?: (u: string) => Promise<void>; onmessage: unknown; postMessage(m: unknown, t?: Transferable[]): void };
if (import.meta.env.DEV) w.import = async u => { (0, eval)(await (await fetch(u)).text()); }; // the dev server only makes module workers
w.onmessage = async (e: MessageEvent) => {
  const { id, job, a } = e.data; try {
    if (job === 'open') { await eye.open(...(a as Parameters<Eye['open']>)); w.postMessage({ id, ok: eye.delegate }); }
    else if (job === 'mode') { await eye.mode(a[0]); w.postMessage({ id, ok: 1 }); }
    else { const t = performance.now(), ok = eye.look(a[0], a[1], a[2]), ms = performance.now() - t; (a[0] as ImageBitmap).close(); w.postMessage({ id, ok, ms }, [ok.marks.buffer, ok.pose.buffer]); }
  } catch (x) { w.postMessage({ id, no: String(x) }); }
};
