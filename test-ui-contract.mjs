import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('.', import.meta.url);
const [html, app, css] = await Promise.all([
  readFile(new URL('index.html', root), 'utf8'),
  readFile(new URL('js/app.js', root), 'utf8'),
  readFile(new URL('styles.css', root), 'utf8')
]);

assert.match(html, /id="btn-settings"/);
assert.match(html, /id="view-settings"/);
assert.match(html, /id="connect-dialog"/);
assert.match(html, /id="btn-connect-now"/);
assert.match(html, /<script type="module" src="\.\/js\/app\.js\?v=23"><\/script>/);
assert.match(await readFile(new URL('sw.js', root), 'utf8'), /embroidery-studio-v23/);
assert.doesNotMatch(html, /id="nav-social"|id="nav-catalog"|id="btn-select-mode"|id="btn-exit-customer"|id="btn-folder"|id="btn-backup"/);
assert.doesNotMatch(app, /socialPosted|socialFilter|navSocial|navCatalog|btnSelectMode|btnExitCustomer|btnFolder|btnBackup/);
assert.match(html, /id="btn-rescan"[\s\S]*id="btn-export-all"/);
assert.match(app, /function promptToConnectFolder\(\)/);
assert.match(app, /btnConnectNow\.onclick = async \(\) => \{ els\.connectDialog\.close\(\); await handleConnectFolder\(\); \}/);
assert.doesNotMatch(app, /confirm\('Connect your embroidery folder/);
assert.match(app, /function openPhotoViewer\(src, alt\)/);
assert.match(app, /image\/jpeg', 1\.0/);
assert.match(css, /\.photo-viewer/);
assert.match(css, /\.full-photo-card \{[\s\S]*cursor: zoom-in/);
assert.match(html, /id="btn-photo-zoom-out"/);
assert.match(html, /id="btn-photo-zoom-in"/);
assert.match(html, /id="nav-all"[\s\S]*<svg/);
assert.match(app, /function setPhotoZoom\(zoom\)/);
assert.match(app, /Math\.max\(1, zoom\)/);
assert.match(app, /setPhotoZoom\(1\); els\.photoViewer\.showModal\(\);/);
assert.match(css, /max-width: 100%;[\s\S]*max-height: 100%;/);
assert.match(app, /btnPhotoZoomIn\.onclick = \(\) => setPhotoZoom\(state\.photoZoom \+ 0\.25\)/);

console.log('UI contract passed');
