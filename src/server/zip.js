// Folder zip download and zip upload (extract). Store-only streaming on the way out,
// fflate unzip on the way in. Every path goes through shouldInclude + resolveSafe.
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { Zip, ZipPassThrough, unzipSync } from 'fflate';
import { IGNORED, isIgnoredName, getVaultRoot, isProtectedPath, resolveSafe } from './paths.js';
import { getActiveVault } from './vault-manager.js';

const num = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
export const LIMITS = {
  maxBytes: num(process.env.PAGEDEX_ZIP_MAX_BYTES, 1024 ** 3),
  maxFiles: num(process.env.PAGEDEX_ZIP_MAX_FILES, 10000),
  maxFileBytes: num(process.env.PAGEDEX_ZIP_MAX_FILE_BYTES, 256 * 1024 ** 2),
  maxDepth: 50
};

const SKIP_NAMES = new Set(['__macosx', '.ds_store', '.git', 'node_modules', 'dist']);
const IGNORED_LOWER = new Set([...IGNORED].map((n) => n.toLowerCase()));

function tokenFiles() {
  const vault = getActiveVault();
  return [vault?.authTokenFile, process.env.PAGEDEX_AUTH_TOKEN_FILE]
    .filter(Boolean)
    .map((p) => path.resolve(p));
}

// One rule for what may be zipped or written: relative path, any depth.
export function shouldInclude(rel) {
  const clean = String(rel || '').replace(/^\/+/, '');
  if (isProtectedPath(clean)) return false;
  for (const raw of clean.split('/')) {
    const seg = raw.toLowerCase();
    if (!seg) continue;
    if (IGNORED_LOWER.has(seg) || SKIP_NAMES.has(seg)) return false;
    if (isIgnoredName(raw)) return false;
    if (seg === '.env' || seg.startsWith('.env.')) return false;
  }
  const full = path.resolve(getVaultRoot(), clean).toLowerCase();
  return !tokenFiles().some((t) => t.toLowerCase() === full);
}

export class ZipError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// Walk a folder (lstat, never follow symlinks). Returns entries and totals.
export function collectFolder(relDir) {
  const clean = String(relDir || '').replace(/^\/+|\/+$/g, '');
  if (clean && !shouldInclude(clean)) throw new ZipError('Protected path', 403);
  const base = resolveSafe(clean);
  if (!base) throw new ZipError('Invalid path', 400);
  if (!parentsOk(getVaultRoot(), base)) throw new ZipError('Invalid path', 400);
  let st;
  try {
    st = fs.lstatSync(base);
  } catch {
    throw new ZipError('Not found', 404);
  }
  if (!st.isDirectory()) throw new ZipError('Not a folder', 400);

  const entries = [];
  let total = 0;
  let files = 0;
  const walk = (abs, rel, depth) => {
    if (depth > LIMITS.maxDepth) throw new ZipError('Folder too deep', 413);
    let names;
    try {
      names = fs.readdirSync(abs);
    } catch {
      return;
    }
    let added = 0;
    for (const name of names.sort()) {
      const childRel = rel ? `${rel}/${name}` : name;
      if (!shouldInclude(clean ? `${clean}/${childRel}` : childRel)) continue;
      const childAbs = path.join(abs, name);
      let s;
      try {
        s = fs.lstatSync(childAbs);
      } catch {
        continue;
      }
      if (s.isSymbolicLink()) continue;
      if (s.isDirectory()) {
        added++;
        walk(childAbs, childRel, depth + 1);
      } else if (s.isFile()) {
        added++;
        if (++files > LIMITS.maxFiles) throw new ZipError('Too many files', 413);
        if (s.size > LIMITS.maxFileBytes) throw new ZipError(`File too large: ${childRel}`, 413);
        total += s.size;
        if (total > LIMITS.maxBytes) throw new ZipError('Folder too large', 413);
        entries.push({ name: childRel, abs: childAbs, size: s.size, mtime: s.mtime });
      }
    }
    if (added === 0 && rel) entries.push({ name: `${rel}/`, dir: true, mtime: new Date() });
  };
  walk(base, '', 0);
  const top = clean ? path.basename(clean) : 'vault';
  for (const e of entries) e.name = `${top}/${e.name}`;
  if (entries.length === 0) entries.push({ name: `${top}/`, dir: true, mtime: new Date() });
  return { entries, total, base: top };
}

let active = 0;
const MAX_CONCURRENT = 2;

// Stream the entries as a store-only zip. Reads happen lazily, no temp files.
export function streamZip(entries) {
  if (active >= MAX_CONCURRENT) throw new ZipError('Too many downloads in progress', 429);
  active++;
  let released = false;
  const release = () => {
    if (!released) {
      released = true;
      active--;
    }
  };
  let cancelled = false;
  let wake = null;
  return new ReadableStream({
    pull() {
      if (wake) wake();
    },
    async start(controller) {
      const zip = new Zip((err, chunk, final) => {
        if (cancelled) return;
        if (err) {
          controller.error(err);
          release();
          return;
        }
        controller.enqueue(chunk);
        if (final) {
          controller.close();
          release();
        }
      });
      try {
        for (const e of entries) {
          if (cancelled) break;
          const f = new ZipPassThrough(e.name);
          f.mtime = e.mtime;
          zip.add(f);
          if (e.dir) {
            f.push(new Uint8Array(0), true);
            continue;
          }
          try {
            for await (const chunk of fs.createReadStream(e.abs)) {
              if (cancelled) break;
              f.push(chunk, false);
              // Crude backpressure: let the consumer drain before reading more.
              while (!cancelled && controller.desiredSize !== null && controller.desiredSize <= 0) {
                await new Promise((r) => {
                  wake = r;
                });
              }
            }
            f.push(new Uint8Array(0), true);
          } catch {
            // File vanished or unreadable mid-stream: end the entry as-is.
            f.push(new Uint8Array(0), true);
          }
        }
        if (!cancelled) zip.end();
      } catch (err) {
        controller.error(err);
        release();
      }
    },
    cancel() {
      cancelled = true;
      release();
      if (wake) wake();
    }
  }, { highWaterMark: 8 });
}

