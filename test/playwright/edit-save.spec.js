import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createPlaywrightVault } from './helpers/harness.js';

test('Edit mode renders existing content, saves edits to disk, and round-trips to Preview', async () => {
  const env = await createPlaywrightVault({
    'notes/hello.md': '# Hello Note\n\nInitial body\n'
  });

  try {
    const { context, page, pageErrors } = await env.openAppPage();

    await page.getByRole('button', { name: 'hello.md', exact: true }).click();
    await page.locator('.doc').getByRole('heading', { name: 'Hello Note' }).waitFor();

    // Switch to Edit mode via Note options
    await page.getByRole('button', { name: 'Note options' }).click();
    await page.locator('.more-menu').getByRole('button', { name: 'Edit' }).click();

    const editor = page.locator('.tiptap-body .ProseMirror');
    await editor.waitFor();
    await page.waitForFunction(
      () => document.querySelector('.tiptap-body .ProseMirror')?.textContent?.includes('Initial body')
    );

    // Append text and save
    await editor.click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Appended line');
    await page.keyboard.press('Enter');

    // Toggle a code block and set language to mermaid via select
    await page.locator('.tiptap-toolbar').getByRole('button', { name: 'Code' }).click();
    const langSelect = page.getByLabel('Code block language');
    await langSelect.waitFor();
    await langSelect.selectOption('mermaid');
    await editor.locator('pre').click();
    await page.keyboard.type('graph TD; A-->B;');

    const saveBtn = page.locator('.tiptap-toolbar').getByRole('button', { name: 'Save *' });
    await saveBtn.waitFor();
    await saveBtn.click();
    await page.locator('.tiptap-toolbar').getByRole('button', { name: 'Saved' }).waitFor();

    // Switch back to Preview via topbar Eye toggle and verify content + mermaid SVG + disk persistence
    await page.getByRole('button', { name: 'Switch to preview' }).click();
    await page.locator('.doc').getByText('Appended line').waitFor();
    await page.locator('.doc .mermaid-svg svg').waitFor();
    await page.getByRole('button', { name: 'Edit note' }).waitFor();

    const diskContent = fs.readFileSync(path.join(env.vaultDir, 'notes/hello.md'), 'utf8');
    assert.match(diskContent, /Appended line/);
    assert.match(diskContent, /```mermaid/);
    assert.equal(pageErrors.length, 0);

    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('Raw mode edits Markdown directly, saves to disk, and renders in Preview', async () => {
  const env = await createPlaywrightVault({
    'notes/raw-test.md': '# Raw Note\n\nOriginal line\n'
  });

  try {
    const { context, page, pageErrors } = await env.openAppPage();

    await page.getByRole('button', { name: 'raw-test.md', exact: true }).click();
    await page.locator('.doc').getByRole('heading', { name: 'Raw Note' }).waitFor();

    // Switch to Raw mode via Note options
    await page.getByRole('button', { name: 'Note options' }).click();
    await page.locator('.more-menu').getByRole('button', { name: 'Raw' }).click();

    const textarea = page.getByLabel('Raw Markdown editor');
    await textarea.waitFor();
    await textarea.fill('# Raw Note\n\n## Added Raw Heading\n\nEdited in raw mode\n');

    const saveBtn = page.locator('.raw-editor-wrap .tiptap-toolbar').getByRole('button', { name: 'Save *' });
    await saveBtn.waitFor();
    await saveBtn.click();
    await page.locator('.raw-editor-wrap .tiptap-toolbar').getByRole('button', { name: 'Saved' }).waitFor();

    // Toolbar toggle: Raw -> Edit -> Raw
    await page.locator('.raw-editor-wrap .tiptap-toolbar').getByRole('button', { name: 'Edit' }).click();
    await page.locator('.tiptap-body .ProseMirror').waitFor();
    await page.locator('.tiptap-toolbar').getByRole('button', { name: 'Raw' }).click();
    await page.getByLabel('Raw Markdown editor').waitFor();

    // Switch back to Preview and verify rendered heading + disk persistence
    await page.getByRole('button', { name: 'Note options' }).click();
    await page.locator('.more-menu').getByRole('button', { name: 'Preview' }).click();
    await page.locator('.doc').getByRole('heading', { name: 'Added Raw Heading' }).waitFor();
    await page.locator('.doc').getByText('Edited in raw mode').waitFor();

    const diskContent = fs.readFileSync(path.join(env.vaultDir, 'notes/raw-test.md'), 'utf8');
    assert.match(diskContent, /## Added Raw Heading/);
    assert.equal(pageErrors.length, 0);

    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('Auto-save is configurable in SettingsModal, saves on interval, and respects toggle off', async () => {
  const env = await createPlaywrightVault({
    'notes/autosave.md': '# Auto Save\n\nInitial text\n'
  });

  try {
    const { context, page, pageErrors } = await env.openAppPage();

    // Open SettingsModal and verify default ON + 10s slider
    await page.locator('.new-tab-view').getByRole('button', { name: 'Settings' }).click();
    const modal = page.locator('.modal');
    await modal.waitFor();
    const autoSaveToggle = modal.getByLabel('Auto-save edits');
    assert.equal(await autoSaveToggle.isChecked(), true);
    const intervalSlider = modal.locator('#auto-save-interval');
    assert.equal(await intervalSlider.inputValue(), '10');

    // Set interval to 1s via slider for fast verification
    await intervalSlider.fill('1');
    await modal.getByText('Auto-save interval: 1s').waitFor();
    await modal.getByRole('button', { name: 'Done' }).click();
    await page.waitForFunction(() => !document.querySelector('.modal'));

    // Edit in Raw mode without clicking Save and verify periodic auto-save persists to disk
    await page.getByRole('button', { name: 'autosave.md', exact: true }).click();
    await page.locator('.doc').getByRole('heading', { name: 'Auto Save' }).waitFor();
    await page.getByRole('button', { name: 'Note options' }).click();
    await page.locator('.more-menu').getByRole('button', { name: 'Raw' }).click();

    const textarea = page.getByLabel('Raw Markdown editor');
    await textarea.waitFor();
    await textarea.fill('# Auto Save\n\nSaved automatically\n');

    await page.locator('.raw-editor-wrap .tiptap-toolbar').getByRole('button', { name: 'Save *' }).waitFor();
    await page.locator('.raw-editor-wrap .tiptap-toolbar').getByRole('button', { name: 'Saved' }).waitFor({
      timeout: 5000
    });

    const savedDisk = fs.readFileSync(path.join(env.vaultDir, 'notes/autosave.md'), 'utf8');
    assert.match(savedDisk, /Saved automatically/);

    // Disable auto-save via SettingsModal (from a new tab) and verify edits stay dirty
    await page.getByRole('button', { name: '+' }).click();
    await page.locator('.new-tab-view').getByRole('button', { name: 'Settings' }).click();
    await modal.waitFor();
    await autoSaveToggle.uncheck();
    assert.equal(await intervalSlider.count(), 0);
    await modal.getByRole('button', { name: 'Done' }).click();
    await page.waitForFunction(() => !document.querySelector('.modal'));

    // Switch back to autosave tab (still in Raw mode) and wait for file to finish loading
    await page.locator('.desktop-tab', { hasText: 'autosave' }).click();
    await textarea.waitFor();
    await page.waitForFunction(
      () => document.querySelector('.raw-textarea')?.value?.includes('Saved automatically')
    );

    await textarea.fill('# Auto Save\n\nManual only change\n');
    await page.locator('.raw-editor-wrap .tiptap-toolbar').getByRole('button', { name: 'Save *' }).waitFor();
    await page.waitForTimeout(1600);
    assert.equal(
      await page.locator('.raw-editor-wrap .tiptap-toolbar').getByRole('button', { name: 'Save *' }).count(),
      1
    );
    const unchangedDisk = fs.readFileSync(path.join(env.vaultDir, 'notes/autosave.md'), 'utf8');
    assert.doesNotMatch(unchangedDisk, /Manual only change/);
    assert.equal(pageErrors.length, 0);

    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('Auto-save flushes dirty edits when leaving Edit mode to Preview', async () => {
  const env = await createPlaywrightVault({
    'notes/flush.md': '# Flush Test\n\nBefore edit\n'
  });

  try {
    const { context, page, pageErrors } = await env.openAppPage();

    await page.getByRole('button', { name: 'flush.md', exact: true }).click();
    await page.locator('.doc').getByRole('heading', { name: 'Flush Test' }).waitFor();
    await page.getByRole('button', { name: 'Edit note' }).click();

    const editor = page.locator('.tiptap-body .ProseMirror');
    await editor.waitFor();
    await page.waitForFunction(
      () => document.querySelector('.tiptap-body .ProseMirror')?.textContent?.includes('Before edit')
    );

    await editor.click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Flushed on preview switch');

    await page.locator('.tiptap-toolbar').getByRole('button', { name: 'Save *' }).waitFor();
    // Switch straight to Preview without clicking Save (10s timer has not fired yet)
    await page.getByRole('button', { name: 'Switch to preview' }).click();
    await page.locator('.doc').getByText('Flushed on preview switch').waitFor();

    const diskContent = fs.readFileSync(path.join(env.vaultDir, 'notes/flush.md'), 'utf8');
    assert.match(diskContent, /Flushed on preview switch/);
    assert.equal(pageErrors.length, 0);

    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('Refresh note button reloads content from disk and confirms when dirty', async () => {
  const env = await createPlaywrightVault({
    'notes/refresh.md': '# Refresh Test\n\nOriginal content\n'
  });

  try {
    const { context, page, pageErrors } = await env.openAppPage();

    await page.getByRole('button', { name: 'refresh.md', exact: true }).click();
    await page.locator('.doc').getByText('Original content').waitFor();

    // Update file on disk and click Refresh note
    fs.writeFileSync(
      path.join(env.vaultDir, 'notes/refresh.md'),
      '# Refresh Test\n\nUpdated from disk\n'
    );
    await page.getByRole('button', { name: 'Refresh note' }).click();
    await page.locator('.doc').getByText('Updated from disk').waitFor();

    // Enter Raw mode, make a dirty edit, dismiss confirm -> keeps dirty edit
    await page.getByRole('button', { name: 'Note options' }).click();
    await page.locator('.more-menu').getByRole('button', { name: 'Raw' }).click();
    const textarea = page.getByLabel('Raw Markdown editor');
    await textarea.waitFor();
    await textarea.fill('# Refresh Test\n\nUnsaved local edit\n');
    await page.locator('.raw-editor-wrap .tiptap-toolbar').getByRole('button', { name: 'Save *' }).waitFor();

    page.once('dialog', (d) => d.dismiss());
    await page.getByRole('button', { name: 'Refresh note' }).click();
    assert.match(await textarea.inputValue(), /Unsaved local edit/);

    // Accept confirm -> discards dirty edit and reloads disk content
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Refresh note' }).click();
    await page.waitForFunction(
      () => document.querySelector('.raw-textarea')?.value?.includes('Updated from disk')
    );

    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('Discard button reverts unsaved edits in both Edit and Raw modes', async () => {
  const env = await createPlaywrightVault({
    'notes/discard.md': '# Discard Test\n\nSaved body\n'
  });

  try {
    const { context, page, pageErrors } = await env.openAppPage();

    await page.getByRole('button', { name: 'discard.md', exact: true }).click();
    await page.locator('.doc').getByRole('heading', { name: 'Discard Test' }).waitFor();

    // Edit mode: Discard only appears when dirty, and reverts Tiptap content
    await page.getByRole('button', { name: 'Edit note' }).click();
    const editor = page.locator('.tiptap-body .ProseMirror');
    await editor.waitFor();
    await page.waitForFunction(
      () => document.querySelector('.tiptap-body .ProseMirror')?.textContent?.includes('Saved body')
    );
    const tiptapToolbar = page.locator('.tiptap-toolbar');
    assert.equal(await tiptapToolbar.getByRole('button', { name: 'Discard' }).count(), 0);

    await editor.click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Temporary WYSIWYG edit');

    await tiptapToolbar.getByRole('button', { name: 'Save *' }).waitFor();
    // First click arms inline Confirm? without discarding
    await tiptapToolbar.getByRole('button', { name: 'Discard' }).click();
    await tiptapToolbar.getByRole('button', { name: 'Confirm?' }).waitFor();
    assert.equal(await tiptapToolbar.getByRole('button', { name: 'Save *' }).count(), 1);

    // Second click discards and reverts Tiptap content
    await tiptapToolbar.getByRole('button', { name: 'Confirm?' }).click();
    await tiptapToolbar.getByRole('button', { name: 'Saved' }).waitFor();
    assert.equal(await tiptapToolbar.getByRole('button', { name: 'Discard' }).count(), 0);
    await page.waitForFunction(
      () => !document.querySelector('.tiptap-body .ProseMirror')?.textContent?.includes('Temporary WYSIWYG edit')
    );

    // Raw mode: 2-click Discard reverts textarea back to saved content
    await tiptapToolbar.getByRole('button', { name: 'Raw' }).click();
    const textarea = page.getByLabel('Raw Markdown editor');
    await textarea.waitFor();
    const rawToolbar = page.locator('.raw-editor-wrap .tiptap-toolbar');
    assert.equal(await rawToolbar.getByRole('button', { name: 'Discard' }).count(), 0);

    await textarea.fill('# Discard Test\n\nTemporary raw edit\n');
    await rawToolbar.getByRole('button', { name: 'Save *' }).waitFor();
    await rawToolbar.getByRole('button', { name: 'Discard' }).click();
    await rawToolbar.getByRole('button', { name: 'Confirm?' }).click();
    await rawToolbar.getByRole('button', { name: 'Saved' }).waitFor();
    assert.equal(await rawToolbar.getByRole('button', { name: 'Discard' }).count(), 0);
    assert.equal(await textarea.inputValue(), '# Discard Test\n\nSaved body\n');

    const diskContent = fs.readFileSync(path.join(env.vaultDir, 'notes/discard.md'), 'utf8');
    assert.equal(diskContent, '# Discard Test\n\nSaved body\n');
    assert.equal(pageErrors.length, 0);

    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('RawEditor supports multi-line Tab / Shift+Tab without jumping scroll', async () => {
  const filler = Array.from({ length: 60 }, (_, i) => `Line ${i + 1}`).join('\n');
  const snippet = [
    '# 1. Install',
    '    sudo apt update',
    '    sudo ufw enable'
  ].join('\n');
  const env = await createPlaywrightVault({
    'notes/indent.md': `${filler}\n\n${snippet}\n`
  });

  try {
    const { context, page, pageErrors } = await env.openAppPage();

    await page.getByRole('button', { name: 'indent.md', exact: true }).click();
    await page.locator('.doc').getByText('Line 1').waitFor();
    await page.getByRole('button', { name: 'Note options' }).click();
    await page.locator('.more-menu').getByRole('button', { name: 'Raw' }).click();

    const textarea = page.getByLabel('Raw Markdown editor');
    await textarea.waitFor();
    await page.waitForFunction(
      () => document.querySelector('.raw-textarea')?.value?.includes('sudo ufw enable')
    );

    // Scroll down near bottom, select the 3-line snippet, and Shift+Tab twice
    const scrollBefore = await page.evaluate(() => {
      const scroller = document.querySelector('.content-scroll');
      const ta = document.querySelector('.raw-textarea');
      const start = ta.value.indexOf('# 1. Install');
      const end = ta.value.indexOf('sudo ufw enable') + 'sudo ufw enable'.length;
      ta.focus({ preventScroll: true });
      ta.setSelectionRange(start, end);
      scroller.scrollTop = scroller.scrollHeight;
      return scroller.scrollTop;
    });
    assert.ok(scrollBefore > 100, `Expected scrolled position > 100, got ${scrollBefore}`);

    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Tab');

    const afterUnindent = await page.evaluate(() => ({
      value: document.querySelector('.raw-textarea')?.value || '',
      scrollTop: document.querySelector('.content-scroll')?.scrollTop ?? 0
    }));
    assert.match(afterUnindent.value, /# 1\. Install\nsudo apt update\nsudo ufw enable/);
    assert.ok(
      Math.abs(afterUnindent.scrollTop - scrollBefore) < 30,
      `Expected scroll not to jump (before=${scrollBefore}, after=${afterUnindent.scrollTop})`
    );

    // Pressing Tab with the same multi-line selection re-indents all 3 lines instead of wiping them
    await page.keyboard.press('Tab');
    const afterIndent = await textarea.inputValue();
    assert.match(afterIndent, /  # 1\. Install\n  sudo apt update\n  sudo ufw enable/);
    assert.equal(pageErrors.length, 0);

    await context.close();
  } finally {
    await env.cleanup();
  }
});
