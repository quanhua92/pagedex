import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createPlaywrightVault } from './helpers/harness.js';

const SEED = {
  'README.md': '# Home\n\nWelcome home\n',
  'inbox/draft.md': '# Draft\n\nInside inbox\n',
  'projects/plan.md': '# Plan\n\nInside projects\n',
  'projects/alpha/spec.md': '# Spec\n\nInside alpha\n',
  'projects/alpha/deep/note.md': '# Deep note\n\nInside deep\n'
};

const dir = (scope, dirPath) => scope.locator(`.tree-dir-btn[title="${dirPath}"]`);
const file = (scope, filePath) => scope.locator(`.tree-file[title="${filePath}"]`);
const openMenu = (page) => page.getByRole('button', { name: 'Sidebar options' }).click();
const collapseItem = (page) => page.locator('.more-menu').getByRole('button', { name: 'Collapse all', exact: true });
const revealItem = (page) => page.locator('.more-menu').getByRole('button', { name: 'Reveal current file', exact: true });
const hiddenItem = (page) => page.locator('.more-menu').getByRole('button', { name: 'Show hidden files', exact: true });

const isTreeUrl = (url) => url.pathname === '/api/v1/tree';

// Collects the folders the sidebar lazy-loads from now on, in order
function recordFolderLoads(page) {
  const loaded = [];
  page.on('request', (req) => {
    const url = new URL(req.url());
    if (url.pathname === '/api/v1/tree/children') loaded.push(url.searchParams.get('path'));
  });
  return loaded;
}

function deferred() {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}

async function assertFolded(dirBtn) {
  await dirBtn.filter({ hasText: '▸' }).waitFor();
}

// True when the element lies fully inside the visible part of the .tree scroller
const isInTreeView = (locator) =>
  locator.evaluate((el) => {
    const row = el.getBoundingClientRect();
    const view = el.closest('.tree').getBoundingClientRect();
    return row.top >= view.top && row.bottom <= view.bottom;
  });

