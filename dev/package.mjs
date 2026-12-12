// Builds the zip to upload to the Chrome Web Store: dist/gmail-email-timer-<version>.zip
// Run with `npm run package`. Only files the manifest (and the popup page) actually use are
// included, the dev reload code is stripped, and the build fails if any of it slips through.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const isDevFile = (file) => file.startsWith('dev/');

function fail(message) {
  console.error(`Packaging failed: ${message}`);
  process.exit(1);
}

// 1. Manifest without the dev-only background worker and content script.
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
if (manifest.background && isDevFile(manifest.background.service_worker ?? '')) {
  delete manifest.background;
}
for (const script of manifest.content_scripts ?? []) {
  script.js = script.js?.filter((file) => !isDevFile(file));
}

// 2. Files the extension uses: everything the manifest names, plus local scripts,
//    styles and images that the popup page loads.
const files = new Set([
  manifest.action?.default_popup,
  manifest.options_ui?.page,
  manifest.options_page,
  manifest.background?.service_worker,
  ...(manifest.content_scripts ?? []).flatMap((s) => [...(s.js ?? []), ...(s.css ?? [])]),
  ...Object.values(manifest.icons ?? {}),
  ...Object.values(manifest.action?.default_icon ?? {}),
].filter(Boolean));

for (const page of [...files].filter((file) => file.endsWith('.html'))) {
  const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
  for (const [, ref] of html.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/g)) {
    if (/^[a-z]+:/i.test(ref) || ref.startsWith('//') || ref.startsWith('#')) continue; // External URL
    files.add(path.posix.join(path.posix.dirname(page), ref.split(/[?#]/)[0]));
  }
}

// 3. Check every file: exists, is a regular file (not a symlink), stays inside the repo, isn't dev code.
for (const file of files) {
  const fullPath = path.resolve(ROOT, file);
  if (!fullPath.startsWith(ROOT + path.sep)) fail(`${file} is outside the project folder.`);
  if (isDevFile(file)) fail(`${file} is dev-only code and must not be published.`);
  let stat;
  try {
    stat = fs.lstatSync(fullPath);
  } catch {
    fail(`${file} is referenced but doesn't exist.`);
  }
  if (!stat.isFile()) fail(`${file} is not a regular file (symlinks aren't allowed).`);
}

// 4. Copy to a temp folder.
const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'gmail-email-timer-'));
for (const file of files) {
  fs.mkdirSync(path.dirname(path.join(staging, file)), { recursive: true });
  fs.copyFileSync(path.join(ROOT, file), path.join(staging, file));
}
fs.writeFileSync(path.join(staging, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

// 5. Last check: no trace of the dev reloader in anything we're about to ship.
const DEV_MARKERS = ['dev/', '38479', 'gmt-dev', 'dev-config'];
for (const file of ['manifest.json', ...files]) {
  const text = fs.readFileSync(path.join(staging, file), 'utf8');
  const marker = DEV_MARKERS.find((m) => text.includes(m));
  if (marker) fail(`${file} contains "${marker}", which belongs to the dev reloader.`);
}

// 6. Zip it.
fs.mkdirSync(DIST, { recursive: true });
const zipPath = path.join(DIST, `gmail-email-timer-${manifest.version}.zip`);
fs.rmSync(zipPath, { force: true });
execFileSync('zip', ['-r', '-X', '-y', '-q', zipPath, '.'], { cwd: staging });
fs.rmSync(staging, { recursive: true, force: true });

console.log(`Packaged ${['manifest.json', ...[...files].sort()].join(', ')}`);
console.log(`Upload this to the Chrome Web Store: ${path.relative(ROOT, zipPath)}`);
