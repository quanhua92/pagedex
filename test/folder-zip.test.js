import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { unzipSync, zipSync, strToU8 } from 'fflate';

const SERVER_ENTRY = path.resolve(import.meta.dirname, '../src/server/index.js');

async function startServer(vaultDir, extraEnv = {}) {
  const proc = spawn('node', ['--no-warnings', SERVER_ENTRY], {
    env: {
      ...process.env,
      VAULT_ROOT: vaultDir,
      HOST: '127.0.0.1',
      PORT: '0',
      PAGEDEX_INDEX_PATH: `${vaultDir}.db`,
      ...extraEnv
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const port = await new Promise((resolve, reject) => {
    let out = '';
    let err = '';
    const timer = setTimeout(() => reject(new Error(`start timeout: ${err}`)), 8000);
    proc.stdout.on('data', (d) => {
      out += d.toString();
      const m = out.match(/Pagedex listening on http:\/\/[^:\s]+:(\d+)/);
      if (m) {
        clearTimeout(timer);
        resolve(Number(m[1]));
      }
    });
    proc.stderr.on('data', (d) => {
      err += d.toString();
    });
    proc.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`exited ${code}: ${err || out}`));
    });
  });
  return { proc, baseUrl: `http://127.0.0.1:${port}` };
}

function tmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function write(root, rel, content) {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content);
}

async function download(baseUrl, p) {
  return fetch(`${baseUrl}/api/v1/folder-zip?path=${encodeURIComponent(p)}`);
}

async function upload(baseUrl, dir, zipBytes) {
  const form = new FormData();
  form.set('dir', dir);
  form.set('file', new Blob([zipBytes], { type: 'application/zip' }), 'x.zip');
  return fetch(`${baseUrl}/api/v1/folder-zip/upload`, { method: 'POST', body: form });
}

function listFiles(root, rel = '') {
  const out = {};
  for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) Object.assign(out, listFiles(root, r));
    else out[r] = fs.readFileSync(path.join(root, r), 'utf8');
  }
  return out;
}

let vault;
let server;

test.before(async () => {
  vault = tmpDir('pagedex-zip-');
  write(vault, 'proj/readme.md', '# hi\n');
  write(vault, 'proj/a/b/c/d/deep.txt', 'deep');
  write(vault, 'proj/a/b/c/mid.txt', 'mid');
  write(vault, 'proj/a/top.txt', 'top');
  fs.mkdirSync(path.join(vault, 'proj/a/empty/inner'), { recursive: true });
  write(vault, 'proj/.git/config', 'secret');
  write(vault, 'proj/.env', 'KEY=1');
  write(vault, 'proj/.env.local', 'KEY=2');
  write(vault, 'proj/node_modules/x/index.js', 'x');
  const outside = tmpDir('pagedex-zip-outside-');
  write(outside, 'outside.txt', 'OUTSIDE');
  fs.symlinkSync(path.join(outside, 'outside.txt'), path.join(vault, 'proj/link.txt'));
  fs.mkdirSync(path.join(vault, '日本語'));
  write(vault, '日本語/a.md', 'x');
  fs.mkdirSync(path.join(vault, 'dest'));
  server = await startServer(vault);
});

test.after(() => {
  server?.proc.kill();
});

test('download returns zip headers and PK signature', async () => {
  const res = await download(server.baseUrl, 'proj');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/zip');
  assert.match(res.headers.get('content-disposition'), /attachment/);
  assert.match(res.headers.get('content-disposition'), /proj/);
  const buf = new Uint8Array(await res.arrayBuffer());
  assert.equal(buf[0], 0x50);
  assert.equal(buf[1], 0x4b);
});