test('Collapse all folds nested folders at every depth and keeps the open note', async () => {
  const env = await createPlaywrightVault(SEED);

  try {
    const { context, page, pageErrors } = await env.openAppPage();
    const tree = page.locator('.sidebar .tree');

    // Unfold down to the deepest folder and open the note inside it
    await dir(tree, 'projects/alpha').click();
    await dir(tree, 'projects/alpha/deep').click();
    await file(tree, 'projects/alpha/deep/note.md').click();
    const heading = page.locator('.doc').getByRole('heading', { name: 'Deep note' });
    await heading.waitFor();
    await file(tree, 'inbox/draft.md').waitFor();

    // Item order: Collapse all, Reveal current file, Show hidden files, theme
    await openMenu(page);
    const labels = (await page.locator('.more-menu .more-item').allTextContents()).map((s) => s.trim());
    assert.deepEqual(labels.slice(0, 3), ['Collapse all', 'Reveal current file', 'Show hidden files']);
    assert.match(labels[3], /^(Light|Dark) theme$/);
    assert.equal(await collapseItem(page).isEnabled(), true);

    await collapseItem(page).click();
    await page.locator('.more-menu').waitFor({ state: 'detached' });

    // Only the top level is left, and both top-level folders are folded
    await assertFolded(dir(tree, 'projects'));
    await assertFolded(dir(tree, 'inbox'));
    assert.equal(await tree.locator('.tree-dir-btn').count(), 2);
    assert.equal(await tree.locator('.tree-file').count(), 1);
    await file(tree, 'README.md').waitFor();

    // The open note is untouched
    assert.equal(await heading.isVisible(), true);

    // Each re-expanded parent shows its child folder still folded
    await dir(tree, 'projects').click();
    await file(tree, 'projects/plan.md').waitFor();
    await assertFolded(dir(tree, 'projects/alpha'));
    assert.equal(await file(tree, 'projects/alpha/spec.md').count(), 0);

    await dir(tree, 'projects/alpha').click();
    await file(tree, 'projects/alpha/spec.md').waitFor();
    await assertFolded(dir(tree, 'projects/alpha/deep'));
    assert.equal(await file(tree, 'projects/alpha/deep/note.md').count(), 0);

    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('Collapse all folds folders inside Pinned but keeps the Pinned section open', async () => {
  const env = await createPlaywrightVault(SEED);

  try {
    const { context, page, pageErrors } = await env.openAppPage();

    await page.getByRole('button', { name: 'Actions for folder projects' }).click();
    await page.getByRole('button', { name: 'Pin', exact: true }).click();

    // Pinned folders start fully unfolded
    const pinnedList = page.locator('.pinned-section .pinned-list');
    await file(pinnedList, 'projects/alpha/deep/note.md').waitFor();

    await openMenu(page);
    await collapseItem(page).click();
    await page.locator('.more-menu').waitFor({ state: 'detached' });

    await assertFolded(dir(pinnedList, 'projects'));
    assert.equal(await pinnedList.locator('.tree-dir-btn').count(), 1);
    assert.equal(await pinnedList.locator('.tree-file').count(), 0);
    assert.equal(await page.locator('.pinned-toggle').getAttribute('aria-expanded'), 'true');

    // The All files copy folded too: no nested row is left anywhere in the tree
    assert.equal(await page.locator('.sidebar .tree .tree-children').count(), 0);

    // Nested pinned folders were folded as well
    await dir(pinnedList, 'projects').click();
    await assertFolded(dir(pinnedList, 'projects/alpha'));
    assert.equal(await file(pinnedList, 'projects/alpha/spec.md').count(), 0);

    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('Show hidden files toggles dot folders, persists, and works with Collapse all', async () => {
  const env = await createPlaywrightVault({ ...SEED, '.agents/note.md': '# Agent note\n\nInside dot folder\n' });

  try {
    const { context, page, pageErrors } = await env.openAppPage();
    const tree = page.locator('.sidebar .tree');
    const menu = page.locator('.more-menu');
    const dotDir = dir(tree, '.agents');
    const dotFile = file(tree, '.agents/note.md');

    // Off and absent by default
    await file(tree, 'README.md').waitFor();
    assert.equal(await dotDir.count(), 0);
    await openMenu(page);
    assert.equal(await hiddenItem(page).getAttribute('aria-pressed'), 'false');
    assert.equal(await hiddenItem(page).locator('.more-item-check').count(), 0);

    // Toggling on closes the menu and shows the folder, not yet loaded
    await hiddenItem(page).click();
    await menu.waitFor({ state: 'detached' });
    await assertFolded(dotDir);
    assert.equal(await dotFile.count(), 0);

    // Expanding fetches the children
    const childrenLoaded = page.waitForResponse((res) => {
      const url = new URL(res.url());
      return url.pathname === '/api/v1/tree/children' && url.searchParams.get('path') === '.agents';
    });
    await dotDir.click();
    assert.equal((await childrenLoaded).status(), 200);
    await dotFile.waitFor();

    // Collapse all folds the loaded dot folder, and it can be opened again
    await openMenu(page);
    await collapseItem(page).click();
    await assertFolded(dotDir);
    assert.equal(await dotFile.count(), 0);
    await dotDir.click();
    await dotFile.waitFor();

    // Persists after a reload
    await page.reload({ waitUntil: 'networkidle' });
    await dotDir.waitFor();
    await openMenu(page);
    assert.equal(await hiddenItem(page).getAttribute('aria-pressed'), 'true');
    assert.equal(await hiddenItem(page).locator('.more-item-check').textContent(), '✓');

    // Toggling off closes the menu and hides the folder
    await hiddenItem(page).click();
    await menu.waitFor({ state: 'detached' });
    await dotDir.waitFor({ state: 'detached' });
    await openMenu(page);
    assert.equal(await hiddenItem(page).getAttribute('aria-pressed'), 'false');

    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('Live reloads keep the current Show hidden files setting', async () => {
  const env = await createPlaywrightVault({ ...SEED, '.agents/note.md': '# Agent note\n\nInside dot folder\n' });

  try {
    const { context, page, pageErrors } = await env.openAppPage();
    const tree = page.locator('.sidebar .tree');
    const dotDir = dir(tree, '.agents');
    await page.locator('.live-dot:not(.off)').waitFor();

    // Writing a new note triggers an SSE reload. Its row can only appear once
    // the refetched tree has been applied, so the checks after it are not vacuous.
    const reloadWithNewNote = async (relPath, expectHidden) => {
      const refetch = page.waitForResponse((res) => {
        const url = new URL(res.url());
        return url.pathname === '/api/v1/tree' && (url.searchParams.get('showHidden') === '1') === expectHidden;
      });
      fs.writeFileSync(path.join(env.vaultDir, relPath), '# Added\n', 'utf8');
      await refetch;
      await file(tree, relPath).waitFor();
    };

    await openMenu(page);
    await hiddenItem(page).click();
    await dotDir.waitFor();
    await reloadWithNewNote('inbox/added-on.md', true);
    assert.equal(await dotDir.count(), 1);

    await openMenu(page);
    await hiddenItem(page).click();
    await dotDir.waitFor({ state: 'detached' });
    await reloadWithNewNote('inbox/added-off.md', false);
    assert.equal(await dotDir.count(), 0);

    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('A late hidden-files response does not override a newer toggle', async () => {
  const env = await createPlaywrightVault({ ...SEED, '.agents/note.md': '# Agent note\n\nInside dot folder\n' });

  try {
    const { context, page, pageErrors } = await env.openAppPage();
    const tree = page.locator('.sidebar .tree');
    const dotDir = dir(tree, '.agents');
    await file(tree, 'README.md').waitFor();

    // Hold the first showHidden=1 tree request until released
    let heldRequest = null;
    let release;
    const released = new Promise((resolve) => { release = resolve; });
    await page.route((url) => url.pathname === '/api/v1/tree', async (route) => {
      const isHidden = new URL(route.request().url()).searchParams.get('showHidden') === '1';
      if (isHidden && !heldRequest) {
        heldRequest = route.request();
        await released;
      }
      await route.continue();
    });

    const hiddenRequest = page.waitForRequest((req) => req.url().includes('showHidden=1'));
    await openMenu(page);
    await hiddenItem(page).click();
    await hiddenRequest;

    const visibleResponse = page.waitForResponse((res) => {
      const url = new URL(res.url());
      return url.pathname === '/api/v1/tree' && !url.searchParams.has('showHidden');
    });
    await openMenu(page);
    await hiddenItem(page).click();
    await (await visibleResponse).finished();
    assert.ok(heldRequest, 'the showHidden=1 request should still be held');

    // Now let the older response arrive last
    const lateResponse = page.waitForResponse((res) => res.request() === heldRequest);
    release();
    const lateTree = (await (await lateResponse).json()).tree;
    assert.ok(lateTree.some((n) => n.path === '.agents'), 'the late response should contain the dot folder');

    // Give the client time to (wrongly) apply it
    await page.waitForTimeout(500);
    assert.equal(await dotDir.count(), 0);
    await file(tree, 'README.md').waitFor();
    await openMenu(page);
    assert.equal(await hiddenItem(page).getAttribute('aria-pressed'), 'false');

    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('Files-only items are hidden on the Changes tab and Collapse all is disabled while filtering', async () => {
  const env = await createPlaywrightVault(SEED);

  try {
    const { context, page, pageErrors } = await env.openAppPage();
    const tree = page.locator('.sidebar .tree');
    const menu = page.locator('.more-menu');
    const search = page.locator('.sidebar .search');
    await file(tree, 'inbox/draft.md').waitFor();

    // Disabled with a filter, and a forced click folds nothing
    await search.fill('draft');
    await openMenu(page);
    assert.equal(await collapseItem(page).isDisabled(), true);
    await collapseItem(page).click({ force: true });
    await page.mouse.click(900, 600);
    await menu.waitFor({ state: 'detached' });

    await search.fill('');
    await file(tree, 'projects/plan.md').waitFor();
    await file(tree, 'inbox/draft.md').waitFor();

    // Enabled again once the filter is cleared
    await openMenu(page);
    assert.equal(await collapseItem(page).isEnabled(), true);
    await page.mouse.click(900, 600);
    await menu.waitFor({ state: 'detached' });

    // Hidden on Changes, where the rest of the menu still shows
    await page.locator('.sidebar-tab', { hasText: 'Changes' }).click();
    await openMenu(page);
    await menu.getByRole('button', { name: /(Light|Dark) theme/ }).waitFor();
    assert.equal(await collapseItem(page).count(), 0);
    assert.equal(await revealItem(page).count(), 0);
    assert.equal(await hiddenItem(page).count(), 0);

    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('Reveal current file unfolds only the open file path and clears the filter', async () => {
  const env = await createPlaywrightVault(SEED);

  try {
    const { context, page, pageErrors } = await env.openAppPage();
    const tree = page.locator('.sidebar .tree');
    const menu = page.locator('.more-menu');
    const search = page.locator('.sidebar .search');
    const note = file(tree, 'projects/alpha/deep/note.md');

    // Disabled with no open file
    await openMenu(page);
    assert.equal(await revealItem(page).isDisabled(), true);
    await page.mouse.click(900, 600);
    await menu.waitFor({ state: 'detached' });

    await dir(tree, 'projects/alpha').click();
    await dir(tree, 'projects/alpha/deep').click();
    await note.click();
    await page.locator('.doc').getByRole('heading', { name: 'Deep note' }).waitFor();

    await openMenu(page);
    await collapseItem(page).click();
    await assertFolded(dir(tree, 'projects'));
    assert.equal(await note.count(), 0);

    // Reveal unfolds the parents and leaves the unrelated folder folded
    await openMenu(page);
    assert.equal(await revealItem(page).isEnabled(), true);
    await revealItem(page).click();
    await menu.waitFor({ state: 'detached' });
    await note.waitFor();
    await assertFolded(dir(tree, 'inbox'));
    assert.equal(await file(tree, 'inbox/draft.md').count(), 0);

    // Reveal clears a filter that hides the open file
    await openMenu(page);
    await collapseItem(page).click();
    await assertFolded(dir(tree, 'projects'));
    await search.fill('draft');
    await file(tree, 'inbox/draft.md').waitFor();
    assert.equal(await note.count(), 0);
    await openMenu(page);
    await revealItem(page).click();
    await note.waitFor();
    assert.equal(await search.inputValue(), '');
    await assertFolded(dir(tree, 'inbox'));

    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('Reveal current file scrolls to the main tree row, also when the file is pinned', async () => {
  const seed = { ...SEED };
  for (let i = 100; i < 220; i += 1) seed[`projects/alpha/deep/item-${i}.md`] = `# Item ${i}\n`;
  const target = 'projects/alpha/deep/item-190.md';
  const env = await createPlaywrightVault(seed);

  try {
    const { context, page, pageErrors } = await env.openAppPage(`/#${encodeURIComponent(target)}`);
    const tree = page.locator('.sidebar .tree');
    const mainRow = file(page.locator('.sidebar .tree > div:not(.pinned-section)'), target);
    const pinnedRow = file(page.locator('.pinned-section'), target);
    await page.locator('.doc').getByRole('heading', { name: 'Item 190' }).waitFor();
    await dir(tree, 'projects').waitFor();

    const collapseAndReveal = async () => {
      await openMenu(page);
      await collapseItem(page).click();
      await mainRow.waitFor({ state: 'detached' });
      assert.equal(await tree.evaluate((el) => el.scrollTop), 0);
      await openMenu(page);
      await revealItem(page).click();
      await mainRow.waitFor();
      await page.waitForFunction(() => document.querySelector('.sidebar .tree').scrollTop > 0);
      assert.equal(await isInTreeView(mainRow), true);
    };

    await collapseAndReveal();

    // Pin the open file: the pinned copy sits at the top, out of view after revealing
    await page.locator('.sidebar').getByRole('button', { name: 'Actions for item-190.md' }).click();
    await page.getByRole('button', { name: 'Pin', exact: true }).click();
    await pinnedRow.waitFor();
    await collapseAndReveal();
    assert.equal(await pinnedRow.count(), 1);
    assert.equal(await isInTreeView(pinnedRow), false);

    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('Reveal current file shows a toast when its folder is hidden in settings', async () => {
  const env = await createPlaywrightVault(SEED);

  try {
    const { context, page, pageErrors } = await env.openAppPage();
    const tree = page.locator('.sidebar .tree');
    await page.evaluate(() => {
      localStorage.setItem('vault-settings', JSON.stringify({ hiddenFolders: ['projects'] }));
      location.hash = encodeURIComponent('projects/plan.md');
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('.doc').getByRole('heading', { name: 'Plan' }).waitFor();
    await dir(tree, 'inbox').waitFor();
    assert.equal(await dir(tree, 'projects').count(), 0);

    await openMenu(page);
    await revealItem(page).click();
    await page.locator('.toast', { hasText: 'This file is not shown in the file tree' }).waitFor();
    assert.equal(await dir(tree, 'projects').count(), 0);

    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('A pinned dot folder opens in Pinned while its main tree copy stays folded', async () => {
  const env = await createPlaywrightVault({
    ...SEED,
    '.agents/note.md': '# Agent note\n',
    '.agents/skills/guide.md': '# Guide\n'
  });

  try {
    const { context, page, pageErrors } = await env.openAppPage();
    const mainTree = page.locator('.sidebar .tree > div:not(.pinned-section)');
    const pinnedList = page.locator('.pinned-section .pinned-list');

    await openMenu(page);
    await hiddenItem(page).click();
    await page.getByRole('button', { name: 'Actions for folder .agents' }).click();
    await page.getByRole('button', { name: 'Pin', exact: true }).click();

    await assertFolded(dir(pinnedList, '.agents'));
    await dir(pinnedList, '.agents').click();
    await file(pinnedList, '.agents/note.md').waitFor();
    await assertFolded(dir(mainTree, '.agents'));
    assert.equal(await file(mainTree, '.agents/note.md').count(), 0);

    await dir(pinnedList, '.agents/skills').click();
    await file(pinnedList, '.agents/skills/guide.md').waitFor();
    await assertFolded(dir(mainTree, '.agents'));

    // Folding it again in Pinned works too
    await dir(pinnedList, '.agents').click();
    await assertFolded(dir(pinnedList, '.agents'));
    assert.equal(await file(pinnedList, '.agents/note.md').count(), 0);

    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('Expanded dot folders stay expanded and pick up new files after a live reload', async () => {
  const env = await createPlaywrightVault({ ...SEED, '.agents/skills/guide.md': '# Guide\n' });

  try {
    const { context, page, pageErrors } = await env.openAppPage();
    const tree = page.locator('.sidebar .tree');
    await page.locator('.live-dot:not(.off)').waitFor();

    await openMenu(page);
    await hiddenItem(page).click();
    await dir(tree, '.agents').click();
    await dir(tree, '.agents/skills').click();
    await file(tree, '.agents/skills/guide.md').waitFor();

    // The watcher ignores dot folders, so a visible note written last triggers the reload
    fs.writeFileSync(path.join(env.vaultDir, '.agents/top.md'), '# Top\n', 'utf8');
    fs.writeFileSync(path.join(env.vaultDir, '.agents/skills/extra.md'), '# Extra\n', 'utf8');
    fs.writeFileSync(path.join(env.vaultDir, 'added.md'), '# Added\n', 'utf8');
    await file(tree, 'added.md').waitFor();

    for (const p of ['.agents/top.md', '.agents/skills/guide.md', '.agents/skills/extra.md']) {
      assert.equal(await file(tree, p).count(), 1, `${p} should be visible`);
    }

    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('A 401 on refresh shows the login screen without page errors', async () => {
  const tokenDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pagedex-pw-menu-auth-'));
  const tokenFile = path.join(tokenDir, 'auth-tokens');
  fs.writeFileSync(tokenFile, 'web-secret-1\n', 'utf8');
  const env = await createPlaywrightVault(SEED, { PAGEDEX_AUTH_TOKEN_FILE: tokenFile });

  try {
    const { context, page, pageErrors } = await env.openAppPage();
    await page.getByLabel('Access token').fill('web-secret-1');
    await page.getByRole('button', { name: 'Unlock' }).click();
    await file(page.locator('.sidebar .tree'), 'README.md').waitFor();

    // Drop the session, so the server really answers 401
    await context.clearCookies();
    const denied = page.waitForResponse((res) => new URL(res.url()).pathname === '/api/v1/tree');
    await page.getByRole('button', { name: 'Refresh files' }).click();
    assert.equal((await denied).status(), 401);
    await page.getByLabel('Access token').waitFor();

    assert.deepEqual(pageErrors, []);
    await context.close();
  } finally {
    await env.cleanup();
    fs.rmSync(tokenDir, { recursive: true, force: true });
  }
});

test('A 500 on refresh keeps the existing tree', async () => {
  const env = await createPlaywrightVault(SEED);

  try {
    const { context, page, pageErrors } = await env.openAppPage();
    const tree = page.locator('.sidebar .tree');
    const refresh = page.getByRole('button', { name: 'Refresh files' });
    await file(tree, 'inbox/draft.md').waitFor();

    await page.route(isTreeUrl, (route) => route.fulfill({ status: 500, json: { error: 'boom' } }));
    const failed = page.waitForResponse((res) => isTreeUrl(new URL(res.url())));
    await refresh.click();
    assert.equal((await failed).status(), 500);
    await page.locator('[aria-label="Refresh files"]:not([disabled])').waitFor();
    await page.waitForTimeout(200);
    for (const p of ['README.md', 'inbox/draft.md', 'projects/plan.md']) {
      assert.equal(await file(tree, p).count(), 1, `${p} should still be listed`);
    }

    assert.deepEqual(pageErrors, []);
    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('An older tree response is still applied when the newer request fails', async () => {
  const env = await createPlaywrightVault(SEED);

  try {
    const { context, page, pageErrors } = await env.openAppPage();
    const tree = page.locator('.sidebar .tree');
    await page.locator('.live-dot:not(.off)').waitFor();
    await file(tree, 'inbox/draft.md').waitFor();

    // Hold the first response, fail every later one
    let requests = 0;
    const olderFetched = deferred();
    const releaseOlder = deferred();
    await page.route(isTreeUrl, async (route) => {
      requests += 1;
      if (requests > 1) {
        await route.fulfill({ status: 500, json: { error: 'boom' } });
        return;
      }
      const response = await route.fetch();
      olderFetched.resolve(await response.json());
      await releaseOlder.promise;
      await route.fulfill({ response });
    });

    fs.writeFileSync(path.join(env.vaultDir, 'older.md'), '# Older\n', 'utf8');
    const olderTree = (await olderFetched.promise).tree;
    assert.ok(olderTree.some((n) => n.path === 'older.md'), 'the held response should list older.md');

    const newerFailed = page.waitForResponse((res) => isTreeUrl(new URL(res.url())) && res.status() === 500);
    fs.writeFileSync(path.join(env.vaultDir, 'newer.md'), '# Newer\n', 'utf8');
    await (await newerFailed).finished();
    assert.equal(await file(tree, 'older.md').count(), 0);

    releaseOlder.resolve();
    await file(tree, 'older.md').waitFor();
    assert.equal(await file(tree, 'inbox/draft.md').count(), 1);

    assert.deepEqual(pageErrors, []);
    await context.close();
  } finally {
    await env.cleanup();
  }
});

for (const locked of [false, true]) test(`A late folder response from the previous vault is dropped after switching to ${locked ? 'a locked' : 'an open'} vault`, async () => {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pagedex-pw-menu-vaults-'));
  const files = {
    'one/one.md': '# One\n',
    'one/.agents/from-one.md': '# From one\n',
    'two/two.md': '# Two\n',
    'two/.agents/from-two.md': '# From two\n'
  };
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(configDir, rel)), { recursive: true });
    fs.writeFileSync(path.join(configDir, rel), content, 'utf8');
  }
  const configFile = path.join(configDir, 'vaults.json');
  const vaults = { one: { root: path.join(configDir, 'one') }, two: { root: path.join(configDir, 'two') } };
  if (locked) {
    vaults.two.authTokenFile = path.join(configDir, 'two-auth');
    fs.writeFileSync(vaults.two.authTokenFile, 'two-secret\n', 'utf8');
  }
  fs.writeFileSync(configFile, JSON.stringify({ default: 'one', vaults }), 'utf8');
  const env = await createPlaywrightVault(
    {},
    { PAGEDEX_ROOT_CONFIG: configFile, PAGEDEX_INDEX_PATH: '', PAGEDEX_INDEX_DIR: path.join(configDir, 'index') }
  );

  try {
    const { context, page, pageErrors } = await env.openAppPage();
    const tree = page.locator('.sidebar .tree');
    await file(tree, 'one.md').waitFor();
    await openMenu(page);
    await hiddenItem(page).click();
    await dir(tree, '.agents').waitFor();

    // Fetch the children from vault one, but deliver them only after the switch
    let heldRequest = null;
    const fetched = deferred();
    const release = deferred();
    await page.route((url) => url.pathname === '/api/v1/tree/children', async (route) => {
      if (heldRequest) {
        await route.continue();
        return;
      }
      heldRequest = route.request();
      const response = await route.fetch();
      fetched.resolve(await response.json());
      await release.promise;
      await route.fulfill({ response });
    });
    await dir(tree, '.agents').click();
    const oldChildren = (await fetched.promise).children;
    assert.ok(oldChildren.some((n) => n.path === '.agents/from-one.md'), 'the held response should be from vault one');

    await page.getByLabel('Active vault').selectOption('two');
    if (locked) {
      await page.getByLabel('Access token').fill('two-secret');
      await page.getByRole('button', { name: 'Unlock' }).click();
    }
    await file(tree, 'two.md').waitFor();
    await dir(tree, '.agents').waitFor();

    const late = page.waitForResponse((res) => res.request() === heldRequest);
    release.resolve();
    await (await late).finished();
    await page.waitForTimeout(500);
    assert.equal(await file(tree, '.agents/from-one.md').count(), 0);
    await assertFolded(dir(tree, '.agents'));

    // The folder still loads normally in the new vault
    await dir(tree, '.agents').click();
    await file(tree, '.agents/from-two.md').waitFor();
    assert.equal(await file(tree, '.agents/from-one.md').count(), 0);

    assert.deepEqual(pageErrors, []);
    await context.close();
  } finally {
    await env.cleanup();
    fs.rmSync(configDir, { recursive: true, force: true });
  }
});

// Opens a link on first load with /api/v1/tree held back until the note has rendered
async function openLinkBeforeTree(env, target, heading, settings = {}) {
  const context = await env.browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addInitScript((s) => localStorage.setItem('vault-settings', JSON.stringify(s)), settings);
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err));
  const loaded = recordFolderLoads(page);
  const release = deferred();
  await page.route(isTreeUrl, async (route) => {
    await release.promise;
    await route.continue();
  });
  await page.goto(`${env.baseUrl}/#${encodeURIComponent(target)}`);
  await page.locator('.doc').getByRole('heading', { name: heading, exact: true }).waitFor();
  const tree = page.locator('.sidebar .tree');
  assert.equal(await tree.locator('.tree-dir-btn').count(), 0, 'the tree should still be held back');
  release.resolve();
  return { context, page, pageErrors, tree, loaded };
}

for (const { name, root, settings, folderLoads } of [
  { name: 'a nested folder', root: 'docs', settings: {}, folderLoads: [] },
  {
    name: 'a nested dot folder',
    root: '.agents',
    settings: { showHidden: true },
    folderLoads: ['.agents', '.agents/b', '.agents/b/c', '.agents/b/c/d']
  }
]) {
  test(`A link into ${name} shows the file in the sidebar on first load`, async () => {
    const seed = { ...SEED, [`${root}/b/side/s.md`]: '# Side\n' };
    for (let i = 100; i < 220; i += 1) seed[`${root}/b/c/d/item-${i}.md`] = `# Item ${i}\n`;
    const target = `${root}/b/c/d/item-190.md`;
    const env = await createPlaywrightVault(seed);

    try {
      const { context, page, pageErrors, tree, loaded } = await openLinkBeforeTree(env, target, 'Item 190', settings);
      const row = tree.locator(`.tree-file-row.active .tree-file[title="${target}"]`);
      await row.waitFor();
      await page.waitForFunction(() => document.querySelector('.sidebar .tree').scrollTop > 0);
      assert.equal(await isInTreeView(row), true);
      assert.deepEqual(loaded, folderLoads);

      // Folders off the path keep their default folds
      await assertFolded(dir(tree, `${root}/b/side`));
      await assertFolded(dir(tree, 'projects/alpha'));
      assert.equal(await file(tree, 'projects/plan.md').count(), 1);
      assert.equal(await file(tree, 'projects/alpha/spec.md').count(), 0);

      assert.deepEqual(pageErrors, []);
      await context.close();
    } finally {
      await env.cleanup();
    }
  });
}

test('A root file or no open file keeps the default folds on first load', async () => {
  const env = await createPlaywrightVault(SEED);
  const assertDefaultFolds = async (tree) => {
    await file(tree, 'projects/plan.md').waitFor();
    assert.equal(await file(tree, 'inbox/draft.md').count(), 1);
    await assertFolded(dir(tree, 'projects/alpha'));
    assert.equal(await file(tree, 'projects/alpha/spec.md').count(), 0);
    assert.equal(await dir(tree, 'projects/alpha/deep').count(), 0);
  };

  try {
    const linked = await openLinkBeforeTree(env, 'README.md', 'Home');
    await assertDefaultFolds(linked.tree);
    assert.deepEqual(linked.pageErrors, []);
    await linked.context.close();

    const blank = await env.openAppPage();
    await assertDefaultFolds(blank.page.locator('.sidebar .tree'));
    assert.deepEqual(blank.pageErrors, []);
    await blank.context.close();
  } finally {
    await env.cleanup();
  }
});

test('Folders folded after a deep link stay folded across a live reload', async () => {
  const env = await createPlaywrightVault(SEED);

  try {
    const target = 'projects/alpha/deep/note.md';
    const { context, page, pageErrors, tree } = await openLinkBeforeTree(env, target, 'Deep note');
    await file(tree, target).waitFor();
    await page.locator('.live-dot:not(.off)').waitFor();

    // One folder on the open file's path, one unrelated
    await dir(tree, 'projects/alpha').click();
    await assertFolded(dir(tree, 'projects/alpha'));
    await dir(tree, 'inbox').click();
    await assertFolded(dir(tree, 'inbox'));

    // The new row shows the refetched tree was applied
    fs.writeFileSync(path.join(env.vaultDir, 'projects/added.md'), '# Added\n', 'utf8');
    await file(tree, 'projects/added.md').waitFor();
    await assertFolded(dir(tree, 'projects/alpha'));
    await assertFolded(dir(tree, 'inbox'));
    assert.equal(await file(tree, target).count(), 0);
    assert.equal(await file(tree, 'inbox/draft.md').count(), 0);

    assert.deepEqual(pageErrors, []);
    await context.close();
  } finally {
    await env.cleanup();
  }
});

test('Reveal current file reaches lazy dot folders after a refetch and in a fresh page', async () => {
  const env = await createPlaywrightVault({ ...SEED, '.agents/skills/guide.md': '# Guide\n\nInside skills\n' });

  try {
    const { context, page, pageErrors } = await env.openAppPage();
    const tree = page.locator('.sidebar .tree');
    const guide = file(tree, '.agents/skills/guide.md');
    await page.locator('.live-dot:not(.off)').waitFor();

    await openMenu(page);
    await hiddenItem(page).click();
    await dir(tree, '.agents').click();
    await dir(tree, '.agents/skills').click();
    await guide.click();
    await page.locator('.doc').getByRole('heading', { name: 'Guide' }).waitFor();

    await openMenu(page);
    await collapseItem(page).click();
    await assertFolded(dir(tree, '.agents'));

    // The new root note shows the refetched tree was applied; folders stay folded
    fs.writeFileSync(path.join(env.vaultDir, 'added.md'), '# Added\n', 'utf8');
    await file(tree, 'added.md').waitFor();
    assert.equal(await guide.count(), 0);

    await openMenu(page);
    await revealItem(page).click();
    await guide.waitFor();
    assert.equal(await isInTreeView(guide), true);
    await assertFolded(dir(tree, 'projects'));

    // In a fresh page, a link followed after the first load leaves the dot folders
    // unloaded, so reveal has to fetch both levels
    const fresh = await context.newPage();
    fresh.on('pageerror', (err) => pageErrors.push(err));
    const freshTree = fresh.locator('.sidebar .tree');
    await fresh.goto(env.baseUrl, { waitUntil: 'networkidle' });
    await assertFolded(dir(freshTree, '.agents'));
    const loaded = recordFolderLoads(fresh);
    await fresh.evaluate(() => { location.hash = encodeURIComponent('.agents/skills/guide.md'); });
    await fresh.locator('.doc').getByRole('heading', { name: 'Guide' }).waitFor();
    assert.equal(await file(freshTree, '.agents/skills/guide.md').count(), 0);
    assert.deepEqual(loaded, []);
    await openMenu(fresh);
    await revealItem(fresh).click();
    await file(freshTree, '.agents/skills/guide.md').waitFor();
    assert.deepEqual(loaded, ['.agents', '.agents/skills']);

    assert.equal(pageErrors.length, 0);
    await context.close();
  } finally {
    await env.cleanup();
  }
});
