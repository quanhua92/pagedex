# Changelog

All notable changes to `pagedex` will be documented in this file.

## [0.1.32] - 2026-12-31

### Features

- **client:** add sidebar menu actions and fix file tree sync (6b8f498)

## [0.1.31] - 2026-12-31

### Features

- **auth:** 7d sliding signed sessions and MCP fallback to vault auth (c452936)
- **client:** harden edits, auth sync, diagrams, back nav, and folder previews (2be2dbd)

## [0.1.30] - 2026-12-29

### Bug Fixes

- **client:** keep the note visible with the sidebar collapsed on a narrow window (be282aa)
- **client:** stop the note column collapsing at a narrow window (add9723)

## [0.1.29] - 2026-12-29

### Bug Fixes

- **client:** land Quick Switcher content hits on the match (84f430c)
- **client:** anchor tab scroll restore to a block instead of a pixel offset (be01b59)

## [0.1.28] - 2026-12-28

### Features

- remember scroll position per tab when switching back (b90d3fc)

### Tests

- make scroll-restore screenshots opt-in so CI does not write outside the repo (3cb9628)

## [0.1.27] - 2026-12-28

### Features

- open note links in new in-app tab and scroll to heading anchors (647035e)

### Bug Fixes

- make heading scroll reliable and heading ids match link fragments (f4f03d5)

### Tests

- expect wikilinks to open in a new tab and reuse existing tab (d5cb310)

## [0.1.26] - 2026-12-18

### Other Changes

- batch stale FTS deletions during index sync (11bd34a)

## [0.1.25] - 2026-12-18

### Features

- add custom accent color picker across the UI (fbd9d66)
- make link color configurable in appearance settings (fbdf51a)
- add lazy hidden-file tree loading and startup timing logs (e04964f)
- stream zip upload progress with a progress and log dialog (a4aa74f)
- download folder as zip and upload zip to extract (220b5c6)

## [0.1.24] - 2026-12-12

### Features

- **client:** scale small images up in lightbox and close on any click (111c343)
- **client:** use signed /raw token for HTML previews and document it (d461c80)
- **client:** add windowed thumbnail row to image nav bar (3d20571)
- **client:** swipe left/right on image to browse folder images (68014c7)
- **client:** add image nav bar with prev/next, counter and keyboard keys (f0b42b3)
- **client:** add getImageSiblings helper for folder image browsing (1f11791)

### Bug Fixes

- **client:** read latest index in image nav key handler to avoid stale-listener race (7765dfd)
- **client:** pin image nav bar to bottom so it stays put across image ratios (bb5d139)
- **server:** require signed path token on /raw when vault auth is enabled (08214cb)
- **client:** serialize image navigation and confirm before discarding unsaved edits (c04da72)

### Documentation

- document signed /raw token and image gallery (bd0d580)

## [0.1.23] - 2026-12-07

### Features

- **client:** open sidebar file in new tab on double-click and add tab context menu (a956494)
- **client:** add multi-line Tab/Shift+Tab indent and fix RawEditor scroll jump (33a6bd7)
- **client:** add inline 2-click red Discard button in Edit and Raw toolbars (ebbe69f)
- **client:** add refresh note button to topbar actions (f534b6e)
- **client:** add configurable periodic auto-save with flush on exit (b3c6ba6)

### Tests

- **e2e:** wait for indent.md to load before switching to Raw mode (efa9419)

### Documentation

- recapture screenshots, add desktop/mobile screens and capture script (62bd8c3)

## [0.1.22] - 2026-11-29

### Features

- **client:** improve login page wording and vault select styling (24a1e07)

### Bug Fixes

- **client:** prevent mobile table squishing and enable horizontal scroll (d00fac6)

## [0.1.21] - 2026-11-29

### Features

- **client:** add panel font size and toolbar icon size settings (51c1c44)
- **client:** expand reader font size range to 10-50px (cd636b0)

## [0.1.20] - 2026-11-24

### Features

