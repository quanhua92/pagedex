# Architecture & Invariants

## Runtime Topology

- **Production / `npx pagedex`:** `bin/pagedex.js` parses CLI flags (`[dir]`, `-p/--port`, `-H/--host`, `-o/--open`) into env vars and starts `src/server/index.js` on a single port (`4321` by default).
- **Development (`pnpm dev`):** `src/server/dev.js` spawns `node --watch src/server/index.js` (`:4321`) and `vite` (`:5173`). `vite.config.js` proxies `/api/v1`, `/raw`, and `/mcp` with `xfwd: true` to `127.0.0.1:4321`.

## Server Surface (`src/server/`)

- `GET /api/v1/health`, `/tree` (supports `?refresh=1`), `/files`, `/search`, `/file` (supports `?download=1` and HTTP `Range`), `PUT/POST/PATCH/DELETE /api/v1/file`, `POST /api/v1/file/upload`, `POST /api/v1/file/rename`, `POST/DELETE /api/v1/dir`, `POST /api/v1/dir/rename` (`src/server/routes/files.js`)
- `GET /raw/*` (`src/server/routes/files.js`): path-based static/raw serving for sandboxed HTML previews and sibling assets (`style.css`, `app.js`, `data.json`). Sends `Access-Control-Allow-Origin: *` when auth is off, supports HTTP `Range`, and attaches an origin-scoped `Content-Security-Policy` on `.html`/`.htm`. When vault auth is on, it requires a signed path token (`/raw/~t.<vault>.<expiry>.<sig>/<path>`, `src/server/raw-token.js`) or a Bearer token, and sends `Access-Control-Allow-Origin: null`, `Referrer-Policy: no-referrer` and `Cache-Control: private`.
- `GET /api/v1/raw-token` (`src/server/routes/files.js`): returns `{ token, expiresAt, ttlMs }` for the active vault (`{ token: null }` when auth is off). TTL is 1h (`PAGEDEX_RAW_TTL_MS` overrides it).
- `GET /api/v1/changes`, `/git/diff`, `POST /api/v1/git/discard`, `/git/commit` (`src/server/routes/git.js`)
- `GET /api/v1/events` (`src/server/routes/events.js`): `fs.watch` SSE stream for live tree/file reloads.
- `ALL /mcp` (`src/server/mcp.js`): Multi-era MCP endpoint (`2026-07-28` `server/discover`, `2025-11-25` Streamable HTTP, `2024-11-05` HTTP+SSE).

## Security Invariants

1. `src/server/index.js` rejects `POST`/`PUT`/`PATCH`/`DELETE` on `/api/v1/*` when `Origin === 'null'` (`403 Forbidden`).
2. `resolveSafe()` (`src/server/paths.js`) blocks `..` traversal outside `VAULT_ROOT`.
3. `/raw/*` rejects `isProtectedPath()` (`.git`, `node_modules`, `dist`) and `.env*` basenames (`404`).
4. HTML previews in `src/client/components/NoteViewer.jsx` use `<iframe src="/raw/..." sandbox="allow-scripts" />` without `allow-same-origin`. With auth on, the URL carries the signed token from `src/client/hooks/useRawToken.js`.
5. `/raw/<token>/…` URLs are secrets: a token opens every non-protected file in its vault until it expires. A bad token returns `401` and never falls back to serving the path.

## Client File-Type Routing (`src/client/`)

- `src/client/lib/paths.js` defines predicates: `isMarkdownPath`, `isImagePath`, `isSvgPath`, `isPdfPath`, `isAudioPath`, `isVideoPath`, `isHtmlPath`, `isCsvPath`, `isNotebookPath`, `isDownloadOnlyPath`.
- Image gallery: `getImageSiblings(flatFiles, path)` in `lib/paths.js` returns same-folder images (natural sort). When there are 2 or more, `NoteViewer.jsx` enters gallery mode and renders `ImageNavBar.jsx` (prev/next, "n / N", thumbnails windowed to ±15) pinned at the bottom, so the bar does not move between image ratios. Keys: ←/→ (skipped while typing or when a modal is open); swipe via `lib/useImageSwipe.js`. `NotePane.jsx` `handleNavigateImage` reuses the tab, runs one navigation at a time and confirms before discarding unsaved edits. The lightbox scales small images up, and a click anywhere closes it.
- `src/client/hooks/usePaneState.js` (`openFile`) manages per-pane tabs/buffers and skips `res.text()` for non-SVG images, PDFs, audio, video, and download-only binaries (using `HEAD` instead).
- Reading position per tab: `src/client/lib/scrollAnchor.js` stores *which* `.doc` block sat under the top of the viewport (index + offset, pixels only as a fallback), because a note's height is not final at first paint — mermaid blocks become tall SVGs after an async import and images carry no intrinsic size. `usePaneState.js` saves an anchor in `saveTabScroll()` when a tab is left and replays it with `restoreScrollAnchor()` when it is reopened; that helper re-aligns on every `ResizeObserver` reflow for up to 6s with `overflow-anchor: none` on the container, and yields to the reader on a scroll gesture, an external scroll, or a newer load.
- `src/client/components/MultiNoteViewer.jsx` + `NotePane.jsx` coordinate single-pane (`'single'`) and split-pane (`'right' | 'down'`) layouts with active-pane tracking; `src/client/components/NoteViewer.jsx` renders per-type views (including `NotebookViewer.jsx` via `@jupyter-kit/react` for `.ipynb`); `src/client/components/TopbarAndTabs.jsx` exposes `Download`, view modes, and split-pane controls in the top-right options menu.

## External Search Index

`src/server/search-index.js` uses Node's built-in `node:sqlite` (`DatabaseSync`, requires Node `>= 22.5.0`) and stores FTS5 trigram indexes at `~/.cache/pagedex/<sha256>.db` (or `PAGEDEX_INDEX_DIR` / `PAGEDEX_INDEX_PATH`) so target folders remain clean.
