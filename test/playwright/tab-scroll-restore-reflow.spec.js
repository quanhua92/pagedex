import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import zlib from 'node:zlib';
import test from 'node:test';
import { createPlaywrightVault } from './helpers/harness.js';

// A note whose height is NOT final at first paint: a mermaid diagram starts as a
// short code block and becomes a tall SVG a second later, and images have no
// intrinsic size until they decode. Restoring a raw pixel offset into that
// half-settled layout lands the reader several paragraphs off.

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function makePng(width, height) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // grayscale
  const raw = Buffer.alloc((width + 1) * height, 0x80);
  for (let y = 0; y < height; y += 1) raw[y * (width + 1)] = 0; // filter byte per row
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function longReadme() {
  const parts = ['# Project README', ''];
  for (let i = 1; i <= 120; i += 1) {
    parts.push(
      `P${i}. Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam quis nostrud.`
    );
    parts.push('');
    if (i === 10 || i === 25 || i === 40) {
      parts.push(`![screenshot ${i}](shot.png)`);
      parts.push('');
    }
    if (i === 30) {
      parts.push('```mermaid');
      parts.push('graph TD');
      for (let n = 1; n <= 8; n += 1) parts.push(`  A${n}[Step ${n}] --> A${n + 1}[Step ${n + 1}]`);
      parts.push('```');
      parts.push('');
    }
    if (i === 70) {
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

test('Returning to a tab keeps the same paragraph when the note re-renders late content', async () => {
  const env = await createPlaywrightVault({
    'README.md': longReadme(),
    'other.md': '# Other\n\nShort note\n'
  });
  writeFileSync(`${env.vaultDir}/shot.png`, makePng(1200, 800));

  try {
    const { context, page, pageErrors } = await env.openAppPage();
    const tabs = page.locator('.desktop-tab');
    const doc = page.locator('.doc');

    await page.getByRole('button', { name: 'README.md', exact: true }).click();
    await doc.getByRole('heading', { name: 'Project README' }).waitFor();
    await page.locator('.mermaid-svg').waitFor({ timeout: 15000 });
    await page.waitForTimeout(500);

    // Read down to the wikilink, as a user would.
    await page.evaluate(() => {
      const el = document.querySelector('.content-scroll');
      const a = [...el.querySelectorAll('.doc a')].find((x) => x.textContent.includes('other'));
      const top = a.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
      el.scrollTo({ top: Math.floor(top - el.clientHeight / 2), behavior: 'instant' });
    });
    await page.waitForTimeout(400);
    const before = await topBlock(page);
    assert.ok(before.top > 1000, `expected a deep scroll position, got ${before.top}`);

    // Open the link in a new tab, then come back.
    await page.locator('.doc a', { hasText: 'other' }).click();
    await doc.getByRole('heading', { name: 'Other' }).waitFor();
    assert.equal(await tabs.count(), 2);
    await page.waitForTimeout(400);

    await tabs.nth(0).click();
    await doc.getByRole('heading', { name: 'Project README' }).waitFor();
    await page.locator('.mermaid-svg').waitFor({ timeout: 15000 });
    await page.waitForTimeout(2000); // let the layout fully settle

    const after = await topBlock(page);
    assert.equal(
      after.first,
      before.first,
      `top block drifted: was "${before.first}" (scrollTop ${before.top}), now "${after.first}" (scrollTop ${after.top})`
    );

    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('Repeated tab round trips do not accumulate drift', async () => {
  const env = await createPlaywrightVault({
    'README.md': longReadme(),
    'other.md': '# Other\n\nShort note\n'
  });
  writeFileSync(`${env.vaultDir}/shot.png`, makePng(1200, 800));

  try {
    const { context, page, pageErrors } = await env.openAppPage();
    const tabs = page.locator('.desktop-tab');
    const doc = page.locator('.doc');

    await page.getByRole('button', { name: 'README.md', exact: true }).click();
    await doc.getByRole('heading', { name: 'Project README' }).waitFor();
    await page.locator('.mermaid-svg').waitFor({ timeout: 15000 });
    // Centre the link first: clicking it would otherwise scroll it into view and
    // move the position we are about to measure.
    await page.evaluate(() => {
      const el = document.querySelector('.content-scroll');
      const a = [...el.querySelectorAll('.doc a')].find((x) => x.textContent.includes('other'));
      const top = a.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
      el.scrollTo({ top: Math.floor(top - el.clientHeight / 2), behavior: 'instant' });
    });
    await page.waitForTimeout(300);
    const before = await topBlock(page);

    await page.locator('.doc a', { hasText: 'other' }).click();
    await doc.getByRole('heading', { name: 'Other' }).waitFor();
    await page.waitForTimeout(300);

    for (let i = 0; i < 3; i += 1) {
      await tabs.nth(0).click();
      await doc.getByRole('heading', { name: 'Project README' }).waitFor();
      await page.locator('.mermaid-svg').waitFor({ timeout: 15000 });
      await page.waitForTimeout(1500);
      const back = await topBlock(page);
      assert.equal(back.first, before.first, `round trip ${i + 1}: drifted to "${back.first}" (${back.top})`);

      await tabs.nth(1).click();
      await doc.getByRole('heading', { name: 'Other' }).waitFor();
      await page.waitForTimeout(400);
    }

    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('A scroll gesture during restore wins over the remembered position', async () => {
  const env = await createPlaywrightVault({
    'README.md': longReadme(),
    'other.md': '# Other\n\nShort note\n'
  });
  writeFileSync(`${env.vaultDir}/shot.png`, makePng(1200, 800));

  try {
    const { context, page, pageErrors } = await env.openAppPage();
    const tabs = page.locator('.desktop-tab');
    const doc = page.locator('.doc');

    await page.getByRole('button', { name: 'README.md', exact: true }).click();
    await doc.getByRole('heading', { name: 'Project README' }).waitFor();
    await page.locator('.mermaid-svg').waitFor({ timeout: 15000 });
    await page.evaluate(() => document.querySelector('.content-scroll').scrollTo({ top: 4000, behavior: 'instant' }));
    await page.waitForTimeout(300);

    await page.locator('.doc a', { hasText: 'other' }).click();
    await doc.getByRole('heading', { name: 'Other' }).waitFor();
    await page.waitForTimeout(300);

    await tabs.nth(0).click();
    await doc.getByRole('heading', { name: 'Project README' }).waitFor();
    // The reader scrolls to the top themselves while the note is still settling.
    await page.waitForTimeout(150);
    await page.mouse.move(640, 400);
    await page.mouse.wheel(0, -20000);
    await page.waitForTimeout(2500);

    const top = await page.evaluate(() => document.querySelector('.content-scroll').scrollTop);
    assert.ok(top < 1000, `restore fought the reader's scroll: settled at ${top}`);

    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});
