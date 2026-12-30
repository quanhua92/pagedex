// node scripts/demo-tour/record.mjs <tour-dir>
// Runs PageDex against a throwaway vault and records timed frames + captions for each chapter.
import fs from 'node:fs';
import path from 'node:path';
import { createPlaywrightVault } from '../../test/playwright/helpers/harness.js';

const outDir = process.argv[2];
if (!outDir) {
  console.error('Usage: node record.mjs <outDir>');
  process.exit(1);
}
fs.mkdirSync(outDir, { recursive: true });

const VAULT_FILES = {
  'README.md': [
    '# Welcome to PageDex',
    '',
    'A local-first Markdown viewer, editor, Git bridge, and MCP server.',
    '',
    'See [[guides/architecture]] for the system diagram.',
    '',
    '```mermaid',
    'graph LR',
    '  Vault[Local Markdown] --> Server[PageDex Server]',
    '  Server --> UI[Web Viewer]',
    '  Server --> MCP[MCP v2 Endpoint]',
    '```',
    ''
  ].join('\n'),
  'guides/architecture.md': [
    '# Architecture',
    '',
    'PageDex serves a single port for the UI, REST API, and MCP tools.',
    '',
    '## Highlights',
    '- Isolated Mermaid diagram rendering',
    '- Block-anchored scroll restore across tabs',
    '- Unsaved-draft guards on navigation and reload',
    ''
  ].join('\n'),
  'guides/shortcuts.md': '# Keyboard Shortcuts\n\n- `Cmd/Ctrl+K`: Quick Switcher\n- `Cmd/Ctrl+S`: Save note\n'
};

async function recordChapter(page, id, run) {
  const frames = [];
  const notes = [];
  const t0 = Date.now();
  let seq = 0;

  const snap = async (caption, holdMs = 900) => {
    const at = Date.now() - t0;
    if (caption) notes.push({ at, text: caption });
    const file = `${id}-${String(seq++).padStart(3, '0')}.png`;
    await page.screenshot({ path: path.join(outDir, file) });
    frames.push({ file, at });
    await page.waitForTimeout(holdMs);
  };

  await run(snap);
  const end = Date.now() - t0;
  fs.writeFileSync(
    path.join(outDir, `${id}.json`),
    JSON.stringify({ frames, notes, spans: [{ from: 0, to: end }] }, null, 2)
  );
}

async function main() {
  const env = await createPlaywrightVault(VAULT_FILES);
  try {
    const { context, page } = await env.openAppPage({ viewport: { width: 1440, height: 840 } });

    await recordChapter(page, '01', async (snap) => {
      await page.getByRole('button', { name: 'README.md', exact: true }).click();
      await page.locator('.doc h1', { hasText: 'Welcome to PageDex' }).waitFor();
      await page.locator('.mermaid-svg svg').waitFor({ timeout: 10000 });
      await snap('Markdown notes with Mermaid rendered in an isolated CSP frame', 1800);
      await page.locator('.doc a', { hasText: 'guides/architecture' }).click();
      await page.locator('.doc h1', { hasText: 'Architecture' }).waitFor();
      await snap('Wikilinks open in a new tab while keeping your reading position', 1800);
    });

    await recordChapter(page, '02', async (snap) => {
      await page.getByRole('button', { name: 'Note options' }).click();
      await page.locator('.more-menu').getByRole('button', { name: 'Raw' }).click();
      const editor = page.getByLabel('Raw Markdown editor');
      await editor.waitFor();
      await snap('Switch to Raw or WYSIWYG editing anytime', 1400);
      await editor.fill('# Architecture\n\nEdited live in PageDex.\n');
      await snap('Unsaved edits are tracked and protected across tab switches and reloads', 1600);
      await page.keyboard.press('ControlOrMeta+S');
      await page.waitForTimeout(400);
      await page.locator('.raw-editor-wrap .tiptap-toolbar').getByRole('button', { name: 'Preview' }).click();
      await page.locator('.doc').waitFor();
      await snap('Saved cleanly back to disk', 1400);
    });

    await recordChapter(page, '03', async (snap) => {
      await page.keyboard.press('ControlOrMeta+K');
      await page.locator('.switcher').waitFor();
      await snap('Quick Switcher finds files, headings, and commands instantly', 1500);
      await page.locator('.switcher-input').fill('shortcuts');
      await page.waitForTimeout(300);
      await snap('Jump straight to matching notes or text hits', 1400);
      await page.keyboard.press('Enter');
      await page.locator('.doc h1', { hasText: 'Keyboard Shortcuts' }).waitFor();
      await snap('Opened in your active workspace', 1400);
    });

    await recordChapter(page, '04', async (snap) => {
      await page.keyboard.press('ControlOrMeta+K');
      await page.locator('.switcher').waitFor();
      await page.locator('.switcher-input').fill('Open Settings');
      await page.waitForTimeout(200);
      await page.keyboard.press('Enter');
      await page.locator('.modal').waitFor();
      await snap('Customize typography, theme, auto-save, and outline layout', 1600);
      await page.keyboard.press('Escape');
      await snap('Everything runs locally on a single port', 1200);
    });

    await context.close();
  } finally {
    await env.cleanup();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
