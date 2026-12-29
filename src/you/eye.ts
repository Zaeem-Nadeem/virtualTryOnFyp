import { FaceLandmarker } from '@mediapipe/tasks-vision';

// The part that looks at a picture. It runs in a worker, so the page never waits for it.

export interface Look { marks: Float32Array; pose: Float32Array; light: Uint8ClampedArray | null; found: boolean }
export type Mode = 'IMAGE' | 'VIDEO';

export class Eye {
  private lm!: FaceLandmarker; private n = 0; private last = 0; private g?: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null; delegate = '';
  async open(wasm: ArrayBuffer, model: ArrayBuffer, loader: string, first: 'GPU' | 'CPU') {
    const url = URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' })), files = { wasmLoaderPath: loader, wasmBinaryPath: url };
    const make = async (delegate: 'GPU' | 'CPU') => { this.lm = await FaceLandmarker.createFromOptions(files as never, { baseOptions: { modelAssetBuffer: new Uint8Array(model.slice(0)), delegate }, runningMode: 'VIDEO', numFaces: 1, outputFacialTransformationMatrixes: true, minFaceDetectionConfidence: 0.5, minTrackingConfidence: 0.5 }); this.delegate = delegate; };
    try { await make(first); } catch (e) { if (first === 'CPU') throw e; await make('CPU'); } URL.revokeObjectURL(url);
  }
  mode(m: Mode) { return this.lm.setOptions({ runningMode: m }); }
  look(img: ImageBitmap | HTMLCanvasElement, mode: Mode, now: number): Look {
    this.last = Math.max(now, this.last + 1); const out = mode === 'VIDEO' ? this.lm.detectForVideo(img, this.last) : this.lm.detect(img), p = out.faceLandmarks[0], M = out.facialTransformationMatrixes[0], marks = new Float32Array(p ? p.length * 3 : 0);
    p?.forEach((q, i) => { marks[i * 3] = q.x; marks[i * 3 + 1] = q.y; marks[i * 3 + 2] = q.z; });
    // Now and then, a very small copy of the picture to read the light in the room from.
    let light: Uint8ClampedArray | null = null; if (mode === 'IMAGE' || this.n++ % 6 === 0) { this.g ??= (typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: 16, height: 16 }) : new OffscreenCanvas(16, 16)).getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D; this.g.drawImage(img, 0, 0, 16, 16); light = this.g.getImageData(0, 0, 16, 16).data; }
    return { marks, pose: new Float32Array(M?.data ?? 16), light, found: !!p && !!M };
  }
}
