export function isFileSystemAccessSupported() {
  return typeof window.showDirectoryPicker === 'function' && window.isSecureContext;
}

export async function pickRootFolder() {
  return window.showDirectoryPicker({
    id: 'embroidery-studio-root',
    mode: 'readwrite'
  });
}

export async function verifyPermission(handle, askUser = false) {
  if (!handle) return false;
  const opts = { mode: 'readwrite' };
  if ((await handle.queryPermission(opts)) === 'granted') {
    return true;
  }
  if (askUser && (await handle.requestPermission(opts)) === 'granted') {
    return true;
  }
  return false;
}

export function sanitizeCode(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\.{2,}/g, '-');
}

function getExtension(file) {
  const name = file?.name || '';
  const dot = name.lastIndexOf('.');
  if (dot > 0 && dot < name.length - 1) {
    return name.slice(dot).toLowerCase();
  }
  const map = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/heic': '.heic',
    'image/heif': '.heif'
  };
  return map[file?.type] || '.jpg';
}

async function writeFileExact(dirHandle, filename, blobOrFile) {
  if (!filename) throw new Error('Filename cannot be empty.');
  const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  try {
    await writable.write(blobOrFile);
    await writable.close();
  } catch (err) {
    await writable.abort().catch(() => {});
    throw err;
  }
}

export async function generateThumbnailBlob(file, maxSize = 320) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return null;
  }

  try {
    const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0, width, height);

    const webp = await new Promise((resolve) =>
      canvas.toBlob(resolve, 'image/webp', 0.8)
    );
    if (webp) return { blob: webp, ext: '.webp' };

    const jpeg = await new Promise((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.82)
    );
    return jpeg ? { blob: jpeg, ext: '.jpg' } : null;
  } finally {
    bitmap.close();
  }
}

export async function saveDesignToFolder(rootHandle, {
  code,
  name,
  categories,
  notes,
  refFile,
  compFiles,
  existingRecord = null,
  removeCompNames = []
}) {
  const cleanCode = sanitizeCode(code);
  if (!cleanCode) throw new Error('Design code is required.');

  const designDir = await rootHandle.getDirectoryHandle(cleanCode, { create: true });
  const now = new Date().toISOString();

  let referenceFile = existingRecord?.referenceFile || null;
  let completedFiles = [...(existingRecord?.completedFiles || [])];

  // Explicit deletions requested by user during edit
  for (const fname of removeCompNames) {
    await designDir.removeEntry(fname).catch(() => {});
    completedFiles = completedFiles.filter((f) => f !== fname);
  }

  // Write untouched original reference photo
  let thumbSourceFile = null;
  if (refFile) {
    if (referenceFile && referenceFile !== `original-reference${getExtension(refFile)}`) {
      await designDir.removeEntry(referenceFile).catch(() => {});
    }
    referenceFile = `original-reference${getExtension(refFile)}`;
    await writeFileExact(designDir, referenceFile, refFile);
    thumbSourceFile = refFile;
  }

  // Append untouched completed photos
  if (compFiles && compFiles.length > 0) {
    let nextIndex = 1;
    for (const existing of completedFiles) {
      const m = existing.match(/^completed-(\d+)\./);
      if (m) nextIndex = Math.max(nextIndex, Number(m[1]) + 1);
    }

    for (const file of compFiles) {
      const fname = `completed-${nextIndex}${getExtension(file)}`;
      await writeFileExact(designDir, fname, file);
      completedFiles.push(fname);
      if (!thumbSourceFile && !referenceFile) {
        thumbSourceFile = file;
      }
      nextIndex += 1;
    }
  }

  // Generate thumbnail from first photo if new photo was added or no thumbnail exists
  let thumbnailFile = existingRecord?.thumbnailFile || null;
  if (!thumbSourceFile && !thumbnailFile) {
    const firstExisting = referenceFile || completedFiles[0];
    if (firstExisting) {
      try {
        const fh = await designDir.getFileHandle(firstExisting);
        thumbSourceFile = await fh.getFile();
      } catch {
        thumbSourceFile = null;
      }
    }
  }

  if (thumbSourceFile) {
    const thumb = await generateThumbnailBlob(thumbSourceFile);
    if (thumb) {
      thumbnailFile = `thumbnail${thumb.ext}`;
      await writeFileExact(designDir, thumbnailFile, thumb.blob);
    }
  }

  const record = {
    code: cleanCode,
    name: (name || '').trim(),
    categories: categories.filter(Boolean).slice(0, 2),
    notes: (notes || '').trim(),
    referenceFile,
    completedFiles,
    thumbnailFile,
    socialPosted: Boolean(existingRecord?.socialPosted),
    socialPostedAt: existingRecord?.socialPostedAt || null,
    createdAt: existingRecord?.createdAt || now,
    updatedAt: now
  };

  await writeFileExact(
    designDir,
    'design.json',
    new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' })
  );

  return record;
}

