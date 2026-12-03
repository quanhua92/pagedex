import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
const OUT_DIR = path.join(REPO_ROOT, 'docs/images');
const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'pagedex-docs-capture-'));
const VAULT_DIR = path.join(TMP_ROOT, 'vault');
const INDEX_PATH = path.join(TMP_ROOT, 'index.db');
const AUTH_TOKEN_FILE = path.join(TMP_ROOT, 'auth-token');

const { chromium } = await import(
  pathToFileURL(path.join(REPO_ROOT, 'node_modules/playwright-core/index.mjs')).href
);

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function waitForHealth(baseUrl) {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`${baseUrl}/api/v1/health`);
      if (res.ok || res.status === 401) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Server did not become healthy at ${baseUrl}`);
}

function setupDisposableVault() {
  fs.rmSync(TMP_ROOT, { recursive: true, force: true });
  fs.mkdirSync(VAULT_DIR, { recursive: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const files = {
    'README.md': [
      '# PageDex Knowledge Workspace',
      '',
      '> **Local-first & zero lock-in:** Plain Markdown, code, CSV, and HTML files served from a single port with FTS5 search, Git diff/commit, and MCP.',
      '',
      '## Architecture',
      '',
      '```mermaid',
      'flowchart LR',
      '  Vault["Local Vault (Markdown + Files)"] --> Server["PageDex Server (:4321)"]',
      '  Server --> WebUI["Web UI (Tiptap + Viewer)"]',
      '  Server --> REST["REST API (/api/v1)"]',
      '  Server --> MCP["MCP Server (/mcp)"]',
      '```',
      '',
      '## Key Links',
      '',
      '- System design: [[guides/architecture]]',
      '- Release tasks: [[projects/launch-checklist]]',
      '- Growth metrics: [[data/metrics.csv]]',
      '- Interactive widget: [[demos/widget.html]]',
      '',
      '## Quick Snippet & Formula',
      '',
      '```bash',
      'npx pagedex ~/vault --host 0.0.0.0 --port 4321',
      '```',
      '',
      'Inline math $E = mc^2$ and block equation:',
      '',
      '$$',
      '\\text{Search Score} = \\sum_{i=1}^{n} \\text{BM25}(t_i, d)',
      '$$',
      '',
      '| Surface | Protocol | Purpose |',
      '| --- | --- | --- |',
      '| Web UI | HTTP + SSE | Read, edit, split-pane, Git diff |',
      '| REST API | `/api/v1/*` | Programmatic vault CRUD & search |',
      '| MCP v2 | `/mcp` | AI agent tools (`read` / `write` / `full`) |'
    ].join('\n'),

    'guides/architecture.md': [
      '# System Architecture',
      '',
      'Back to [[README]].',
      '',
      '## Storage Layer',
      '',
      'All notes remain plain files on disk. The SQLite FTS5 trigram index is stored externally in `~/.cache/pagedex/`.',
      '',
      '## Live Reload',
      '',
      'File changes on disk trigger SSE events on `/api/v1/events` so open tabs refresh automatically.',
      '',
      '## Security',
      '',
      '- HTML previews run inside `<iframe sandbox="allow-scripts">`',
      '- Optional `--auth-token-file` protects web & REST endpoints',
      '- Scoped `--mcp read|write|full` controls agent capabilities'
    ].join('\n'),

    'projects/launch-checklist.md': [
      '# Launch Checklist',
      '',
      'See [[guides/architecture]] and [[README]] for context.',
      '',
      '## Milestones',
      '',
      '- [x] Multi-era MCP endpoint (`/mcp`)',
      '- [x] Split-pane viewer (`Split right` / `Split down`)',
      '- [x] WYSIWYG `[[wikilink]]` autocomplete',
      '- [ ] Publish v0.2.0 release notes',
      '- [ ] Update documentation screenshots',
      '',
      '## Notes',
      '',
      'Run `pnpm test` and `pnpm smoke` before tagging.'
    ].join('\n'),

    'projects/roadmap.md': [
      '# 2026 Roadmap',
      '',
      '- **Q1:** FTS5 trigram search & backlinks',
      '- **Q2:** Split-pane workspace & multi-vault config',
      '- **Q3:** Mobile edge-swipe drawers & PWA offline shell'
    ].join('\n'),

    'notes/daily/2026-12-03.md': [
      '# Daily Note — 2026-12-03',
      '',
      'Reviewed [[projects/launch-checklist]] and [[guides/architecture]].'
    ].join('\n'),

    'data/metrics.csv': [
      'Quarter,Active Vaults,Notes Indexed,Search Latency,Retention',
      'Q1 2026,1240,148000,4.2ms,91.5%',
      'Q2 2026,2890,412000,3.8ms,93.4%',
      'Q3 2026,5410,890000,3.1ms,95.1%',
      'Q4 2026,8920,1640000,2.7ms,96.8%'
    ].join('\n'),

    'demos/widget.html': [
      '<!doctype html>',
      '<html>',
      '<head>',
      '<style>',
      '  body { margin: 0; font-family: system-ui, sans-serif; background: #0f172a; color: #e2e8f0; display: grid; place-items: center; min-height: 100vh; }',
      '  .card { background: #1e293b; border: 1px solid #334155; border-radius: 14px; padding: 24px 28px; max-width: 420px; box-shadow: 0 20px 40px rgba(0,0,0,.35); }',
      '  .badge { display: inline-block; background: #0ea5e9; color: #082f49; font-weight: 700; font-size: 12px; padding: 3px 10px; border-radius: 999px; margin-bottom: 10px; }',
      '  h2 { margin: 0 0 8px; font-size: 20px; }',
      '  p { margin: 0; color: #94a3b8; line-height: 1.5; font-size: 14px; }',
      '</style>',
      '</head>',
      '<body>',
      '  <div class="card">',
      '    <span class="badge">SANDBOXED IFRAME</span>',
      '    <h2>Interactive HTML Preview</h2>',
      '    <p>Rendered safely inside <code>sandbox="allow-scripts"</code> without <code>allow-same-origin</code>.</p>',
      '  </div>',
      '</body>',
      '</html>'
    ].join('\n')
  };

  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(VAULT_DIR, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, 'utf8');
  }

  // Initialize git repo so Git Changes / Diff / Commit UI works
  execFileSync('git', ['init'], { cwd: VAULT_DIR });
  execFileSync('git', ['config', 'user.name', 'PageDex Demo'], { cwd: VAULT_DIR });
  execFileSync('git', ['config', 'user.email', 'demo@pagedex.local'], { cwd: VAULT_DIR });
  execFileSync('git', ['add', '.'], { cwd: VAULT_DIR });
  execFileSync('git', ['commit', '-m', 'Initial vault'], { cwd: VAULT_DIR });

  // Make working tree changes for Git Diff & Changes badge
  const updatedChecklist = files['projects/launch-checklist.md']
    .replace('- [ ] Publish v0.2.0 release notes', '- [x] Publish v0.2.0 release notes')
    .replace('Run `pnpm test` and `pnpm smoke` before tagging.', 'Run `pnpm test`, `pnpm test:playwright`, and `pnpm smoke` before tagging.\n\n- Added dark & light theme screenshots.');
  fs.writeFileSync(path.join(VAULT_DIR, 'projects/launch-checklist.md'), updatedChecklist, 'utf8');

  fs.writeFileSync(AUTH_TOKEN_FILE, 'pagedex-demo-token-2026\n', 'utf8');
}

