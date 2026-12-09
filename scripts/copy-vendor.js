// Copies the Three.js browser build into public/vendor/three so Firebase Hosting can serve it.
// (Locally, the Express server serves it straight from node_modules.) Runs before every hosting deploy.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const from = path.join(root, 'node_modules', 'three', 'build');
const to = path.join(root, 'public', 'vendor', 'three');
fs.mkdirSync(to, { recursive: true });
for (const f of ['three.module.js', 'three.core.js']) fs.copyFileSync(path.join(from, f), path.join(to, f));
console.log('Copied Three.js into public/vendor/three');
