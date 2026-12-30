import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlaywrightVault } from './helpers/harness.js';

test('Isolated Mermaid frame renders diagrams and skips diagrams marked as frozen', async () => {
  const diagram = 'graph LR\n  A[Start] --> B[End]';
  const env = await createPlaywrightVault({
    'diagram.md': `# Diagram\n\n\`\`\`mermaid\n${diagram}\n\`\`\`\n`
  });

  try {
    const { context, page, pageErrors } = await env.openAppPage();

    await page.getByRole('button', { name: 'diagram.md', exact: true }).click();
    await page.locator('.mermaid-svg svg').waitFor({ timeout: 10000 });
    assert.equal(await page.locator('.mermaid-svg svg').count(), 1);

    // Pre-seed a freeze mark (>10s old) for the same diagram source, then reload
    await page.evaluate((src) => {
      let sum = 0;
      for (let i = 0; i < src.length; i += 1) sum = (sum * 31 + src.charCodeAt(i)) | 0;
      const mark = `pagedex:drawing:${src.length}:${sum >>> 0}`;
      localStorage.setItem(mark, String(Date.now() - 30_000));
    }, diagram);

    await page.reload();
    await page.locator('.mermaid-error').waitFor({ timeout: 10000 });
    assert.match(await page.locator('.mermaid-error').textContent(), /previously froze/i);

    await page.getByRole('button', { name: 'Render anyway' }).click();
    await page.locator('.mermaid-svg svg').waitFor({ timeout: 10000 });
    assert.equal(await page.locator('.mermaid-svg svg').count(), 1);

    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('Browser Back closes open modal without leaving the current note', async () => {
  const env = await createPlaywrightVault({
    'README.md': '# Home\n\nHello world.\n'
  });

  try {
    const { context, page, pageErrors } = await env.openAppPage();

    await page.getByRole('button', { name: 'README.md', exact: true }).click();
    await page.locator('.doc h1', { hasText: 'Home' }).waitFor();

    await page.keyboard.press('ControlOrMeta+K');
    await page.locator('.switcher').waitFor();
    assert.equal(await page.locator('.switcher').count(), 1);

    await page.goBack();
    await page.locator('.switcher').waitFor({ state: 'detached', timeout: 5000 });
    assert.equal(await page.locator('.doc h1', { hasText: 'Home' }).count(), 1);

    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('Unsaved edits with auto-save off guard against tab switching', async () => {
  const env = await createPlaywrightVault({
    'first.md': '# First\n\nOriginal text.\n',
    'second.md': '# Second\n\nOther note.\n'
  });

  try {
    const { context, page, pageErrors } = await env.openAppPage();

    // Disable auto-save in settings so switching tabs prompts instead of auto-flushing
    await page.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('vault-settings') || '{}');
      localStorage.setItem('vault-settings', JSON.stringify({ ...cur, autoSave: false }));
    });
    await page.reload();

    await page.getByRole('button', { name: 'first.md', exact: true }).click();
    await page.locator('.doc h1', { hasText: 'First' }).waitFor();

    await page.getByRole('button', { name: 'Note options' }).click();
    await page.locator('.more-menu').getByRole('button', { name: 'Raw' }).click();
    const editor = page.getByLabel('Raw Markdown editor');
    await editor.waitFor();
    await editor.fill('# First\n\nUnsaved edits here.\n');

    let confirmSeen = '';
    page.once('dialog', async (dialog) => {
      confirmSeen = dialog.message();
      await dialog.dismiss();
    });

    await page.getByRole('button', { name: 'second.md', exact: true }).click();
    await page.waitForTimeout(300);

    assert.match(confirmSeen, /unsaved changes/i);
    assert.equal(await editor.inputValue(), '# First\n\nUnsaved edits here.\n');

    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});
