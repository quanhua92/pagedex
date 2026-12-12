import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createPlaywrightVault } from './helpers/harness.js';

test('auth-token-file locks Web UI until login, persists via cookie, and signs out cleanly', async () => {
  const tokenDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pagedex-pw-auth-'));
  const tokenFile = path.join(tokenDir, 'auth-tokens');
  fs.writeFileSync(tokenFile, 'web-secret-1, web-secret-2\n', 'utf8');

  const authedEnv = await createPlaywrightVault(
    {
      'README.md': '# Private Vault\nTop secret content.\n'
    },
    { PAGEDEX_AUTH_TOKEN_FILE: tokenFile }
  );

  try {
    const { context, page, pageErrors } = await authedEnv.openAppPage();
    await page.getByLabel('Access token').waitFor();
    assert.equal(await page.getByText('Top secret content.').count(), 0);

    // Wrong token shows error
    await page.getByLabel('Access token').fill('bad-token');
    await page.getByRole('button', { name: 'Unlock' }).click();
    await page.getByRole('alert').waitFor();
    assert.match(await page.getByRole('alert').innerText(), /Invalid token/);

    // Valid token unlocks vault
    await page.getByLabel('Access token').fill('web-secret-1');
    await page.getByRole('button', { name: 'Unlock' }).click();
    await page.getByRole('button', { name: 'README.md', exact: true }).click();
    await page.locator('.doc').getByText('Top secret content.').waitFor();

    // Reload stays authenticated via HttpOnly cookie
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('.doc').getByText('Top secret content.').waitFor();

    // Sign out re-locks the UI (under Sidebar options menu)
    await page.getByRole('button', { name: 'Sidebar options' }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByLabel('Access token').waitFor();

    assert.deepEqual(pageErrors, []);
    await context.close();
  } finally {
    await authedEnv.cleanup();
    fs.rmSync(tokenDir, { recursive: true, force: true });
  }
});

test('HTML preview works with auth on: iframe uses a signed /raw token and loads sibling files', async () => {
  const tokenDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pagedex-pw-raw-'));
  const tokenFile = path.join(tokenDir, 'auth-tokens');
  fs.writeFileSync(tokenFile, 'web-secret-1\n', 'utf8');

  const env = await createPlaywrightVault(
    {
      'site/page.html': '<!doctype html><div id="out">loading</div><script src="app.js"></script>\n',
      'site/app.js':
        "fetch('data.txt').then(r => r.text()).then(t => { document.getElementById('out').textContent = 'data:' + t; });\n",
      'site/data.txt': 'sibling-ok'
    },
    { PAGEDEX_AUTH_TOKEN_FILE: tokenFile }
  );

  try {
    const { context, page, pageErrors } = await env.openAppPage();
    await page.getByLabel('Access token').fill('web-secret-1');
    await page.getByRole('button', { name: 'Unlock' }).click();
    await page.getByRole('button', { name: 'page.html', exact: true }).click();

    const iframe = page.locator('iframe[sandbox="allow-scripts"]');
    await iframe.waitFor();
    const src = (await iframe.getAttribute('src')) || '';
    assert.match(src, /^\/raw\/~t\.[A-Za-z0-9_-]+\.[0-9a-z]+\.[A-Za-z0-9_-]{22}\/site\/page\.html/);

    // Script + fetch() of siblings both work from the null-origin sandbox
    await page.frameLocator('iframe[sandbox="allow-scripts"]').locator('#out').getByText('data:sibling-ok').waitFor();

    // Without the token, /raw is locked
    const bare = await fetch(`${env.baseUrl}/raw/site/data.txt`);
    assert.equal(bare.status, 401);

    assert.deepEqual(pageErrors, []);
    await context.close();
  } finally {
    await env.cleanup();
    fs.rmSync(tokenDir, { recursive: true, force: true });
  }
});
