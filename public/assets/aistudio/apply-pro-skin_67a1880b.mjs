// Usage (from repo root): node apply-pro-skin.mjs
// Copies proSkins.css + ProSkinToggle.tsx into src/pro and wires them into ScalpingDZProPage.tsx.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
fs.copyFileSync(path.join(here, 'proSkins.css'), 'src/pro/styles/proSkins.css');
fs.copyFileSync(path.join(here, 'ProSkinToggle.tsx'), 'src/pro/components/ProSkinToggle.tsx');
const file = 'src/pro/components/ScalpingDZProPage.tsx';
let s = fs.readFileSync(file, 'utf8');
if (s.includes('ProSkinToggle')) { console.log('already applied'); process.exit(0); }
const edits = [
  ["import { ProVisualAnalytics } from './ProVisualAnalytics.tsx';",
   "import { ProVisualAnalytics } from './ProVisualAnalytics.tsx';\nimport { ProSkinToggle } from './ProSkinToggle.tsx';\nimport '../styles/proSkins.css';"],
  ['<label className="relative hidden md:block">',
   '<ProSkinToggle ar={ar} />\n\n            <label className="relative hidden md:block">'],
];
for (const [from, to] of edits) {
  const n = s.split(from).length - 1;
  if (n !== 1) { console.error(`anchor matched ${n} times (expected 1): ${from}`); process.exit(1); }
  s = s.replace(from, to);
}
fs.writeFileSync(file, s);
console.log('applied');
