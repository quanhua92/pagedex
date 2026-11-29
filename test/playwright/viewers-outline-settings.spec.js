import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlaywrightVault } from './helpers/harness.js';

test('CSV table, sandboxed HTML iframe, Outline & Backlinks, and Settings API & MCP tab', async () => {
  const env = await createPlaywrightVault({
    'data/scores.csv': 'Name,Score\nAlice,95\nBob,88\n',
    'demos/widget.html': '<!doctype html><html><body><h1>Widget</h1></body></html>\n',
    'notes/target.md': '# Target\n\n## Section One\nContent here.\n',
    'notes/source.md': '# Source\n\nReferences [[notes/target]].\n'
  });

  try {
    const { context, page, pageErrors } = await env.openAppPage();

    // 1. Settings modal: check API & MCP tab + theme switch from New tab
    await page.locator('.new-tab-view').getByRole('button', { name: 'Settings' }).click();
    await page.locator('.modal').waitFor();
    await page.locator('.modal').getByRole('button', { name: 'API & MCP' }).click();
    await page.locator('.modal').getByText('get_vault_info').waitFor();
    await page.locator('.modal').getByText('--mcp-token-file').waitFor();
    await page.locator('.modal').getByRole('button', { name: 'Done' }).click();
    await page.waitForFunction(() => !document.querySelector('.modal'));

    // Toggle theme via sidebar options menu
    await page.getByRole('button', { name: 'Sidebar options' }).click();
    await page.getByRole('button', { name: /Light theme/i }).click();
    assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'light');

    // 2. CSV viewer renders HTML table
    await page.getByRole('button', { name: 'scores.csv', exact: true }).click();
    await page.locator('.doc table').waitFor();
    assert.equal(await page.locator('.doc table td', { hasText: 'Alice' }).count(), 1);

    // 3. Sandboxed HTML viewer renders iframe pointing to /raw/
    await page.getByRole('button', { name: 'widget.html', exact: true }).click();
    const iframe = page.locator('iframe[sandbox="allow-scripts"]');
    await iframe.waitFor();
    const src = await iframe.getAttribute('src');
    assert.match(src || '', /^\/raw\/demos\/widget\.html/);

    // 4. Outline & Backlinks: open notes/target.md, verify heading + backlink, click backlink
    await page.getByRole('button', { name: 'target.md', exact: true }).click();
    await page.locator('.rightbar').getByText('Section One').waitFor();
    const backlink = page.locator('.rightbar .backlink-item', { hasText: 'notes/source.md' });
    await backlink.waitFor();
    await backlink.click();
    await page.locator('.doc').getByRole('heading', { name: 'Source' }).waitFor();

    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('Wide Markdown table scrolls horizontally on mobile without mid-word breaks', async () => {
  const env = await createPlaywrightVault({
    'notes/wide-table.md': [
      '# Three kinds of caller',
      '',
      '| Caller | How it gets a token | sub | scope | token_id | sid | Lifetime |',
      '| --- | --- | --- | --- | --- | --- | --- |',
      '| Person in a browser | `POST /auth/login` (then maybe a second factor), or Google | user id | `["*"]` (everything) | none | session id | 900s (admins 300s), renewable |',
      '| API token (script, agent) | `POST /auth/token` with the secret made by `POST /auth/tokens` | user id | the narrower rules chosen at creation | token id | none | 900s |'
    ].join('\n')
  });

  try {
    const { context, page, pageErrors } = await env.openAppPage();
    await page.getByRole('button', { name: 'wide-table.md', exact: true }).click();
    await page.setViewportSize({ width: 390, height: 844 });

    const scrollBox = page.locator('.doc .table-scroll');
    await scrollBox.waitFor();

    const metrics = await page.evaluate(() => {
      const box = document.querySelector('.doc .table-scroll');
      const table = box?.querySelector('table');
      const headers = Array.from(table?.querySelectorAll('th') || []);
      const lineCount = (el) => {
        if (!el || !el.firstChild) return 0;
        const range = document.createRange();
        range.selectNodeContents(el.firstChild);
        return range.getClientRects().length;
      };
      const tokenIdHeader = headers.find((el) => el.textContent?.trim() === 'token_id');
      const lifetimeHeader = headers.find((el) => el.textContent?.trim() === 'Lifetime');
      return {
        boxClientWidth: box?.clientWidth || 0,
        boxScrollWidth: box?.scrollWidth || 0,
        docScrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        tokenIdLines: lineCount(tokenIdHeader),
        lifetimeLines: lineCount(lifetimeHeader)
      };
    });

    assert.ok(metrics.boxScrollWidth > metrics.boxClientWidth, `Expected .table-scroll to overflow horizontally (${metrics.boxScrollWidth} <= ${metrics.boxClientWidth})`);
    assert.ok(metrics.docScrollWidth <= metrics.innerWidth, `Expected no page-level horizontal overflow (${metrics.docScrollWidth} > ${metrics.innerWidth})`);
    assert.equal(metrics.tokenIdLines, 1, `Expected single-line token_id header, got ${metrics.tokenIdLines} lines`);
    assert.equal(metrics.lifetimeLines, 1, `Expected single-line Lifetime header, got ${metrics.lifetimeLines} lines`);
    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});