test('download excludes protected paths and symlinks', async () => {
  const res = await download(server.baseUrl, 'proj');
  const names = Object.keys(unzipSync(new Uint8Array(await res.arrayBuffer())));
  assert.ok(names.some((n) => n.endsWith('readme.md')));
  for (const n of names) {
    assert.doesNotMatch(n, /\.git(\/|$)/);
    assert.doesNotMatch(n, /\.env/);
    assert.doesNotMatch(n, /node_modules/);
    assert.doesNotMatch(n, /link\.txt/);
  }
  for (const data of Object.values(unzipSync(new Uint8Array(await (await download(server.baseUrl, 'proj')).arrayBuffer())))) {
    assert.notEqual(Buffer.from(data).toString(), 'OUTSIDE');
  }
});

test('empty nested folder gets a directory entry', async () => {
  const res = await download(server.baseUrl, 'proj');
  const names = Object.keys(unzipSync(new Uint8Array(await res.arrayBuffer())));
  assert.ok(names.some((n) => /a\/empty\/inner\/$/.test(n)), `names: ${names.join(', ')}`);
});

test('nested round trip: download then upload into same folder is identical with no nesting', async () => {
  const before = listFiles(path.join(vault, 'proj'));
  const res = await download(server.baseUrl, 'proj');
  const bytes = new Uint8Array(await res.arrayBuffer());
  const up = await upload(server.baseUrl, 'proj', bytes);
  assert.equal(up.status, 200);
  assert.deepEqual(listFiles(path.join(vault, 'proj')), before);
  assert.ok(!fs.existsSync(path.join(vault, 'proj/proj')));
});

test('download zip has one top folder; uploading into a different folder keeps it', async () => {
  const res = await download(server.baseUrl, 'proj');
  const bytes = new Uint8Array(await res.arrayBuffer());
  const names = Object.keys(unzipSync(bytes));
  assert.ok(names.every((n) => n.startsWith('proj/')));
  const up = await upload(server.baseUrl, 'dest', bytes);
  assert.equal(up.status, 200);
  assert.ok(fs.existsSync(path.join(vault, 'dest/proj/readme.md')));
});

test('download rejects traversal, missing and non-folder paths', async () => {
  assert.ok([400, 403, 404].includes((await download(server.baseUrl, '../x')).status));
  assert.notEqual((await download(server.baseUrl, '../x')).status, 200);
  assert.equal((await download(server.baseUrl, 'nope')).status, 404);
  assert.equal((await download(server.baseUrl, 'proj/readme.md')).status, 400);
});

test('upload skips zip-slip entries', async () => {
  const bytes = zipSync({ '../evil.txt': strToU8('evil'), 'ok.txt': strToU8('ok') }, { level: 0 });
  const target = path.join(vault, 'slip');
  fs.mkdirSync(target);
  const up = await upload(server.baseUrl, 'slip', bytes);
  assert.equal(up.status, 200);
  assert.equal(fs.readFileSync(path.join(target, 'ok.txt'), 'utf8'), 'ok');
  assert.ok(!fs.existsSync(path.join(vault, 'evil.txt')));
  assert.ok(!fs.existsSync(path.join(path.dirname(vault), 'evil.txt')));
});

test('upload zip without directory entries extracts', async () => {
  fs.mkdirSync(path.join(vault, 'nodirs'));
  const bytes = zipSync({ 'p/q/r.txt': strToU8('r'), 's.txt': strToU8('s') });
  const up = await upload(server.baseUrl, 'nodirs', bytes);
  assert.equal(up.status, 200);
  assert.equal(fs.readFileSync(path.join(vault, 'nodirs/p/q/r.txt'), 'utf8'), 'r');
  assert.equal(fs.readFileSync(path.join(vault, 'nodirs/s.txt'), 'utf8'), 's');
});

test('upload overwrites but never deletes existing files', async () => {
  write(vault, 'keep/extra.txt', 'extra');
  write(vault, 'keep/same.txt', 'old');
  const bytes = zipSync({ 'same.txt': strToU8('new') });
  const up = await upload(server.baseUrl, 'keep', bytes);
  assert.equal(up.status, 200);
  assert.equal(fs.readFileSync(path.join(vault, 'keep/extra.txt'), 'utf8'), 'extra');
  assert.equal(fs.readFileSync(path.join(vault, 'keep/same.txt'), 'utf8'), 'new');
});

