import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlaywrightVault } from './helpers/harness.js';

// The sidebar is a fixed grid track and the outline panel has a fixed width, so
// at a narrow window their stored widths could add up to more than the window
// and the note column absorbed the whole deficit — collapsing to a few pixels,
// one character per line.

const NOTE = ['# Component notes', '']
  .concat(Array.from({ length: 40 }, (_, i) => `P${i + 1}. One component at a time, with a deeper dive.\n`))
  .join('\n');

const WIDTHS = [1600, 1280, 1100, 1000, 961, 900, 820, 769, 700, 600, 500, 420];
const MIN_DOC_WIDTH = 250;

const measure = (page) =>
  page.evaluate(() => {
    const width = (sel) => {
      const el = document.querySelector(sel);
      return el ? Math.round(el.getBoundingClientRect().width) : null;
    };
    return { doc: width('.doc'), scroll: width('.content-scroll'), win: window.innerWidth };
  });

async function sweep(page, label) {
  for (const w of WIDTHS) {
    await page.setViewportSize({ width: w, height: 800 });
    await page.waitForTimeout(150);
    const m = await measure(page);
    assert.ok(
      m.doc !== null && m.doc >= MIN_DOC_WIDTH,
      `${label}: at window ${w}px the note column is ${m.doc}px (scroll ${m.scroll}px)`
    );
  }
}

test('The note column stays readable at every window width', async () => {
  const env = await createPlaywrightVault({ 'README.md': NOTE });

  try {
    const { context, page, pageErrors } = await env.openAppPage();
    await page.getByRole('button', { name: 'README.md', exact: true }).click();
    await page.locator('.doc').getByRole('heading', { name: 'Component notes' }).waitFor();

    await sweep(page, 'default panel widths');

    // Now with both side panels dragged out to their maximum, which is what made
    // the note collapse to a single character per line.
    await page.setViewportSize({ width: 1600, height: 800 });
    await page.evaluate(() => {
      localStorage.setItem('pagedex-sidebar-width', '480');
      localStorage.setItem('pagedex-outline-width', '440');
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('.doc').getByRole('heading', { name: 'Component notes' }).waitFor();

    await sweep(page, 'panels widened to the maximum');

    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('The note column survives a resize with both side panels closed', async () => {
  const env = await createPlaywrightVault({ 'README.md': NOTE });

  try {
    const { context, page, pageErrors } = await env.openAppPage();
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(() => {
      localStorage.setItem('vault-settings', JSON.stringify({ outlinePosition: 'hidden' }));
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'README.md', exact: true }).click();
    await page.locator('.doc').getByRole('heading', { name: 'Component notes' }).waitFor();

    // Collapse the sidebar too, so neither panel is on screen.
    await page.keyboard.press('Control+\\');
    await page.waitForTimeout(250);
    assert.ok(
      await page.evaluate(() => document.querySelector('.app')?.classList.contains('sidebar-collapsed')),
      'the sidebar did not collapse'
    );

    // Below 768px the sidebar becomes a fixed overlay and takes no grid track.
    // The collapsed rule used to keep a zero-width first track, and the note
    // was placed in it.
    await sweep(page, 'sidebar collapsed and outline hidden');

    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});