- **api:** include build version, commit, and timestamps in /api/v1/health (298609f)

### Bug Fixes

- **git:** scope git status and commit paths to nested vault root (def49c7)

## [0.1.19] - 2026-11-24

### Bug Fixes

- **client:** replace deprecated apple-mobile-web-app-capable meta tag (a21a2a6)
- **client:** restore baseTitle import and reset split panes on vault switch (e452a7b)

### Documentation

- document MultiNoteViewer split-pane layout (7dfeee4)

## [0.1.18] - 2026-11-22

### Features

- **client:** add MultiNoteViewer split-pane layout and E2E tests (64e9a91)
- **ui:** add auto-reveal sidebar, image lightbox, slash commands, and search jump (f86788a)
- **editor:** add WYSIWYG inline images, paste/drop upload, and ![[image]] embeds (7f1b383)
- **ui:** add code copy buttons, command palette, scroll-spy, and dirty guard (cb9d3b1)
- **ui:** add auto-expand folder depth setting (86e9557)
- **ui:** compact sidebar topbar menu and live-dot hover tooltip (0866d2a)

### Tests

- **playwright:** open sidebar options menu for sign out and theme toggle (d5edca2)

### Documentation

- document lightbox, slash commands, search jump, and sidebar auto-reveal (125495f)
- sync docs and .agents guides with recent features (3a00c1e)

### Other Changes

- **client:** extract Git, layout, switcher, and file CRUD hooks from App.jsx (668ecc4)

## [0.1.17] - 2026-11-21

### Features

- **ui:** add outgoing Links section to right panel (e573f17)
- **links:** add WYSIWYG wikilink autocomplete and universal file backlinks (adc5b4a)

## [0.1.16] - 2026-11-21

### Features

- **ui:** auto-collapse .ipynb_checkpoints folders (dff5861)
- **ui:** move vault switcher dropdown to sidebar footer (c94c1f4)

### Bug Fixes

- **ui:** truncate sidebar folder names with ellipsis (033a8ec)

## [0.1.15] - 2026-11-21

### Features

- **files:** add folder deletion with non-empty warning (bc214ba)
- **viewer:** add read-only ipynb notebook rendering (28774ad)

### Bug Fixes

- **files:** return JSON error and status on folder delete (9ab8f12)

## [0.1.14] - 2026-11-20

### Features

- **markdown:** render inline and block LaTeX math with KaTeX (523a9cf)
- **server:** fall back to random port on EADDRINUSE and defer startup indexing (bfbbab3)

### Tests

- use ephemeral port 0 and fail-fast startup checks (4c6a1af)

## [0.1.13] - 2026-11-19

### Features

- **ui,auth:** add multi-vault login selector, multi-session cookies, and New Tab welcome heading (4ce2a6d)
- **multi-vault:** add PAGEDEX_ROOT_CONFIG (--config) with per-vault auth, allowGlobalAuth, and auto-reload (49a8c8d)
- **ui:** add Cmd/Ctrl+Shift+E shortcut to toggle Raw mode (4cefd33)
- **print:** add A4 multi-page print layout, light Mermaid print render, and Print menu button (598e61a)
- **editor:** allow editing all non-binary text files in RawEditor (5778830)
- **ui:** add Open Tabs tab in Quick Switcher and Cmd/Ctrl+/ outline toggle (a3d7f20)
- **sidebar:** open file in new tab on Cmd/Ctrl+Click or middle-click (7fd12d9)
- **ui:** add Cmd+O/Cmd+S shortcuts, tab cycling, Shortcuts tab, and tab deduplication (e7f9d8f)

### Bug Fixes

- **ui,test:** fix Mermaid strict-mode locator, restore Edit note aria-label, and improve inline code contrast (f3db210)

### Documentation

- add Multi-Vault Guide and refine README comparison strengths (fc91374)
- **readme:** add multi-vault row and PageDex vs Obsidian vs Notion comparison table (590e659)
- sync README, docs, and AGENTS.md with print, text editing, auth, and test updates (b474599)

