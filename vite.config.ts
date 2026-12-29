import { cpSync, mkdirSync } from 'node:fs';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The face tracker runs from this site itself, so its files are copied out of the package.
const tracker = { name: 'tracker-files', buildStart() { mkdirSync('public/tracker', { recursive: true }); for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) cpSync(`node_modules/@mediapipe/tasks-vision/wasm/${f}`, `public/tracker/${f}`); } };
export default defineConfig(({ mode }) => ({ assetsInclude: ['**/*.bin'], build: { target: 'es2022', assetsInlineLimit: mode === 'single' ? 1e8 : 4096 }, plugins: mode === 'single' ? [viteSingleFile()] : [tracker] }));
