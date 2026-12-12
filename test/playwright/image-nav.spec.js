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