async function startServer(extraEnv = {}) {
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const proc = spawn('node', [path.join(REPO_ROOT, 'src/server/index.js')], {
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      PAGEDEX_ROOT: VAULT_DIR,
      PAGEDEX_INDEX_PATH: INDEX_PATH,
      ...extraEnv
    },
    stdio: 'pipe'
  });
  await waitForHealth(baseUrl);
  return {
    baseUrl,
    stop: () => proc.kill('SIGTERM')
  };
}

async function shot(page, filename) {
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(OUT_DIR, filename) });
  console.log('Captured:', filename);
}

setupDisposableVault();
const browser = await chromium.launch({ headless: true });

try {
  // 1. Main server (no auth)
  const server = await startServer();

  try {
    // --- DESKTOP (1280x800) ---
    const dCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const dPage = await dCtx.newPage();
    await dPage.goto(server.baseUrl, { waitUntil: 'networkidle' });

    // desktop-new-tab.png (Home / New Tab)
    await dPage.locator('.new-tab-view').waitFor();
    await shot(dPage, 'desktop-new-tab.png');

    // Pin README.md and guides/architecture.md via sidebar or open files
    await dPage.getByRole('button', { name: 'README.md', exact: true }).click();
    await dPage.locator('.doc').getByRole('heading', { name: 'PageDex Knowledge Workspace' }).waitFor();
    // Wait for Mermaid SVG to render if present
    await dPage.locator('.doc svg').first().waitFor({ timeout: 5000 }).catch(() => {});
    await dPage.waitForTimeout(300);

    // Open a second tab so tabs bar looks rich
    await dPage.getByRole('button', { name: 'architecture.md', exact: true }).click();
    await dPage.locator('.doc').getByRole('heading', { name: 'System Architecture' }).waitFor();
    await dPage.getByRole('button', { name: 'README.md', exact: true }).click();
    await dPage.locator('.doc').getByRole('heading', { name: 'PageDex Knowledge Workspace' }).waitFor();

    // desktop-preview.png
    await shot(dPage, 'desktop-preview.png');

    // desktop-edit.png (WYSIWYG editor)
    await dPage.getByRole('button', { name: 'Edit note' }).click();
    await dPage.locator('.ProseMirror').waitFor();
    await shot(dPage, 'desktop-edit.png');

    // Back to Preview, then Raw editor -> desktop-raw-edit.png
    await dPage.getByRole('button', { name: 'Switch to preview' }).click();
    await dPage.getByRole('button', { name: 'Note options' }).click();
    await dPage.locator('.more-menu').getByRole('button', { name: 'Raw' }).click();
    await dPage.locator('.raw-editor-wrap').waitFor();
    await shot(dPage, 'desktop-raw-edit.png');

    // Back to Preview
    await dPage.getByRole('button', { name: 'Note options' }).click();
    await dPage.locator('.more-menu').getByRole('button', { name: 'Preview' }).click();

    // desktop-csv-viewer.png
    await dPage.getByRole('button', { name: 'metrics.csv', exact: true }).click();
    await dPage.locator('.doc table').waitFor();
    await shot(dPage, 'desktop-csv-viewer.png');

    // desktop-html-preview.png
    await dPage.getByRole('button', { name: 'widget.html', exact: true }).click();
    await dPage.locator('iframe[sandbox="allow-scripts"]').waitFor();
    await dPage.waitForTimeout(400);
    await shot(dPage, 'desktop-html-preview.png');

    // desktop-git-diff.png
    await dPage.getByRole('button', { name: 'Changes' }).click();
    await dPage.getByRole('button', { name: /launch-checklist\.md/ }).first().click();
    await dPage.locator('.diff-wrap').waitFor();
    await shot(dPage, 'desktop-git-diff.png');

    // desktop-git-commit.png (Git Commit modal)
    await dPage.getByRole('button', { name: 'Commit', exact: true }).click();
    await dPage.locator('.modal').waitFor();
    await shot(dPage, 'desktop-git-commit.png');
    await dPage.locator('.modal-backdrop').click({ position: { x: 5, y: 5 } });
    await dPage.waitForFunction(() => !document.querySelector('.modal, .switcher'));

    // Switch back to Files tab in sidebar
    await dPage.getByRole('button', { name: 'Files', exact: true }).click();

    // desktop-split-pane.png (Split right with README.md and architecture.md)
    await dPage.getByRole('button', { name: 'README.md', exact: true }).click();
    await dPage.locator('.doc').getByRole('heading', { name: 'PageDex Knowledge Workspace' }).waitFor();
    await dPage.getByRole('button', { name: 'Note options' }).click();
    await dPage.locator('.more-menu').getByRole('button', { name: 'Split right' }).click();
    await dPage.waitForTimeout(300);
    // Open architecture.md in the newly focused right pane
    await dPage.getByRole('button', { name: 'architecture.md', exact: true }).click();
    await dPage.waitForTimeout(300);
    await shot(dPage, 'desktop-split-pane.png');

    // Close split pane if close button exists, or just open a fresh context for clean modals
    await dCtx.close();

    // Fresh desktop context for Switcher, Settings, Light Theme
    const dCtx2 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const dPage2 = await dCtx2.newPage();
    await dPage2.goto(server.baseUrl, { waitUntil: 'networkidle' });
    await dPage2.getByRole('button', { name: 'README.md', exact: true }).click();
    await dPage2.locator('.doc').getByRole('heading', { name: 'PageDex Knowledge Workspace' }).waitFor();

    // desktop-switcher.png (Quick Switcher)
    await dPage2.keyboard.press('Control+k');
    await dPage2.locator('.switcher-input').waitFor();
    await dPage2.locator('.switcher-input').fill('arch');
    await dPage2.waitForTimeout(300);
    await shot(dPage2, 'desktop-switcher.png');
    await dPage2.locator('.modal-backdrop, .switcher-backdrop').first().click({ position: { x: 5, y: 5 } });
    await dPage2.waitForFunction(() => !document.querySelector('.modal, .switcher'));

    // desktop-settings.png (Settings Modal -> API & MCP)
    await dPage2.keyboard.press('Control+k');
    await dPage2.locator('.switcher-input').fill('> Open Settings');
    await dPage2.waitForTimeout(250);
    await shot(dPage2, 'desktop-command-palette.png');
    await dPage2.keyboard.press('Enter');
    await dPage2.locator('.modal').waitFor();
    await dPage2.locator('.modal').getByRole('button', { name: 'API & MCP' }).click();
    await shot(dPage2, 'desktop-settings.png');
    await dPage2.locator('.modal-backdrop, .switcher-backdrop').first().click({ position: { x: 5, y: 5 } });
    await dPage2.waitForFunction(() => !document.querySelector('.modal, .switcher'));

    // desktop-light-theme.png
    await dPage2.getByRole('button', { name: 'Sidebar options' }).click();
    await dPage2.getByRole('button', { name: /Light theme/i }).click();
    await dPage2.waitForTimeout(300);
    await shot(dPage2, 'desktop-light-theme.png');
    await dCtx2.close();

    // --- MOBILE (390x844) ---
    const mCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true
    });
    const mPage = await mCtx.newPage();
    await mPage.goto(server.baseUrl, { waitUntil: 'networkidle' });

    // Open README.md via Quick Switcher or drawer
    // On mobile, let's open sidebar drawer first to capture mobile-sidebar.png
    await mPage.locator('.mobile-bar').getByRole('button', { name: 'Files' }).click();
    await mPage.waitForTimeout(300);
    await shot(mPage, 'mobile-sidebar.png');

    // Click README.md
    await mPage.getByRole('button', { name: 'README.md', exact: true }).click();
    await mPage.locator('.doc').getByRole('heading', { name: 'PageDex Knowledge Workspace' }).waitFor();
    await mPage.locator('.doc svg').first().waitFor({ timeout: 5000 }).catch(() => {});
    await shot(mPage, 'mobile-preview.png');

    // mobile-outline.png (Open right outline drawer)
    await mPage.locator('.mobile-bar').getByRole('button', { name: 'Menu' }).click();
    await mPage.getByText('Toggle outline sidebar').click();
    await mPage.waitForTimeout(300);
    await shot(mPage, 'mobile-outline.png');
    // Close outline drawer by clicking backdrop or toggle
    await mPage.locator('.drawer-backdrop, .backdrop, .overlay').first().click({ position: { x: 5, y: 400 } }).catch(() => {});
    await mPage.waitForTimeout(250);

    // mobile-switcher.png
    await mPage.locator('.mobile-bar').getByRole('button', { name: 'Search' }).click();
    await mPage.locator('.switcher-input').waitFor();
    await mPage.locator('.switcher-input').fill('launch');
    await mPage.waitForTimeout(300);
    await shot(mPage, 'mobile-switcher.png');
    await mPage.locator('.switcher-backdrop').click({ position: { x: 5, y: 5 } });
    await mPage.waitForFunction(() => !document.querySelector('.modal, .switcher'));

    // mobile-tabs.png (Open tabs grid)
    await mPage.locator('.mobile-bar').getByRole('button', { name: 'Open tabs' }).click();
    await mPage.locator('.tabs-overlay').waitFor();
    await shot(mPage, 'mobile-tabs.png');
    await mPage.locator('.tabs-overlay').click({ position: { x: 10, y: 10 } });
    await mPage.waitForTimeout(200);

    // mobile-edit.png (Switch to Edit mode via topbar or Menu sheet)
    await mPage.getByRole('button', { name: 'Edit note' }).click();
    await mPage.locator('.ProseMirror').waitFor();
    await shot(mPage, 'mobile-edit.png');
    // Back to preview
    await mPage.getByRole('button', { name: 'Switch to preview' }).click();

    // mobile-git-diff.png (Open sidebar -> Changes -> launch-checklist.md)
    await mPage.locator('.mobile-bar').getByRole('button', { name: 'Files' }).click();
    await mPage.getByRole('button', { name: 'Changes' }).click();
    await mPage.getByRole('button', { name: /launch-checklist\.md/ }).first().click();
    await mPage.locator('.diff-wrap').waitFor();
    await shot(mPage, 'mobile-git-diff.png');

    // mobile-settings.png (Open sidebar -> Sidebar options -> Settings)
    await mPage.locator('.mobile-bar').getByRole('button', { name: 'Menu' }).click();
    await mPage.getByText('Settings', { exact: false }).last().click();
    await mPage.locator('.modal').waitFor();
    await shot(mPage, 'mobile-settings.png');
    await mCtx.close();
  } finally {
    server.stop();
  }

  // 2. Auth-enabled server for desktop-auth.png & mobile-auth.png
  const authServer = await startServer({ PAGEDEX_AUTH_TOKEN_FILE: AUTH_TOKEN_FILE });
  try {
    const aDesktop = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const adPage = await aDesktop.newPage();
    await adPage.goto(authServer.baseUrl, { waitUntil: 'networkidle' });
    await adPage.locator('input[type="password"]').waitFor();
    await shot(adPage, 'desktop-auth.png');
    await aDesktop.close();

    const aMobile = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true
    });
    const amPage = await aMobile.newPage();
    await amPage.goto(authServer.baseUrl, { waitUntil: 'networkidle' });
    await amPage.locator('input[type="password"]').waitFor();
    await shot(amPage, 'mobile-auth.png');
    await aMobile.close();
  } finally {
    authServer.stop();
  }
} finally {
  await browser.close();
  fs.rmSync(TMP_ROOT, { recursive: true, force: true });
}
