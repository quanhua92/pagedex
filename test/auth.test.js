import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

let BASE = '';

let tmpVault;
let authTokenFile;
let mcpTokenFile;
let serverProc;

function waitForListeningPort(proc, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let stdout = '';
    let stderr = '';
    const finish = (fn, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(val);
    };
    const timer = setTimeout(
      () => finish(reject, new Error(`Timed out waiting for server${stderr ? `: ${stderr.trim()}` : ''}`)),
      timeoutMs
    );
    proc.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
      const match = stdout.match(/Pagedex listening on http:\/\/[^:\s]+:(\d+)/);
      if (match) finish(resolve, Number(match[1]));
    });
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    proc.once('exit', (code) => {
      finish(reject, new Error(`Server exited early (${code}): ${stderr.trim() || stdout.trim()}`));
    });
  });
}

before(async () => {
  tmpVault = fs.mkdtempSync(path.join(os.tmpdir(), 'pagedex-auth-test-'));
  fs.writeFileSync(path.join(tmpVault, 'README.md'), '# Secret Vault\nHello.\n', 'utf8');
  authTokenFile = path.join(tmpVault, '.auth-tokens');
  mcpTokenFile = path.join(tmpVault, '.mcp-token');
  fs.writeFileSync(authTokenFile, 'alpha-key, beta-key\n', 'utf8');
  fs.writeFileSync(mcpTokenFile, 'mcp-only-secret\n', 'utf8');

  serverProc = spawn(
    process.execPath,
    [
      'bin/pagedex.js',
      tmpVault,
      '--port',
      '0',
      '--host',
      '127.0.0.1',
      '--auth-token-file',
      authTokenFile,
      '--mcp-token-file',
      mcpTokenFile
    ],
    {
      cwd: path.resolve(import.meta.dirname, '..'),
      stdio: ['ignore', 'pipe', 'pipe']
    }
  );
  const port = await waitForListeningPort(serverProc);
  BASE = `http://127.0.0.1:${port}`;
});

after(() => {
  if (serverProc && !serverProc.killed) serverProc.kill('SIGTERM');
  if (tmpVault && fs.existsSync(tmpVault)) {
    fs.rmSync(tmpVault, { recursive: true, force: true });
  }
});

