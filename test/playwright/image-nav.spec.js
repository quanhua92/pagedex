import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlaywrightVault } from './helpers/harness.js';

const svg = (label) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><text x="2" y="20">${label}</text></svg>`;

test('Image nav bar: counter, buttons, keys, single tab, hidden for lone image, ignores typing', async () => {
  const env = await createPlaywrightVault({
    'pics/img1.svg': svg('1'),
    'pics/img2.svg': svg('2'),
    'pics/img10.svg': svg('10'),
    'solo/only.svg': svg('only'),
    'notes/hello.md': '# Hello\n'
  });

  try {
    const { page, pageErrors } = await env.openAppPage();
    const nav = page.locator('.image-nav');
    const count = page.locator('.image-nav-count');
    const imgSrc = () => page.locator('.img-wrap img').getAttribute('src');

    await page.getByRole('button', { name: 'img2.svg', exact: true }).click();
    await nav.waitFor();
    assert.equal((await count.textContent()).trim(), '2 / 3');
    const tabsBefore = await page.locator('.desktop-tabs [role="tab"], .desktop-tabs .tab').count();

    // Next button -> natural order puts img10 last
    await page.getByRole('button', { name: 'Next image' }).click();
    await page.waitForFunction(() => document.querySelector('.image-nav-count')?.textContent.includes('3 / 3'));
    assert.match(await imgSrc(), /img10\.svg/);
    assert.equal(await page.getByRole('button', { name: 'Next image' }).isDisabled(), true);
    assert.equal(await page.locator('.desktop-tabs [role="tab"], .desktop-tabs .tab').count(), tabsBefore);

    // Keys
    await page.keyboard.press('Home');
    await page.waitForFunction(() => document.querySelector('.image-nav-count')?.textContent.includes('1 / 3'));
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.querySelector('.image-nav-count')?.textContent.includes('2 / 3'));
    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction(() => document.querySelector('.image-nav-count')?.textContent.includes('1 / 3'));
    await page.keyboard.press('End');
    await page.waitForFunction(() => document.querySelector('.image-nav-count')?.textContent.includes('3 / 3'));

    // Typing in the quick switcher must not move the image
    await page.keyboard.press('Home');
    await page.waitForFunction(() => document.querySelector('.image-nav-count')?.textContent.includes('1 / 3'));
    await page.keyboard.press('Control+k');
    const switcherInput = page.locator('.switcher-backdrop input');
    await switcherInput.waitFor();
    await switcherInput.fill('abc');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('End');
    assert.equal((await count.textContent()).trim(), '1 / 3');
    await page.keyboard.press('Escape');
    await page.locator('.switcher-backdrop').waitFor({ state: 'detached' });

    // Lone image: no bar
    await page.getByRole('button', { name: 'only.svg', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.img-wrap img')?.getAttribute('src').includes('only.svg'));
    assert.equal(await nav.count(), 0);

    assert.deepEqual(pageErrors, []);
  } finally {
    await env.cleanup();
  }
});

test('Image swipe: left/right swipe changes image, edge starts and vertical swipes are ignored', async () => {
  const env = await createPlaywrightVault({
    'pics/a1.svg': svg('1'),
    'pics/a2.svg': svg('2'),
    'pics/a3.svg': svg('3')
  });

  try {
    const { page, pageErrors } = await env.openAppPage();
    const count = page.locator('.image-nav-count');
    const text = async () => (await count.textContent()).trim();

    await page.getByRole('button', { name: 'a2.svg', exact: true }).click();
    await page.locator('.image-nav').waitFor();

    const swipe = (from, to) =>
      page.evaluate(
        ([a, b]) => {
          const el = document.querySelector('.img-wrap');
          const mk = (type, pt) => {
            const t = new Touch({ identifier: 1, target: el, clientX: pt[0], clientY: pt[1] });
            el.dispatchEvent(
              new TouchEvent(type, {
                touches: type === 'touchend' ? [] : [t],
                changedTouches: [t],
                bubbles: true,
                cancelable: true
              })
            );
          };
          mk('touchstart', a);
          mk('touchmove', b);
          mk('touchend', b);
        },
        [from, to]
      );
    const vw = await page.evaluate(() => document.documentElement.clientWidth);
    const mid = Math.round(vw / 2);

    await swipe([mid + 100, 300], [mid - 100, 300]); // swipe left -> next
    await page.waitForFunction(() => document.querySelector('.image-nav-count')?.textContent.includes('3 / 3'));

    await swipe([mid - 100, 300], [mid + 100, 300]); // swipe right -> prev
    await page.waitForFunction(() => document.querySelector('.image-nav-count')?.textContent.includes('2 / 3'));

    await swipe([mid, 200], [mid, 400]); // vertical: ignored
    await swipe([mid, 300], [mid - 30, 300]); // too short: ignored
    await swipe([10, 300], [10 - 100 + 200, 300]); // starts in the drawer edge zone: ignored
    await page.waitForTimeout(150);
    assert.equal(await text(), '2 / 3');

    assert.deepEqual(pageErrors, []);
  } finally {
    await env.cleanup();
  }
});

test('Image thumbnails: windowed row, click jumps, active marked, broken file does not crash', async () => {
  const files = {};
  for (let i = 1; i <= 60; i += 1) files[`big/p${String(i).padStart(2, '0')}.svg`] = svg(String(i));
  files['big/p30.svg'] = 'not an image at all';
  const env = await createPlaywrightVault(files);

  try {
    const { page, pageErrors } = await env.openAppPage();
    await page.getByRole('button', { name: 'p20.svg', exact: true }).click();
    await page.locator('.image-nav').waitFor();

    // Window of +-15 around index 20 => at most 31 thumbnails, never all 60
    const thumbs = page.locator('.image-nav-thumb');
    assert.equal(await thumbs.count(), 31);
    assert.equal(await page.locator('.image-nav-thumb[aria-current="true"]').getAttribute('aria-label'), 'p20.svg');

    // Click a thumbnail -> jumps there, window re-centres
    await page.locator('.image-nav-thumb[aria-label="p25.svg"]').click();
    await page.waitForFunction(() => document.querySelector('.image-nav-count')?.textContent.includes('25 / 60'));
    assert.equal(await page.locator('.image-nav-thumb[aria-current="true"]').getAttribute('aria-label'), 'p25.svg');

    // Thumbnail row does not add many tab stops
    assert.equal(await page.locator('.image-nav-thumb[tabindex="0"]').count(), 1);

    // Jump to the non-image-content file: bar survives
    await page.keyboard.press('End');
    await page.waitForFunction(() => document.querySelector('.image-nav-count')?.textContent.includes('60 / 60'));
    assert.equal(await page.locator('.image-nav-thumb').count(), 16);

    assert.deepEqual(pageErrors, []);
  } finally {
    await env.cleanup();
  }
});

test('Image nav bar stays put across image ratios and clears the floating controls', async () => {
  const sized = (w, h, label) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="teal"/><text x="4" y="20">${label}</text></svg>`;
  const env = await createPlaywrightVault({
    'r/a-wide.svg': sized(1600, 200, 'wide'),
    'r/b-tall.svg': sized(200, 1600, 'tall'),
    'r/c-small.svg': sized(40, 40, 'small')
  });

  try {
    const { page, pageErrors } = await env.openAppPage();
    const navTop = async () => Math.round(await page.locator('.image-nav').evaluate((el) => el.getBoundingClientRect().top));
    const show = async (n) => {
      await page.getByRole('button', { name: 'Next image' }).click();
      await page.waitForFunction((t) => document.querySelector('.image-nav-count')?.textContent.includes(t), n);
    };

    await page.getByRole('button', { name: 'a-wide.svg', exact: true }).click();
    await page.locator('.image-nav').waitFor();
    const top1 = await navTop();
    await show('2 / 3');
    const top2 = await navTop();
    await show('3 / 3');
    const top3 = await navTop();
    assert.equal(top1, top2, 'bar moved between wide and tall image');
    assert.equal(top2, top3, 'bar moved between tall and small image');

    // Image never overflows its region: no vertical scrolling needed
    const scrolls = await page.locator('.content-scroll').evaluate((el) => el.scrollHeight > el.clientHeight + 1);
    assert.equal(scrolls, false);

    // Desktop: thumbnail row ends before the floating button
    const fab = page.locator('.fab-wrap');
    if (await fab.isVisible()) {
      const fabLeft = await fab.evaluate((el) => el.getBoundingClientRect().left);
      const thumbsRight = await page.locator('.image-nav-thumbs').evaluate((el) => el.getBoundingClientRect().right);
      assert.ok(thumbsRight <= fabLeft, `thumbs (${thumbsRight}) overlap floating button (${fabLeft})`);
    }

    // Mobile: bar sits above the floating pill
    await page.setViewportSize({ width: 390, height: 800 });
    await page.waitForTimeout(200);
    const mobileBar = page.locator('.mobile-bar');
    if (await mobileBar.isVisible()) {
      const navBottom = await page.locator('.image-nav').evaluate((el) => el.getBoundingClientRect().bottom);
      const pillTop = await mobileBar.evaluate((el) => el.getBoundingClientRect().top);
      assert.ok(navBottom <= pillTop, `nav bottom ${navBottom} overlaps mobile bar top ${pillTop}`);
    } else {
      assert.fail('mobile bar not visible at 390px width');
    }

    assert.deepEqual(pageErrors, []);
  } finally {
    await env.cleanup();
  }
});

