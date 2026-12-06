# ARCHITECTURE — Embroidery Studio

## 1. Storage Model: Folder-First (File System Access API + IndexedDB Index)
- **Primary Source of Truth (Phone Filesystem)**:
  User grants `readwrite` access to a chosen folder (e.g. `Documents/Embroidery/`) via `window.showDirectoryPicker()`.
  Layout per design:
  ```
  <SelectedFolder>/
    JC001/
      design.json
      original-reference.<ext>
      completed-1.<ext>
      completed-2.<ext>
      thumbnail.webp
  ```
- **Fast Index Cache (IndexedDB)**:
  - `handles` store: persists the root `FileSystemDirectoryHandle` across reloads.
  - `designs` store: caches `design.json` metadata for instant search and category filtering without scanning every folder on startup.
  - "Rescan Folder" walks the directory tree to sync external changes (e.g., Syncthing).

## 2. Browser Constraints
- Requires Chrome for Android 132+, Samsung Internet 29+, or Desktop Chromium over HTTPS / `localhost`.
- Unsupported on Firefox Android and iOS Safari (no `showDirectoryPicker`).
- After app restart, Android Chrome requires a one-tap "Reconnect Folder" (`requestPermission({ mode: 'readwrite' })`).

## 3. Image Pipeline & Memory Safety
- Original `File` bytes are streamed straight to `FileSystemWritableFileStream` without re-encoding.
- `thumbnail.webp` is generated separately via `<canvas>` (max 320px).
- Grid views load only `thumbnail.webp` via `IntersectionObserver`; full-res images load only in Design Detail view and `URL.revokeObjectURL()` is called on cleanup.
