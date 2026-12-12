import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

const ROOT = path.resolve(import.meta.dirname, '..');
const procs = [];
const dirs = [];

function startServer(vaultDir, extraArgs = [], env = {}) {
  const proc = spawn(process.execPath, ['bin/pagedex.js', vaultDir, '--port', '0', '--host', '127.0.0.1', ...extraArgs], {
    cwd: ROOT,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  procs.push(proc);
  return new Promise((resolve, reject) => {
    let out = '';
    const timer = setTimeout(() => reject(new Error('server start timeout')), 8000);
    proc.stdout.on('data', (chunk) => {
      out += chunk.toString();
      const m = out.match(/Pagedex listening on http:\/\/[^:\s]+:(\d+)/);
      if (m) {
        clearTimeout(timer);
        resolve(`http://127.0.0.1:${m[1]}`);
      }
    });
    proc.once('exit', (code) => reject(new Error(`server exited early (${code})`)));
  });
}

function makeVault() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pagedex-raw-test-'));
  dirs.push(dir);
  fs.mkdirSync(path.join(dir, 'notes'));
  fs.writeFileSync(path.join(dir, 'notes', 'a.html'), '<link rel="stylesheet" href="b.css"><h1>hi</h1>');
  fs.writeFileSync(path.join(dir, 'notes', 'b.css'), 'h1{color:red}');
  fs.writeFileSync(path.join(dir, 'secret.txt'), 'top secret');
  fs.writeFileSync(path.join(dir, '.env'), 'KEY=1');
  return dir;
}

after(() => {
  for (const p of procs) if (!p.killed) p.kill('SIGTERM');
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
});

let BASE = '';
let tokenFile = '';
const bearer = { Authorization: 'Bearer alpha-key' };

before(async () => {
  const dir = makeVault();
  tokenFile = path.join(dir, '.auth-tokens');
  fs.writeFileSync(tokenFile, 'alpha-key, beta-key\n');
  BASE = await startServer(dir, ['--auth-token-file', tokenFile], { PAGEDEX_RAW_TTL_MS: '1000' });
});

async function mint() {
  const res = await fetch(`${BASE}/api/v1/raw-token`, { headers: bearer });
  assert.equal(res.status, 200);
  return (await res.json()).token;
}

test('raw-token endpoint requires auth and returns a ~t. token', async () => {
  assert.equal((await fetch(`${BASE}/api/v1/raw-token`)).status, 401);
  const token = await mint();
  assert.match(token, /^~t\.[A-Za-z0-9_-]+\.[0-9a-z]+\.[A-Za-z0-9_-]{22}$/);
});

test('/raw without a token is rejected, Bearer still works for API clients', async () => {
  assert.equal((await fetch(`${BASE}/raw/notes/a.html`)).status, 401);
  assert.equal((await fetch(`${BASE}/raw/secret.txt`)).status, 401);
  assert.equal((await fetch(`${BASE}/raw/~t.bogus/secret.txt`)).status, 401);
  assert.equal((await fetch(`${BASE}/raw/secret.txt`, { headers: bearer })).status, 200);
});

test('valid token serves the page and sibling files with hardened headers', async () => {
  const token = await mint();
  const page = await fetch(`${BASE}/raw/${token}/notes/a.html`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-security-policy') || '', /default-src/);
  assert.equal(page.headers.get('access-control-allow-origin'), 'null');
  assert.equal(page.headers.get('referrer-policy'), 'no-referrer');
  assert.match(page.headers.get('cache-control') || '', /private/);
  const css = await fetch(`${BASE}/raw/${token}/notes/b.css`);
  assert.equal(css.status, 200);
  assert.equal(await css.text(), 'h1{color:red}');
});

test('tampered signature or expiry is rejected', async () => {
  const token = await mint();
  const parts = token.split('.');
  const badSig = [...parts.slice(0, 3), parts[3].slice(0, -1) + (parts[3].endsWith('A') ? 'B' : 'A')].join('.');
  const farExp = [parts[0], parts[1], 'zzzzzz', parts[3]].join('.');
  assert.equal((await fetch(`${BASE}/raw/${badSig}/secret.txt`)).status, 401);
  assert.equal((await fetch(`${BASE}/raw/${farExp}/secret.txt`)).status, 401);
});

test('token cannot be used to escape the vault, read .env, or read protected paths', async () => {
  const token = await mint();
  for (const p of ['..%2f..%2fetc%2fpasswd', '%2e%2e/%2e%2e/etc/passwd', '.env', '.git/config', 'node_modules/x']) {
    const res = await fetch(`${BASE}/raw/${token}/${p}`);
    assert.ok([400, 404].includes(res.status), `expected 400/404 for ${p}, got ${res.status}`);
  }
});

test('token expires', async () => {
  const token = await mint();
  assert.equal((await fetch(`${BASE}/raw/${token}/secret.txt`)).status, 200);
  await new Promise((r) => setTimeout(r, 2300));
  assert.equal((await fetch(`${BASE}/raw/${token}/secret.txt`)).status, 401);
});

test('removing the signing key from the token file revokes outstanding tokens', async () => {
  const token = await mint();
  assert.equal((await fetch(`${BASE}/raw/${token}/secret.txt`)).status, 200);
  fs.writeFileSync(tokenFile, 'beta-key, gamma-key\n');
  assert.equal((await fetch(`${BASE}/raw/${token}/secret.txt`)).status, 401);
});

test('without auth, /raw/<path> is unchanged and the endpoint returns no token', async () => {
  const dir = makeVault();
  fs.mkdirSync(path.join(dir, '~t.x'));
  fs.writeFileSync(path.join(dir, '~t.x', 'f.txt'), 'folder named like a token prefix');
  const base = await startServer(dir);
  const res = await fetch(`${base}/raw/notes/a.html`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.equal((await fetch(`${base}/raw/~t.x/f.txt`)).status, 200);
  assert.deepEqual(await fetch(`${base}/api/v1/raw-token`).then((r) => r.json()), { token: null });
});