## [0.1.12] - 2026-11-19

### Bug Fixes

- **ui,sw:** bypass SSE/API in service worker, enable desktop left sidebar toggle, and align tab bar height (dd61458)

### Documentation

- document reverse proxy X-Frame-Options exclusion for /raw/* (58dc10c)

## [0.1.11] - 2026-11-19

### Documentation

- add macOS launchd and Linux systemd service setup to README (a1309cf)

### Other Changes

- add backups to autoCollapsed defaults and add pnpm vault script (f9169b5)

## [0.1.10] - 2026-11-17

### Features

- **ui:** add 1-click topbar Pencil/Eye toggle between preview and edit (ba62cd3)
- **preview:** render mermaid diagrams lazily with quote-safe HTML extraction (02dd0ad)
- **editor:** add Raw/Edit toolbar toggle and top-right code block language selector (e2d0cbe)
- **ui:** add New note/folder here to file menu and editable Raw Markdown mode (e8a9c51)

## [0.1.9] - 2026-11-16

### Features

- **auth:** add global failed-attempt rate limit on /api/v1/auth/login (788e069)

## [0.1.8] - 2026-11-15

### Features

- **mcp:** support comma-separated key rotation in --mcp-token-file (7507a10)
- **auth:** add --auth-token-file for Web/REST auth with key rotation, tests, and README screenshot (e287584)
- **pwa:** add manifest, service worker, P icon set, and README logo header (483a9de)

### Bug Fixes

- **ui:** align FileContextMenu and NoteViewer action menu with small-screen scrolling (86f9374)

### Documentation

- add Codex to README and move Screenshots above Quick Start (a87663a)
- tighten README tagline and Obsidian/Git audience rows (ab5c4cf)
- refresh screenshots with PageDex P branding and capitalize PageDex in README (6e64487)

### Other Changes

- **ui:** rename sidebar brand label and icon filenames to PageDex (58d01c3)

## [0.1.7] - 2026-11-15

### Features

- **ui:** add UX quick wins, read-only UI, updated API/MCP settings, and 10 Playwright E2E specs (4765904)

### Documentation

- **readme:** improve layout, hero screenshot, MCP snippet, and docs index (267bb49)
- **readme:** add overview description and target audience table (f052961)

## [0.1.6] - 2026-11-15

### Features

- **mcp:** add --mcp modes, --mcp-token-file, --mcp-git, --read-only, 7 new tools, and docs (d5dc725)

### Bug Fixes

- **smoke:** update MCP tool count assertion and add UI screenshots to docs (0accaea)

## [0.1.5] - 2026-11-15

### Features

- **sidebar:** add collapsible Pinned section, scrollable row menu, and lucide-react icons (f91dd56)
- **ui:** split Rename and Move dialogs with reusable FolderPicker (47a6948)
- **ui:** open newly created note in a new tab when another file is open (af49968)

### Bug Fixes

- **ui:** compact expandable FolderPicker, static TiptapEditor import, and preview on new note (7900771)
- **ui:** default to new tab, fix SSE reload race, and add Playwright suite (d8b2049)
- **tabs:** avoid stale activeTabId in StrictMode and missing README blank state (b120cdc)
- **search:** only exclude hiddenFolders from Quick Switcher, not autoCollapsed (337757b)

### Tests

- **playwright:** add edit-save, tabs-wikilinks, and delete-switcher E2E specs (fa82a8c)

### CI

- run Playwright tests in CI workflow (4de3a22)

### Other Changes

- **sidebar:** visually separate Pinned group and All files divider (29b8b11)
- **tabs:** share openInNewTab between FileContextMenu and confirmNewNote (11357c7)

## [0.1.4] - 2026-11-15

### Documentation

- expand user documentation with getting started and MCP/REST guides (2a716bc)

### Other Changes

- include docs/ in npm package files (6af7a3a)

## [0.1.3] - 2026-11-15

### Features

- **ui:** add Download action above Preview in top-right menu (d178640)
- add HTML sandbox, PDF, audio/video, CSV/TSV, and markdown/mdx support (f63232a)
- **cli:** add bin/pagedex.js CLI entrypoint (bd8b7cd)
- **client:** add React + Tiptap UI with mobile edge-swipe and Vite config (5fca00f)
- **server:** add Hono REST, Git, SSE, FTS5, and MCP v2 server (e6a7b32)

### Bug Fixes

- preserve forwarded origin in raw HTML CSP for Vite dev proxy (d95df2a)
- **ci:** specify pnpm version 10 for pnpm/action-setup (4212304)

### Tests

- add REST, Git, and multi-era MCP v2 test suites (99951b7)

### Documentation

- add human docs/ and AI agent .agents/ documentation (37268fe)
- explain the pagedex name in README.md (9296210)
- add README.md, AGENTS.md, and CLAUDE.md (b11c2ce)

### CI

- **release:** create annotated tag and push tag explicitly for gh release (9112621)
- **release:** use npm stage publish for stage-only OIDC trusted publishing (10dd407)
- generate CHANGELOG.md automatically on release (60252fa)
- add GitHub Actions CI and manual OIDC release workflow (c1b38db)

### Other Changes

- add repository field to package.json for npm OIDC provenance (8eaa55d)
- initialize pagedex repository, package.json, and .gitignore (92f9d1e)

## [0.1.2] - 2026-11-15

### Features

- **ui:** add Download action above Preview in top-right menu (d178640)
- add HTML sandbox, PDF, audio/video, CSV/TSV, and markdown/mdx support (f63232a)
- **cli:** add bin/pagedex.js CLI entrypoint (bd8b7cd)
- **client:** add React + Tiptap UI with mobile edge-swipe and Vite config (5fca00f)
- **server:** add Hono REST, Git, SSE, FTS5, and MCP v2 server (e6a7b32)

### Bug Fixes

- preserve forwarded origin in raw HTML CSP for Vite dev proxy (d95df2a)
- **ci:** specify pnpm version 10 for pnpm/action-setup (4212304)

### Tests

- add REST, Git, and multi-era MCP v2 test suites (99951b7)

### Documentation

- add human docs/ and AI agent .agents/ documentation (37268fe)
- explain the pagedex name in README.md (9296210)
- add README.md, AGENTS.md, and CLAUDE.md (b11c2ce)

### CI

- **release:** use npm stage publish for stage-only OIDC trusted publishing (10dd407)
- generate CHANGELOG.md automatically on release (60252fa)
- add GitHub Actions CI and manual OIDC release workflow (c1b38db)

### Other Changes

- add repository field to package.json for npm OIDC provenance (8eaa55d)
- initialize pagedex repository, package.json, and .gitignore (92f9d1e)

## [0.1.1] - 2026-11-15

### Features

- **ui:** add Download action above Preview in top-right menu (d178640)
- add HTML sandbox, PDF, audio/video, CSV/TSV, and markdown/mdx support (f63232a)
- **cli:** add bin/pagedex.js CLI entrypoint (bd8b7cd)
- **client:** add React + Tiptap UI with mobile edge-swipe and Vite config (5fca00f)
- **server:** add Hono REST, Git, SSE, FTS5, and MCP v2 server (e6a7b32)

### Bug Fixes

- preserve forwarded origin in raw HTML CSP for Vite dev proxy (d95df2a)
- **ci:** specify pnpm version 10 for pnpm/action-setup (4212304)

### Tests

- add REST, Git, and multi-era MCP v2 test suites (99951b7)

### Documentation

- add human docs/ and AI agent .agents/ documentation (37268fe)
- explain the pagedex name in README.md (9296210)
- add README.md, AGENTS.md, and CLAUDE.md (b11c2ce)

### CI

- generate CHANGELOG.md automatically on release (60252fa)
- add GitHub Actions CI and manual OIDC release workflow (c1b38db)

### Other Changes

- initialize pagedex repository, package.json, and .gitignore (92f9d1e)
