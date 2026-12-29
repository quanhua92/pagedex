import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlaywrightVault } from './helpers/harness.js';

// Two ways the remembered reading position used to go wrong:
//   1. opening a blank new tab threw the outgoing tab's position away, because
//      the blank view was captured for that tab instead of the note on screen;
//   2. a Quick Switcher content hit for an already-open tab was dragged back to
//      the remembered position instead of landing on the match (the restore now
//      stands down for a jump, but see the skip note on that test).

function longReadme({ unique = '' } = {}) {
  const parts = ['# Project README', ''];
  for (let i = 1; i <= 120; i += 1) {
    if (unique && i === 100) {
      parts.push(`P100. The ${unique} protocol is explained here, far below the rest of the note.`);
    } else {
      parts.push(
        `P${i}. Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore.`
      );
    }
    parts.push('');
    if (i === 20) {
      parts.push('Jump to [[other]] from here.');
      parts.push('');
    }
  }
  return parts.join('\n');
}

// What the reader actually sees: the first block under the top of the viewport.
const topBlock = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('.content-scroll');
    if (!el) return { top: -1, first: null };
    const containerTop = el.getBoundingClientRect().top;
    const blocks = [...el.querySelectorAll('.doc > *')];
    const first = blocks.find((b) => b.getBoundingClientRect().bottom > containerTop + 1);
    return {
      top: Math.round(el.scrollTop),
      first: first ? (first.textContent || first.tagName).slice(0, 20) : null
    };
  });

// Where the matched paragraph sits relative to the visible area.
const matchState = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('.content-scroll');
    if (!el) return { found: false, visible: false, top: -1 };
    const box = el.getBoundingClientRect();
    const block = [...el.querySelectorAll('.doc > *')].find((b) => (b.textContent || '').startsWith('P100.'));
    if (!block) return { found: false, visible: false, top: Math.round(el.scrollTop) };
    const rect = block.getBoundingClientRect();
    return {
      found: true,
      visible: rect.top < box.bottom && rect.bottom > box.top,
      top: Math.round(el.scrollTop)
    };
  });

test('Opening a blank new tab keeps the position of the tab you left', async () => {
  const env = await createPlaywrightVault({
    'README.md': longReadme(),
    'other.md': '# Other\n\nShort note\n'
  });

  try {
    const { context, page, pageErrors } = await env.openAppPage();
    const tabs = page.locator('.desktop-tab');
    const doc = page.locator('.doc');

    await page.getByRole('button', { name: 'README.md', exact: true }).click();
    await doc.getByRole('heading', { name: 'Project README' }).waitFor();
    await page.waitForTimeout(300);

    // Read well down the note.
    await page.evaluate(() =>
      document.querySelector('.content-scroll').scrollTo({ top: 4000, behavior: 'instant' })
    );
    await page.waitForTimeout(400);
    const before = await topBlock(page);
    assert.ok(before.top > 1000, `expected a deep scroll position, got ${before.top}`);
    assert.match(before.first ?? '', /^P\d+\./, `expected a paragraph under the viewport top, got "${before.first}"`);

    // Open a fresh blank tab from the "+" control next to the tabs.
    await page.locator('.desktop-tab-add').click();
    await page.waitForFunction(() => document.querySelectorAll('.desktop-tab').length === 2);
    assert.equal(await tabs.count(), 2);
    await page.waitForTimeout(500);

    // Back to the note's tab: the same paragraph should be under the top again.
    await tabs.nth(0).click();
    await doc.getByRole('heading', { name: 'Project README' }).waitFor();
    await page.waitForTimeout(1500); // let the restore loop settle

    const after = await topBlock(page);
    assert.equal(
      after.first,
      before.first,
      `position lost across the blank tab: was "${before.first}" (scrollTop ${before.top}), now "${after.first}" (scrollTop ${after.top})`
    );

    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});

// Two things used to swallow this jump, both fixed:
//   * NoteViewer's jump effect ran on the intermediate render where the tab
//     already points at the target note but `content` is still '' — an empty
//     .doc, no match, so it cleared the query before the note rendered. The
//     query now carries its path and waits for that note;
//   * openFile's requestAnimationFrame then reset scrollTop to 0, cancelling the
//     smooth scrollIntoView to the mark. It now stands down for a jump.
test('A Quick Switcher content-search hit wins over the remembered position', async () => {
  const env = await createPlaywrightVault({
    'README.md': longReadme({ unique: 'zarquon' }),
    'other.md': '# Other\n\nShort note\n'
  });

  try {
    const { context, page, pageErrors } = await env.openAppPage();
    const tabs = page.locator('.desktop-tab');
    const doc = page.locator('.doc');

    await page.getByRole('button', { name: 'README.md', exact: true }).click();
    await doc.getByRole('heading', { name: 'Project README' }).waitFor();

    // Park the reader near paragraph 20, well away from the match at P100.
    // Centre the wikilink first so clicking it does not move the view.
    await page.evaluate(() => {
      const el = document.querySelector('.content-scroll');
      const a = [...el.querySelectorAll('.doc a')].find((x) => x.textContent.includes('other'));
      const top = a.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
      el.scrollTo({ top: Math.floor(top - el.clientHeight / 2), behavior: 'instant' });
    });
    await page.waitForTimeout(400);
    const remembered = await topBlock(page);
    assert.match(remembered.first ?? '', /^P\d+\./, `expected a paragraph, got "${remembered.first}"`);
    assert.ok(remembered.top > 200, `recorded scrollTop too small: ${remembered.top}`);

    // Leaving for a second tab is what stores that position.
    await page.locator('.doc a', { hasText: 'other' }).click();
    await doc.getByRole('heading', { name: 'Other' }).waitFor();
    assert.equal(await tabs.count(), 2);
    await page.waitForTimeout(400);

    // Quick Switcher, content search for the unique word.
    await page.keyboard.press('/');
    await page.locator('.switcher').waitFor();
    await page.locator('.switcher-input').fill('zarquon');
    const hit = page.locator('.switcher-item', { hasText: 'README.md' });
    await hit.locator('.switcher-snippet').waitFor({ timeout: 15000 });
    await hit.click();

    await doc.getByRole('heading', { name: 'Project README' }).waitFor();
    // The jump is a smooth scroll, so give it room to arrive.
    await page.waitForFunction(
      () => {
        const el = document.querySelector('.content-scroll');
        if (!el) return false;
        const box = el.getBoundingClientRect();
        const block = [...el.querySelectorAll('.doc > *')].find((b) => (b.textContent || '').startsWith('P100.'));
        if (!block) return false;
        const rect = block.getBoundingClientRect();
        return rect.top < box.bottom && rect.bottom > box.top;
      },
      undefined,
      { timeout: 10000 }
    );

    // And it has to stay there: the restore loop must not pull it back later.
    await page.waitForTimeout(2000);
    const settled = await matchState(page);
    const end = await topBlock(page);
    assert.ok(settled.found, 'the matched paragraph P100 is not in the note');
    assert.ok(
      settled.visible,
      `view left the search match: scrollTop ${settled.top}, top block "${end.first}"`
    );
    assert.notEqual(
      end.first,
      remembered.first,
      `remembered position won over the search match: back at "${end.first}" (scrollTop ${end.top})`
    );

    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});