test('auth-token-file locks REST endpoints, supports cookie login, key rotation, and keeps MCP separate', async () => {
  // 1. Status is public and reports required: true, authenticated: false
  const status0 = await fetch(`${BASE}/api/v1/auth/status`).then((r) => r.json());
  assert.deepEqual(status0, { required: true, authenticated: false });

  // 2. REST endpoints reject unauthenticated requests
  for (const ep of ['/api/v1/health', '/api/v1/tree', '/api/v1/file?path=README.md', '/api/v1/search?q=Secret']) {
    const res = await fetch(`${BASE}${ep}`);
    assert.equal(res.status, 401, `Expected 401 on ${ep}`);
  }

  // 3. Invalid login rejected
  const badLogin = await fetch(`${BASE}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: 'wrong-key' })
  });
  assert.equal(badLogin.status, 401);

  // 4. Valid login with alpha-key sets HttpOnly cookie
  const goodLogin = await fetch(`${BASE}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: 'alpha-key' })
  });
  assert.equal(goodLogin.status, 200);
  const setCookie = goodLogin.headers.get('set-cookie') || '';
  assert.match(setCookie, /pagedex_auth=/);
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /Max-Age=604800/i);
  const cookieHeader = setCookie.split(';')[0];

  // 4b. Tampering with the signed expiry in pagedex_auth fails verification
  const rawVal = decodeURIComponent(cookieHeader.slice('pagedex_auth='.length));
  const [nonce, , sig] = rawVal.split('.');
  const tamperedCookie = `pagedex_auth=${encodeURIComponent(`${nonce}.zzzzzz.${sig}`)}`;
  const tamperedRes = await fetch(`${BASE}/api/v1/tree`, { headers: { Cookie: tamperedCookie } });
  assert.equal(tamperedRes.status, 401);

  // 5. Cookie grants access to REST endpoints
  const treeRes = await fetch(`${BASE}/api/v1/tree`, { headers: { Cookie: cookieHeader } });
  assert.equal(treeRes.status, 200);
  const status1 = await fetch(`${BASE}/api/v1/auth/status`, { headers: { Cookie: cookieHeader } }).then((r) =>
    r.json()
  );
  assert.deepEqual(status1, { required: true, authenticated: true });

  // 6. Bearer header works for REST with beta-key
  const bearerRes = await fetch(`${BASE}/api/v1/file?path=README.md`, {
    headers: { Authorization: 'Bearer beta-key' }
  });
  assert.equal(bearerRes.status, 200);

  // 7. Key rotation: remove alpha-key, keep beta-key -> alpha-key cookie & bearer immediately fail
  fs.writeFileSync(authTokenFile, 'beta-key, gamma-key\n', 'utf8');
  const rotatedCookieRes = await fetch(`${BASE}/api/v1/tree`, { headers: { Cookie: cookieHeader } });
  assert.equal(rotatedCookieRes.status, 401);
  const rotatedBearerRes = await fetch(`${BASE}/api/v1/tree`, {
    headers: { Authorization: 'Bearer alpha-key' }
  });
  assert.equal(rotatedBearerRes.status, 401);
  const newKeyRes = await fetch(`${BASE}/api/v1/tree`, {
    headers: { Authorization: 'Bearer gamma-key' }
  });
  assert.equal(newKeyRes.status, 200);

  // 8. MCP stays governed strictly by --mcp-token-file
  const mcpWithAuthToken = await fetch(`${BASE}/mcp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer beta-key'
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
  });
  assert.equal(mcpWithAuthToken.status, 401);

  const restWithMcpToken = await fetch(`${BASE}/api/v1/tree`, {
    headers: { Authorization: 'Bearer mcp-only-secret' }
  });
  assert.equal(restWithMcpToken.status, 401);

  // 9. Empty auth-token-file fails closed
  fs.writeFileSync(authTokenFile, '   \n', 'utf8');
  const emptyFileRes = await fetch(`${BASE}/api/v1/tree`, {
    headers: { Authorization: 'Bearer beta-key' }
  });
  assert.equal(emptyFileRes.status, 401);

  // 10. MCP token file supports comma-separated key rotation and fails closed when empty
  fs.writeFileSync(mcpTokenFile, 'mcp-key-1, mcp-key-2\n', 'utf8');
  const mcpHeaders = (token) => ({
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    Authorization: `Bearer ${token}`
  });
  const mcpKey1 = await fetch(`${BASE}/mcp`, {
    method: 'POST',
    headers: mcpHeaders('mcp-key-1'),
    body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
  });
  assert.equal(mcpKey1.status, 200);

  // Rotate out mcp-key-1, keep mcp-key-2
  fs.writeFileSync(mcpTokenFile, 'mcp-key-2\n', 'utf8');
  const mcpKey1Revoked = await fetch(`${BASE}/mcp`, {
    method: 'POST',
    headers: mcpHeaders('mcp-key-1'),
    body: JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/list' })
  });
  assert.equal(mcpKey1Revoked.status, 401);

  const mcpKey2 = await fetch(`${BASE}/mcp`, {
    method: 'POST',
    headers: mcpHeaders('mcp-key-2'),
    body: JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/list' })
  });
  assert.equal(mcpKey2.status, 200);

  // Empty mcp-token-file fails closed
  fs.writeFileSync(mcpTokenFile, '  \n', 'utf8');
  const mcpEmpty = await fetch(`${BASE}/mcp`, {
    method: 'POST',
    headers: mcpHeaders('mcp-key-2'),
    body: JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'tools/list' })
  });
  assert.equal(mcpEmpty.status, 401);

  // 11. Global login rate limit: 4 failures then success resets counter; 5 failures triggers 429
  fs.writeFileSync(authTokenFile, 'alpha-key\n', 'utf8');
  for (let i = 0; i < 4; i++) {
    const r = await fetch(`${BASE}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'bad' })
    });
    assert.equal(r.status, 401);
  }
  const resetRes = await fetch(`${BASE}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: 'alpha-key' })
  });
  assert.equal(resetRes.status, 200);

  for (let i = 0; i < 5; i++) {
    const r = await fetch(`${BASE}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'bad' })
    });
    assert.equal(r.status, 401);
  }
  const lockedRes = await fetch(`${BASE}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: 'alpha-key' })
  });
  assert.equal(lockedRes.status, 429);
  assert.ok(Number(lockedRes.headers.get('retry-after')) >= 1);
  const lockedJson = await lockedRes.json();
  assert.match(lockedJson.error, /Too many failed attempts/);
});

test('MCP falls back to auth-token-file when no dedicated MCP token is configured, and login cookies expire server-side', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pagedex-auth-fallback-'));
  fs.writeFileSync(path.join(dir, 'README.md'), '# Fallback Vault\n', 'utf8');
  const tokFile = path.join(dir, '.auth-tokens');
  fs.writeFileSync(tokFile, 'shared-secret\n', 'utf8');

  const proc = spawn(
    process.execPath,
    ['bin/pagedex.js', dir, '--port', '0', '--host', '127.0.0.1', '--auth-token-file', tokFile],
    {
      cwd: path.resolve(import.meta.dirname, '..'),
      env: { ...process.env, PAGEDEX_SESSION_TTL_MS: '1000' },
      stdio: ['ignore', 'pipe', 'pipe']
    }
  );

  try {
    const port = await waitForListeningPort(proc);
    const url = `http://127.0.0.1:${port}`;

    // MCP rejects unauthenticated request
    const unauthMcp = await fetch(`${url}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
    });
    assert.equal(unauthMcp.status, 401);

    // MCP rejects wrong token
    const badMcp = await fetch(`${url}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: 'Bearer wrong'
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
    });
    assert.equal(badMcp.status, 401);

    // MCP accepts auth token fallback
    const okMcp = await fetch(`${url}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: 'Bearer shared-secret'
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/list' })
    });
    assert.equal(okMcp.status, 200);

    // Login cookie works immediately, then expires server-side after PAGEDEX_SESSION_TTL_MS
    const loginRes = await fetch(`${url}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'shared-secret' })
    });
    assert.equal(loginRes.status, 200);
    const cookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];
    const okTree = await fetch(`${url}/api/v1/tree`, { headers: { Cookie: cookie } });
    assert.equal(okTree.status, 200);

    await new Promise((r) => setTimeout(r, 2200));
    const expiredTree = await fetch(`${url}/api/v1/tree`, { headers: { Cookie: cookie } });
    assert.equal(expiredTree.status, 401);
  } finally {
    if (!proc.killed) proc.kill('SIGTERM');
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Login cookie auto-refreshes via sliding window once past half its TTL', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pagedex-auth-slide-'));
  fs.writeFileSync(path.join(dir, 'README.md'), '# Slide Vault\n', 'utf8');
  const tokFile = path.join(dir, '.auth-tokens');
  fs.writeFileSync(tokFile, 'slide-secret\n', 'utf8');

  const proc = spawn(
    process.execPath,
    ['bin/pagedex.js', dir, '--port', '0', '--host', '127.0.0.1', '--auth-token-file', tokFile],
    {
      cwd: path.resolve(import.meta.dirname, '..'),
      env: { ...process.env, PAGEDEX_SESSION_TTL_MS: '4000' },
      stdio: ['ignore', 'pipe', 'pipe']
    }
  );

  try {
    const port = await waitForListeningPort(proc);
    const url = `http://127.0.0.1:${port}`;

    const loginRes = await fetch(`${url}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'slide-secret' })
    });
    assert.equal(loginRes.status, 200);
    const firstCookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];

    // Immediately after login (>50% TTL left): should NOT emit a refresh Set-Cookie
    const earlyRes = await fetch(`${url}/api/v1/tree`, { headers: { Cookie: firstCookie } });
    assert.equal(earlyRes.status, 200);
    assert.equal(earlyRes.headers.get('set-cookie'), null);

    // Wait past half of 4000ms (3.0s, accounting for 1s ceiling rounding): triggers sliding refresh
    await new Promise((r) => setTimeout(r, 3000));
    const midRes = await fetch(`${url}/api/v1/tree`, { headers: { Cookie: firstCookie } });
    assert.equal(midRes.status, 200);
    const refreshedHeader = midRes.headers.get('set-cookie') || '';
    assert.match(refreshedHeader, /pagedex_auth=/);
    const refreshedCookie = refreshedHeader.split(';')[0];
    assert.notEqual(refreshedCookie, firstCookie);

    // Wait another 2.2s (past original 4s+rounding expiry): original cookie fails, refreshed cookie still works
    await new Promise((r) => setTimeout(r, 2200));
    const oldRes = await fetch(`${url}/api/v1/tree`, { headers: { Cookie: firstCookie } });
    assert.equal(oldRes.status, 401);
    const newRes = await fetch(`${url}/api/v1/tree`, { headers: { Cookie: refreshedCookie } });
    assert.equal(newRes.status, 200);
  } finally {
    if (!proc.killed) proc.kill('SIGTERM');
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
