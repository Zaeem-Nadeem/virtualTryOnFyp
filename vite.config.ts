import { cpSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The face tracker runs from this site itself, so its files are copied out of the package.
// The version is in the path, so browsers can keep the files for a long time.
const pkg = 'node_modules/@mediapipe/tasks-vision', dir = `tracker/${JSON.parse(readFileSync(`${pkg}/package.json`, 'utf8')).version}`;
const tracker = { name: 'tracker-files', buildStart() { mkdirSync(`public/${dir}`, { recursive: true }); for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) cpSync(`${pkg}/wasm/${f}`, `public/${dir}/${f}`); } };
const define = { __TRACKER_DIR__: JSON.stringify(dir), __TRACKER_BYTES__: statSync(`${pkg}/wasm/vision_wasm_internal.wasm`).size + statSync('public/models/face_landmarker.task').size };
export default defineConfig(({ mode }) => ({ define, worker: { format: 'iife' as const }, assetsInclude: ['**/*.bin'], build: { target: 'es2022', assetsInlineLimit: mode === 'single' ? 1e8 : 4096 }, plugins: mode === 'single' ? [viteSingleFile()] : [tracker] }));
