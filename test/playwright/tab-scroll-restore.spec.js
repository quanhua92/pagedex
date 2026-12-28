import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import test from 'node:test';
import { createPlaywrightVault } from './helpers/harness.js';

// Optional: set PAGEDEX_SHOT_DIR to save screenshots while debugging. Off by default (CI).
const SHOT_DIR = process.env.PAGEDEX_SHOT_DIR || '';

async function shot(page, name) {
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/${name}.png` });
}

function longReadme() {
  const parts = ['# README', ''];
  for (let i = 1; i <= 120; i += 1) {
    parts.push(`Paragraph ${i}. Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor.`);
    parts.push('');
    if (i === 60) {
      parts.push('Jump to [[other]] from here.');
      parts.push('');
    }
  }
  return parts.join('\n');
}

const getTop = (page) => page.evaluate(() => document.querySelector('.content-scroll')?.scrollTop ?? -1);

async function waitForTop(page, expected, label) {
  try {
    await page.waitForFunction(
      (want) => {
        const el = document.querySelector('.content-scroll');
        return !!el && Math.abs(el.scrollTop - want) <= 5;
      },
      expected,
      { timeout: 5000 }
    );
  } catch {
    assert.fail(`${label}: expected scrollTop ~${expected}, actual ${await getTop(page)}`);
  }
}

test('Each tab remembers its scroll position across switches and closes', async () => {
  if (SHOT_DIR) await mkdir(SHOT_DIR, { recursive: true });
  const env = await createPlaywrightVault({
    'README.md': longReadme(),
    'other.md': '# Other\n\nShort note\n'
  });

  try {
    const { context, page, pageErrors } = await env.openAppPage();
    const tabs = page.locator('.desktop-tab');
    const doc = page.locator('.doc');

    await page.getByRole('button', { name: 'README.md', exact: true }).click();
    await doc.getByRole('heading', { name: 'README' }).waitFor();

    // Scroll so the wikilink (paragraph ~60, about mid-page) sits in the middle of the viewport
    await page.evaluate(() => {
      const el = document.querySelector('.content-scroll');
      const a = [...el.querySelectorAll('.doc a')].find((x) => x.textContent.includes('other'));
      const top = a.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
      el.scrollTo({ top: Math.floor(top - el.clientHeight / 2), behavior: 'instant' });
    });
    await page.waitForTimeout(400);
    const expected = await getTop(page);
    assert.ok(expected > 200, `recorded scrollTop too small: ${expected}`);
    await shot(page, '1-before-link');

    const link = page.locator('.doc a', { hasText: 'other' });
    await link.click();
    await doc.getByRole('heading', { name: 'Other' }).waitFor();
    assert.equal(await tabs.count(), 2);
    await waitForTop(page, 0, 'new tab');
    await shot(page, '2-new-tab');

    // Back to tab 0
    await tabs.nth(0).click();
    await doc.getByRole('heading', { name: 'README' }).waitFor();
    await waitForTop(page, expected, 'return to tab 0');
    await shot(page, '3-after-return');

    // Switch to tab 1 and back again
    await tabs.nth(1).click();
    await doc.getByRole('heading', { name: 'Other' }).waitFor();
    await waitForTop(page, 0, 'tab 1 again');
    await tabs.nth(0).click();
    await doc.getByRole('heading', { name: 'README' }).waitFor();
    await waitForTop(page, expected, 'second return to tab 0');

    // Close tab 1 while on tab 0: position is kept
    await tabs.nth(1).locator('.desktop-tab-close').click();
    assert.equal(await tabs.count(), 1);
    await doc.getByRole('heading', { name: 'README' }).waitFor();
    await waitForTop(page, expected, 'after closing tab 1');

    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});
