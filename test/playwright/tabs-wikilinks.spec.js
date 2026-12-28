import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlaywrightVault } from './helpers/harness.js';

test('Wikilinks navigate notes and desktop tabs switch and close cleanly to New tab', async () => {
  const env = await createPlaywrightVault({
    'README.md': '# Home\n\nSee [[guides/setup]] for details.\n',
    'guides/setup.md': '# Setup Guide\n\nStep 1: Ready\n',
    'notes/extra.md': '# Extra Note\n\nSecond tab content\n'
  });

  try {
    const { context, page, pageErrors } = await env.openAppPage();

    const tabs = page.locator('.desktop-tab');

    // Open README.md and follow [[guides/setup]] wikilink -> opens in a NEW tab
    await page.getByRole('button', { name: 'README.md', exact: true }).click();
    await page.locator('.doc').getByRole('heading', { name: 'Home' }).waitFor();
    assert.equal(await tabs.count(), 1);
    await page.locator('.doc a', { hasText: 'guides/setup' }).click();
    await page.locator('.doc').getByRole('heading', { name: 'Setup Guide' }).waitFor();
    assert.equal(await tabs.count(), 2);
    assert.match((await tabs.nth(0).textContent()) || '', /README/);
    assert.match((await tabs.nth(1).textContent()) || '', /setup/);

    // Back on README, clicking the same wikilink switches to the existing tab (no duplicate)
    await tabs.nth(0).click();
    await page.locator('.doc').getByRole('heading', { name: 'Home' }).waitFor();
    await page.locator('.doc a', { hasText: 'guides/setup' }).click();
    await page.locator('.doc').getByRole('heading', { name: 'Setup Guide' }).waitFor();
    assert.equal(await tabs.count(), 2);

    // Open notes/extra.md in a new tab via row 3-dot menu
    await page.getByRole('button', { name: 'Actions for extra.md' }).click();
    await page.getByRole('button', { name: 'Open in new tab', exact: true }).click();
    await page.locator('.doc').getByRole('heading', { name: 'Extra Note' }).waitFor();
    assert.equal(await tabs.count(), 3);

    // Switch back to the setup tab
    await tabs.nth(1).click();
    await page.locator('.doc').getByRole('heading', { name: 'Setup Guide' }).waitFor();

    // Close the extra tab, then the rest -> returns to New tab (does not auto-open README)
    await tabs.nth(2).locator('.desktop-tab-close').click();
    assert.equal(await tabs.count(), 2);

    await tabs.nth(1).locator('.desktop-tab-close').click();
    assert.equal(await tabs.count(), 1);

    await tabs.nth(0).locator('.desktop-tab-close').click();
    await page.locator('.new-tab-view').waitFor();
    assert.equal(await page.locator('.doc').count(), 0);
    assert.equal(pageErrors.length, 0);

    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('Double-clicking a sidebar file opens it in a new tab without replacing active tab', async () => {
  const env = await createPlaywrightVault({
    'README.md': '# Home\n\nFirst tab\n',
    'notes/second.md': '# Second Note\n\nOpened via double click\n'
  });

  try {
    const { context, page, pageErrors } = await env.openAppPage();

    // Single-click README.md -> opens in active tab
    await page.getByRole('button', { name: 'README.md', exact: true }).click();
    await page.locator('.doc').getByRole('heading', { name: 'Home' }).waitFor();

    const tabs = page.locator('.desktop-tab');
    assert.equal(await tabs.count(), 1);

    // Double-click second.md -> opens in a new tab, keeping README tab intact
    await page.getByRole('button', { name: 'second.md', exact: true }).dblclick();
    await page.locator('.doc').getByRole('heading', { name: 'Second Note' }).waitFor();
    assert.equal(await tabs.count(), 2);
    assert.match((await tabs.nth(0).textContent()) || '', /README/);
    assert.match((await tabs.nth(1).textContent()) || '', /second/);
    assert.equal(pageErrors.length, 0);

    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('Tab right-click context menu supports Close, Close Others, and Close All', async () => {
  const env = await createPlaywrightVault({
    'notes/one.md': '# One\n\nFirst\n',
    'notes/two.md': '# Two\n\nSecond\n',
    'notes/three.md': '# Three\n\nThird\n'
  });

  try {
    const { context, page, pageErrors } = await env.openAppPage();

    await page.getByRole('button', { name: 'one.md', exact: true }).click();
    await page.locator('.doc').getByRole('heading', { name: 'One' }).waitFor();
    await page.getByRole('button', { name: 'two.md', exact: true }).dblclick();
    await page.locator('.doc').getByRole('heading', { name: 'Two' }).waitFor();
    await page.getByRole('button', { name: 'three.md', exact: true }).dblclick();
    await page.locator('.doc').getByRole('heading', { name: 'Three' }).waitFor();

    const tabs = page.locator('.desktop-tab');
    assert.equal(await tabs.count(), 3);

    // Right-click tab 2 -> Close Others -> keeps only "two" and switches to it
    await tabs.nth(1).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Close Others' }).click();
    assert.equal(await tabs.count(), 1);
    await page.locator('.doc').getByRole('heading', { name: 'Two' }).waitFor();

    // Open another tab, then right-click -> Close on the first tab
    await page.getByRole('button', { name: 'one.md', exact: true }).dblclick();
    await page.locator('.doc').getByRole('heading', { name: 'One' }).waitFor();
    assert.equal(await tabs.count(), 2);

    await tabs.nth(0).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Close', exact: true }).click();
    assert.equal(await tabs.count(), 1);
    assert.match((await tabs.nth(0).textContent()) || '', /one/);

    // Open another tab, then right-click -> Close All -> returns to New tab
    await page.getByRole('button', { name: 'three.md', exact: true }).dblclick();
    await page.locator('.doc').getByRole('heading', { name: 'Three' }).waitFor();
    assert.equal(await tabs.count(), 2);

    await tabs.nth(0).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Close All' }).click();
    await page.locator('.new-tab-view').waitFor();
    assert.equal(await tabs.count(), 1);
    assert.equal(pageErrors.length, 0);

    await context.close();
  } finally {
    await env.cleanup();
  }
});