test('unicode folder name sends Content-Disposition filename*', async () => {
  const res = await download(server.baseUrl, '日本語');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-disposition'), /filename\*=/i);
});

test('upload is rejected in read-only mode', async () => {
  const roVault = tmpDir('pagedex-zip-ro-');
  fs.mkdirSync(path.join(roVault, 'd'));
  const ro = await startServer(roVault, { PAGEDEX_READ_ONLY: '1' });
  try {
    const up = await upload(ro.baseUrl, 'd', zipSync({ 'a.txt': strToU8('a') }));
    assert.equal(up.status, 403);
    assert.ok(!fs.existsSync(path.join(roVault, 'd/a.txt')));
  } finally {
    ro.proc.kill();
  }
});

test('upload blocks protected names regardless of case', async () => {
  const bytes = zipSync({ '.GIT/hooks/pre-commit': strToU8('x'), '.ENV': strToU8('x'), 'ok.txt': strToU8('ok') });
  const up = await upload(server.baseUrl, 'cased', bytes);
  assert.equal(up.status, 200);
  assert.ok(fs.existsSync(path.join(vault, 'cased/ok.txt')));
  assert.ok(!fs.existsSync(path.join(vault, 'cased/.GIT')));
  assert.ok(!fs.existsSync(path.join(vault, 'cased/.ENV')));
});

test('download refuses a path under a symlinked parent', async () => {
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'pagedex-out-'));
  fs.mkdirSync(path.join(outside, 'sub'));
  fs.writeFileSync(path.join(outside, 'sub/secret.txt'), 's');
  fs.symlinkSync(outside, path.join(vault, 'linkdir'));
  const res = await download(server.baseUrl, 'linkdir/sub');
  assert.notEqual(res.status, 200);
  fs.rmSync(outside, { recursive: true, force: true });
});

test('a docs/docs subfolder survives a same-folder round trip', async () => {
  fs.mkdirSync(path.join(vault, 'docs/docs'), { recursive: true });
  fs.writeFileSync(path.join(vault, 'docs/docs/x.md'), 'x');
  const bytes = new Uint8Array(await (await download(server.baseUrl, 'docs')).arrayBuffer());
  await upload(server.baseUrl, 'docs', bytes);
  assert.ok(fs.existsSync(path.join(vault, 'docs/docs/x.md')));
  assert.ok(!fs.existsSync(path.join(vault, 'docs/x.md')));
});

test('streaming upload emits start, file and done events', async () => {
  const bytes = zipSync({ 'a.txt': strToU8('a'), 'sub/b.txt': strToU8('b'), '../evil.txt': strToU8('x') });
  const form = new FormData();
  form.append('dir', 'streamed');
  form.append('file', new Blob([bytes]), 'z.zip');
  const res = await fetch(`${server.baseUrl}/api/v1/folder-zip/upload?stream=1`, { method: 'POST', body: form });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /ndjson/);
  const events = (await res.text()).trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(events[0].type, 'start');
  assert.equal(events.at(-1).type, 'done');
  assert.ok(events.some((e) => e.type === 'file' && e.status === 'written' && e.path === 'streamed/sub/b.txt'));
  assert.ok(events.some((e) => e.type === 'file' && e.status === 'skipped'));
});

test('streaming upload reports an invalid zip as an error event', async () => {
  const form = new FormData();
  form.append('dir', 'bad');
  form.append('file', new Blob([new Uint8Array([1, 2, 3])]), 'z.zip');
  const res = await fetch(`${server.baseUrl}/api/v1/folder-zip/upload?stream=1`, { method: 'POST', body: form });
  const events = (await res.text()).trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(events.at(-1).type, 'error');
});