export function zipDisposition(baseName) {
  const name = `${String(baseName || 'vault').normalize('NFC')}.zip`.replace(/[\x00-\x1f\x7f]/g, '');
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

// Walk up from file to root: every existing parent must be a real directory.
function parentsOk(root, full) {
  let dir = path.dirname(full);
  while (dir.startsWith(root) && dir !== root) {
    let s = null;
    try {
      s = fs.lstatSync(dir);
    } catch {}
    if (s && (!s.isDirectory() || s.isSymbolicLink())) return false;
    dir = path.dirname(dir);
  }
  return true;
}

// Extract a zip buffer into targetDir. Overwrites same-name files, never deletes.
export async function extractZip(buffer, targetDir, onEvent) {
  const root = getVaultRoot();
  const target = String(targetDir || '').replace(/^\/+|\/+$/g, '');
  if (target && !shouldInclude(target)) throw new ZipError('Protected path', 403);
  const targetAbs = resolveSafe(target);
  if (!targetAbs) throw new ZipError('Invalid path', 400);
  if (fs.existsSync(targetAbs) && !fs.statSync(targetAbs).isDirectory()) {
    throw new ZipError('Target is not a folder', 400);
  }
  if (!parentsOk(root, path.join(targetAbs, 'x'))) throw new ZipError('Invalid path', 400);

  let total = 0;
  let count = 0;
  let files;
  try {
    files = unzipSync(new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.length), {
      filter(info) {
        if (info.name.endsWith('/')) return false;
        if (++count > LIMITS.maxFiles) throw new ZipError('Too many files in zip', 413);
        if (info.originalSize > LIMITS.maxFileBytes) throw new ZipError(`File too large: ${info.name}`, 413);
        total += info.originalSize;
        if (total > LIMITS.maxBytes) throw new ZipError('Zip too large when extracted', 413);
        return true;
      }
    });
  } catch (err) {
    if (err instanceof ZipError) throw err;
    throw new ZipError('Invalid zip file', 400);
  }

  onEvent?.({ type: 'start', total: Object.keys(files).length });
  // Normalize names, then strip a single top-level folder that matches the target.
  const items = [];
  const skipped = [];
  const skip = (p, reason) => {
    skipped.push({ path: p, reason });
    onEvent?.({ type: 'file', status: 'skipped', path: p, reason });
  };
  for (const [rawName, data] of Object.entries(files)) {
    const name = rawName.replace(/\\/g, '/').replace(/^\/+/, '').normalize('NFC');
    const segs = name.split('/');
    if (segs.some((s) => s === '..' || s === '.' || s === '')) {
      skip(rawName, 'unsafe path');
      continue;
    }
    items.push({ segs, data, rawName });
  }
  const topName = target ? path.basename(target) : 'vault';
  const nested = items.filter((i) => i.segs.length > 1);
  if (items.length && nested.length === items.length && items.every((i) => i.segs[0] === topName)) {
    for (const i of items) i.segs.shift();
  }

  const written = [];
  const seen = new Map();
  for (const { segs, data, rawName } of items) {
    if (onEvent) await new Promise((r) => setImmediate(r));
    const rel = (target ? `${target}/` : '') + segs.join('/');
    if (!shouldInclude(rel)) {
      skip(rawName, 'protected');
      continue;
    }
    const full = resolveSafe(rel);
    if (!full || full === root) {
      skip(rawName, 'unsafe path');
      continue;
    }
    const key = rel.toLowerCase();
    if (seen.has(key) && seen.get(key) !== rel) {
      skip(rawName, 'case collision');
      continue;
    }
    seen.set(key, rel);
    try {
      if (!parentsOk(root, full)) {
        skip(rawName, 'parent is a file or link');
        continue;
      }
      let st = null;
      try {
        st = fs.lstatSync(full);
      } catch {}
      if (st && (st.isDirectory() || st.isSymbolicLink())) {
        skip(rawName, 'destination is a folder or link');
        continue;
      }
      fs.mkdirSync(path.dirname(full), { recursive: true });
      const lowerName = path.basename(full).toLowerCase();
      const clash = fs
        .readdirSync(path.dirname(full))
        .some((n) => n.toLowerCase() === lowerName && n !== path.basename(full));
      if (clash) {
        skip(rawName, 'case collision with existing file');
        continue;
      }
      const tmp = `${full}.pagedex-tmp-${randomBytes(6).toString('hex')}`;
      try {
        fs.writeFileSync(tmp, data, { flag: 'wx' });
        fs.renameSync(tmp, full);
      } catch (err) {
        try {
          fs.unlinkSync(tmp);
        } catch {}
        throw err;
      }
      written.push(rel);
      onEvent?.({ type: 'file', status: 'written', path: rel });
    } catch {
      skip(rawName, 'write failed');
    }
  }
  return { written, skipped };
}