test('Image nav: a key pressed right after the counter updates uses the new index, not a stale one', async () => {
  const env = await createPlaywrightVault({
    'q/i1.svg': svg('1'),
    'q/i2.svg': svg('2'),
    'q/i3.svg': svg('3')
  });

  try {
    const { page, pageErrors } = await env.openAppPage();
    await page.getByRole('button', { name: 'i3.svg', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.image-nav-count')?.textContent.includes('3 / 3'));

    // Fire ArrowRight the instant the counter text changes to "1 / 3": that is after React has updated
    // the DOM but before effects run, the window where a re-registered listener still sees the old index.
    await page.evaluate(() => {
      const count = document.querySelector('.image-nav-count');
      const obs = new MutationObserver(() => {
        if (count.textContent.includes('1 / 3')) {
          obs.disconnect();
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
        }
      });
      obs.observe(count, { childList: true, characterData: true, subtree: true });
    });

    await page.keyboard.press('Home');
    await page.waitForFunction(() => document.querySelector('.image-nav-count')?.textContent.includes('2 / 3'));

    assert.deepEqual(pageErrors, []);
  } finally {
    await env.cleanup();
  }
});

test('Lightbox: small images scale up, ratios are kept, any click or Esc closes, nav keys are blocked', async () => {
  const sized = (w, h) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="teal"/></svg>`;
  const env = await createPlaywrightVault({
    'z/a-small.svg': sized(40, 40),
    'z/b-wide.svg': sized(400, 100),
    'z/c-tall.svg': sized(100, 400)
  });

  try {
    const { page, pageErrors } = await env.openAppPage();
    const lightbox = page.locator('.lightbox-img');
    const open = async () => {
      await page.locator('.img-wrap img').click();
      await lightbox.waitFor();
    };
    // Rendered content size for object-fit: contain inside the img box
    const contentRect = async () =>
      lightbox.evaluate((img) => {
        const b = img.getBoundingClientRect();
        const s = Math.min(b.width / img.naturalWidth, b.height / img.naturalHeight);
        return { w: img.naturalWidth * s, h: img.naturalHeight * s, box: { x: b.x, y: b.y, w: b.width, h: b.height } };
      });

    await page.getByRole('button', { name: 'a-small.svg', exact: true }).click();
    await page.locator('.image-nav').waitFor();

    for (const [vw, vh] of [
      [1280, 800],
      [390, 844]
    ]) {
      await page.setViewportSize({ width: vw, height: vh });
      await page.waitForTimeout(150);

      // Small 40x40 grows to fill most of the limiting dimension
      await open();
      let r = await contentRect();
      assert.ok(r.w > 200, `small image only ${r.w}px wide at ${vw}x${vh}`);
      assert.ok(Math.max(r.w / vw, r.h / vh) >= 0.8, `small image does not fill the viewport at ${vw}x${vh}`);
      assert.ok(r.box.x >= 0 && r.box.y >= 0 && r.box.x + r.box.w <= vw && r.box.y + r.box.h <= vh);

      // Clicking the image itself (which now includes the letterbox area) closes it
      await lightbox.click();
      await lightbox.waitFor({ state: 'detached' });
    }

    // Wide and tall keep their aspect ratio and fit inside the viewport
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole('button', { name: 'Next image' }).click();
    await page.waitForFunction(() => document.querySelector('.image-nav-count')?.textContent.includes('2 / 3'));
    await open();
    let r = await contentRect();
    assert.ok(Math.abs(r.w / r.h - 4) < 0.01, 'wide image ratio changed');
    assert.ok(r.w >= 0.8 * (1280 - 48), 'wide image does not fill the width');
    await page.keyboard.press('Escape');
    await lightbox.waitFor({ state: 'detached' });

    await page.getByRole('button', { name: 'Next image' }).click();
    await page.waitForFunction(() => document.querySelector('.image-nav-count')?.textContent.includes('3 / 3'));
    await open();
    r = await contentRect();
    assert.ok(Math.abs(r.w / r.h - 0.25) < 0.01, 'tall image ratio changed');
    assert.ok(r.h >= 0.8 * (800 - 48), 'tall image does not fill the height');

    // Click on the dark backdrop corner also closes
    await page.locator('.lightbox-backdrop').click({ position: { x: 4, y: 4 } });
    await lightbox.waitFor({ state: 'detached' });

    // Nav keys are blocked while open, and work again afterwards
    await page.keyboard.press('Home');
    await page.waitForFunction(() => document.querySelector('.image-nav-count')?.textContent.includes('1 / 3'));
    await open();
    for (const key of ['ArrowRight', 'End', 'ArrowLeft']) await page.keyboard.press(key);
    assert.equal((await page.locator('.image-nav-count').textContent()).trim(), '1 / 3');
    assert.equal(await lightbox.count(), 1);
    await page.keyboard.press('Escape');
    await lightbox.waitFor({ state: 'detached' });
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.querySelector('.image-nav-count')?.textContent.includes('2 / 3'));

    assert.deepEqual(pageErrors, []);
  } finally {
    await env.cleanup();
  }
});