export async function updateDesignMetadata(rootHandle, record) {
  const designDir = await rootHandle.getDirectoryHandle(record.code, { create: false });
  const updated = {
    ...record,
    updatedAt: new Date().toISOString()
  };
  await writeFileExact(
    designDir,
    'design.json',
    new Blob([JSON.stringify(updated, null, 2)], { type: 'application/json' })
  );
  return updated;
}

export async function collectDesignZipEntries(rootHandle, record) {
  const entries = [];
  const dir = await rootHandle.getDirectoryHandle(record.code);
  const filesToPack = [
    'design.json',
    record.referenceFile,
    ...(record.completedFiles || []),
    record.thumbnailFile
  ].filter(Boolean);

  const seen = new Set();
  for (const fname of filesToPack) {
    if (seen.has(fname)) continue;
    seen.add(fname);
    try {
      const fh = await dir.getFileHandle(fname);
      const file = await fh.getFile();
      entries.push({ path: `Embroidery/${record.code}/${fname}`, blob: file });
    } catch {
      // Skip missing optional file
    }
  }
  return entries;
}

export async function importZipEntriesToFolder(rootHandle, zipFiles, existingCodesSet, overwriteExisting) {
  // Group files by design folder: supports "Embroidery/<CODE>/<file>" or "<CODE>/<file>"
  const groups = new Map();
  for (const f of zipFiles) {
    const parts = f.path.replace(/^\/+/, '').split('/').filter(Boolean);
    if (parts.length < 2) continue;
    const fname = parts[parts.length - 1];
    const codeRaw = parts[parts.length - 2];
    const code = sanitizeCode(codeRaw);
    if (!code || !fname) continue;
    if (!groups.has(code)) groups.set(code, []);
    groups.get(code).push({ fname, bytes: f.bytes });
  }

  const imported = [];
  const skipped = [];

  for (const [code, items] of groups.entries()) {
    const metaEntry = items.find((i) => i.fname === 'design.json');
    if (!metaEntry) {
      skipped.push(`${code} (missing design.json)`);
      continue;
    }

    let meta;
    try {
      meta = JSON.parse(new TextDecoder().decode(metaEntry.bytes));
      if (!meta || typeof meta !== 'object' || !meta.code) throw new Error('Invalid metadata');
    } catch {
      skipped.push(`${code} (invalid design.json)`);
      continue;
    }

    const cleanCode = sanitizeCode(meta.code) || code;
    if (existingCodesSet.has(cleanCode) && !overwriteExisting) {
      skipped.push(`${cleanCode} (already exists)`);
      continue;
    }

    const designDir = await rootHandle.getDirectoryHandle(cleanCode, { create: true });
    for (const item of items) {
      if (item.fname.includes('..') || item.fname.includes('/')) continue;
      await writeFileExact(designDir, item.fname, new Blob([item.bytes]));
    }

    meta.code = cleanCode;
    await writeFileExact(
      designDir,
      'design.json',
      new Blob([JSON.stringify(meta, null, 2)], { type: 'application/json' })
    );
    imported.push(meta);
  }

  return { imported, skipped };
}

export async function readDesignFile(rootHandle, code, filename) {
  if (!rootHandle || !code || !filename) return null;
  try {
    const dir = await rootHandle.getDirectoryHandle(code);
    const fh = await dir.getFileHandle(filename);
    return await fh.getFile();
  } catch {
    return null;
  }
}

export async function deleteDesignFolder(rootHandle, code) {
  await rootHandle.removeEntry(code, { recursive: true });
}

export async function scanRootFolder(rootHandle) {
  const records = [];
  const skipped = [];
  for await (const [name, handle] of rootHandle.entries()) {
    if (handle.kind !== 'directory') continue;
    let jsonHandle;
    try {
      jsonHandle = await handle.getFileHandle('design.json');
    } catch {
      continue; // Not a design folder
    }
    try {
      const file = await jsonHandle.getFile();
      const data = JSON.parse(await file.text());
      if (data && data.code) {
        records.push(data);
      } else {
        skipped.push(name);
      }
    } catch {
      skipped.push(name);
    }
  }
  records.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  records.skippedFolders = skipped;
  return records;
}
