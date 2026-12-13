import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcWasm = path.join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const destWasm = path.join(root, 'public', 'mediapipe', 'wasm');

if (fs.existsSync(srcWasm)) {
  fs.mkdirSync(destWasm, { recursive: true });
  fs.cpSync(srcWasm, destWasm, { recursive: true, force: true });
}
