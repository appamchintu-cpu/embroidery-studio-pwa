# TRACKER — Embroidery Studio

## Prototype Milestone (Uploading + Viewing, Folder-First)
- [x] Project docs created (PRD, ARCHITECTURE, DESIGN, CONTEXT, RULES, TRACKER)
- [x] App shell, manifest, and Service Worker (`index.html`, `styles.css`, `manifest.json`, `sw.js`)
- [x] Folder-First filesystem + IndexedDB index (`js/db.js`, `js/fs.js`)
- [x] Uploading flow: Camera + Gallery, untouched originals + `thumbnail.webp` (`js/app.js`)
- [x] Viewing flow: Lazy thumbnail grid, search by code, category filter, Design Detail, Edit/Delete (`js/app.js`)
- [x] Thumbnail IntersectionObserver fix (observe `.thumb-wrap` instead of hidden `<img>`)

## Full Feature Set
- [x] Customer Catalog mode & Web Share API / clipboard sharing (`Catalog` tab + `Share with Shop`)
- [x] My Work section (designs with completed photos)
- [x] Social Uploads section (`Ready to Post` / `Posted` toggle + `socialPosted` in `design.json`)
- [x] ZIP Backup & Restore (`js/zip.js`: uncompressed STORE export + validated import with overwrite prompt)
- [x] Android PWA PNG icons (`icons/icon-192.png`, `icons/icon-512.png`)
- [ ] Physical Android device & Syncthing multi-device sync testing (requires 2 physical phones)
