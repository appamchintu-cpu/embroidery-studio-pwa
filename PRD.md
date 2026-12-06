# PRD — Embroidery Studio (Local-First PWA)

## 1. Objective
Mobile-first PWA for an embroidery shop to organize, search, view, upload, and share embroidery designs and original photographs directly from the phone's local filesystem.

## 2. Core Prototype Scope (Current)
1. **Uploading**
   - Unique design code (e.g. `JC001`), optional design name, 1-2 categories, optional notes.
   - Supplier/reference photo + multiple completed embroidery photos.
   - Two import methods: Mobile camera (`capture="environment"`) and gallery/file picker (`multiple`).
   - First photo becomes `thumbnail.webp` (~320px). Original image files are written untouched (zero compression).
2. **Viewing**
   - Browse all designs in a fast, lazy-loaded thumbnail grid.
   - Search by design code, filter by category.
   - Open individual design detail page: view full-res reference & completed photos on demand, metadata, notes, timestamps.
   - Edit metadata/add photos or delete a design (with confirmation).

## 3. Future Scope (Deferred)
- My Work & Social Uploads sections
- Customer Catalog share-with-shop flow (Web Share API / inquiry copy)
- ZIP-based export/import backups
- Multi-device Syncthing verification on physical phones
