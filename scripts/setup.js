// One-time setup: downloads the offline speech models (about 40 MB each) and repacks them
// in the format the in-browser speech engine reads. After this, no internet is needed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import AdmZip from 'adm-zip';
import * as tar from 'tar';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const modelsDir = path.join(root, 'models');

const MODELS = [
  { id: 'en-in', label: 'English (Indian)', url: 'https://alphacephei.com/vosk/models/vosk-model-small-en-in-0.4.zip' },
  { id: 'en-us', label: 'English (US)', url: 'https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip' },
];

async function install(model) {
  const out = path.join(modelsDir, `${model.id}.tar.gz`);
  if (fs.existsSync(out)) return console.log(`  ${model.label}: already installed`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sales-helper-'));
  try {
    console.log(`  ${model.label}: downloading...`);
    const zipPath = path.join(tmp, 'model.zip');
    const res = await fetch(model.url);
    if (!res.ok) throw new Error(`download failed (${res.status})`);
    await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(zipPath));
    console.log(`  ${model.label}: unpacking...`);
    new AdmZip(zipPath).extractAllTo(tmp, true);
    const folder = fs.readdirSync(tmp).find((f) => fs.statSync(path.join(tmp, f)).isDirectory());
    if (!folder) throw new Error('the downloaded archive has no model folder');
    fs.renameSync(path.join(tmp, folder), path.join(tmp, 'model'));
    await tar.create({ gzip: true, cwd: tmp, file: `${out}.part` }, ['model']);
    fs.renameSync(`${out}.part`, out);
    console.log(`  ${model.label}: ready`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

fs.mkdirSync(modelsDir, { recursive: true });
console.log('Setting up offline speech recognition (one time):');
let failed = 0;
for (const model of MODELS) {
  try { await install(model); } catch (err) { failed++; console.error(`  ${model.label}: ${err.message}`); }
}
const have = fs.readdirSync(modelsDir).filter((f) => f.endsWith('.tar.gz'));
if (!have.length) {
  console.error('\nNo speech model could be downloaded. Check your internet connection and run this again.');
  process.exit(1);
}
if (failed) console.log('\nOne model could not be downloaded; the app will use the other.');
console.log('Done. You can now go offline.');
