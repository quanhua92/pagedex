# AGENTS.md — pagedex

For detailed AI agent playbooks and architecture notes, see [`.agents/README.md`](./.agents/README.md). Human-facing guides live in [`docs/README.md`](./docs/README.md).

## Overview

`pagedex` is a standalone Node.js CLI & web server (`bin/pagedex.js` + `src/server/` + `src/client/`) that turns any local directory of Markdown files into a web viewer/editor, REST API, and multi-era MCP server on a single port (`4321` by default).

## Layout

```text
pagedex/
├── .agents/                        # AI-agent architecture & change playbooks
├── docs/                           # Human-facing guides (supported files, security, dev)
├── bin/
│   └── pagedex.js                  # CLI entrypoint (npx pagedex [dir] --port --host --open)
├── src/
│   ├── server/
│   │   ├── index.js                # Hono server, Origin: null guard, /api/v1, /mcp, dist/ serving
│   │   ├── auth.js                 # Token-file auth, HMAC cookie, login rate limiting
│   │   ├── raw-token.js            # Signed short-lived /raw path token (auth-on HTML previews)
│   │   ├── dev.js                  # Concurrent API (:4321) + Vite (:5173) dev launcher
│   │   ├── paths.js                # VAULT_ROOT, IGNORED, MIME_TYPES, resolveSafe, isProtectedPath
│   │   ├── vault-cache.js          # In-memory tree, fileStats, backlinks cache
│   │   ├── vault-manager.js        # Multi-vault context, PAGEDEX_ROOT_CONFIG, auto-reload
│   │   ├── fs-ops.js               # Note CRUD, rename, upload
│   │   ├── git.js                  # Git status, diff, line/file discard, commit & push
│   │   ├── vault.js                # Barrel re-export
│   │   ├── zip.js                  # Folder zip download (GET /api/v1/folder-zip) and zip upload/extract (POST /api/v1/folder-zip/upload); shared shouldInclude()
│   │   ├── search-index.js         # SQLite FTS5 trigram index (~/.cache/pagedex/<hash>.db)
│   │   ├── mcp.js                  # Multi-era MCP server (@modelcontextprotocol/server + SSE)
│   │   └── routes/
│   │       ├── files.js            # /api/v1/* file/tree/search/Range + /raw/* (CSP/CORS)
│   │       ├── git.js              # /api/v1/changes, /git/diff, /git/discard, /git/commit
│   │       └── events.js           # fs.watch + /api/v1/events (SSE)
│   └── client/
│       ├── index.html
│       ├── main.jsx
│       ├── App.jsx                 # Tabs, editor/preview/diff/raw, SSE live reload, edge swipe
│       ├── TiptapEditor.jsx        # Lazy-loaded WYSIWYG Markdown editor
│       ├── styles.css
│       ├── lib/
│       │   ├── useEdgeSwipe.js     # Live finger-tracking left/right drawer gestures
│       │   ├── useImageSwipe.js    # Left/right swipe between same-folder images
│       │   ├── settings.js
│       │   ├── paths.js            # File-type predicates (markdown, image, pdf, audio/video, html, csv)
│       │   ├── csv.js              # Quoted CSV/TSV parser
│       │   ├── scrollAnchor.js     # Block-anchored reading position for tab switches
│       │   └── markdown.js
│       ├── hooks/                  # usePaneState, useGitOps, useLayoutState, useQuickSwitcher, useFileCrud, useRawToken
│       ├── components/             # MultiNoteViewer, NotePane, TopbarAndTabs, NoteViewer, ImageNavBar, RawEditor, Sidebar, OutlineSidebar, modals
│       └── public/
│           └── sw.js               # PWA service worker (bypasses /api/*, /mcp, SSE)
├── test/
│   ├── api-mcp.test.js             # Unit/integration tests (node --test)
│   ├── auth.test.js                # Auth token-file, cookie rotation, rate-limit tests
│   ├── mcp-modes.test.js           # --mcp read/write/full/off and --read-only tests
│   ├── multi-vault.test.js         # PAGEDEX_ROOT_CONFIG, allowGlobalAuth, and auto-reload tests
│   ├── playwright/                 # Playwright E2E specs
│   └── smoke.js                    # REST + MCP v2 (2026-07-28, 2025-11-25, 2024-11-05 SSE) smoke suite
├── dist/                           # Prebuilt Vite client bundle (gitignored, published to npm)
├── package.json
└── vite.config.js                  # Proxies /api/v1, /raw, /mcp (xfwd: true) to :4321
```

## Key Invariants

1. **Node `>= 22.5.0`:** Uses `node:sqlite` (`DatabaseSync`) in `src/server/search-index.js`.
2. **External FTS5 cache:** `search-index.js` writes to `~/.cache/pagedex/<sha256>.db` (or `PAGEDEX_INDEX_DIR` / `PAGEDEX_INDEX_PATH`) so `npx pagedex` never creates untracked `.db` files inside the target directory.
3. **Single-port production serving:** `vite build` outputs to `dist/`. In production / `npx`, `src/server/index.js` serves `dist/`, `/api/v1/*`, `/raw/*`, and `/mcp` on port `4321` (or `--port` / `PORT`).
4. **Multi-era MCP endpoint (`/mcp`):** Backed by `@modelcontextprotocol/server` `createMcpHandler` (2026-07-28 `server/discover` + 2025-11-25 `initialize`) plus `WebStandardSSEServerTransport` (2024-11-05 HTTP+SSE).
5. **Sandboxed HTML previews (`/raw/*`):** HTML previews use `<iframe src="/raw/..." sandbox="allow-scripts" />` (without `allow-same-origin`). `src/server/index.js` rejects `Origin: null` mutations on `/api/v1/*` (`403`), and `/raw/*.html` sets an origin-scoped `Content-Security-Policy` plus `Access-Control-Allow-Origin: *` for sibling assets. When vault auth is on, `/raw/*` instead requires a signed path token (`/raw/~t.<vault>.<expiry>.<sig>/<path>`, `src/server/raw-token.js`, fetched via `GET /api/v1/raw-token`) and sends `Access-Control-Allow-Origin: null`.

## Commands

```bash
pnpm install      # Install dependencies
pnpm dev          # Start server (:4321) + Vite HMR (:5173)
pnpm build        # Build dist/ (required before npm publish or running bin/pagedex.js)
pnpm test         # Run test/api-mcp.test.js
pnpm smoke        # Run REST + MCP smoke checks
```
