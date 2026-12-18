import React, { useEffect, useState } from 'react';
import { computeCollapsedDirs, DEFAULT_SETTINGS } from '../../lib/settings.js';

function parseFolderList(raw) {
  return raw
    .split(',')
    .map((x) => x.trim().replace(/^\/+|\/+$/g, ''))
    .filter(Boolean);
}

export default function SettingsModal({
  settingsOpen,
  setSettingsOpen,
  settingsTab,
  setSettingsTab,
  settings,
  setSettings,
  setCollapsed,
  tree = []
}) {
  const [autoCollapsedText, setAutoCollapsedText] = useState(() =>
    settings.autoCollapsed.join(', ')
  );
  const [hiddenFoldersText, setHiddenFoldersText] = useState(() =>
    settings.hiddenFolders.join(', ')
  );

  useEffect(() => {
    if (settingsOpen) {
      setAutoCollapsedText(settings.autoCollapsed.join(', '));
      setHiddenFoldersText(settings.hiddenFolders.join(', '));
    }
  }, [settingsOpen]);

  if (!settingsOpen) return null;

  return (
    <div className="modal-backdrop" onClick={() => setSettingsOpen(false)}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>Settings</h2>
          <button className="btn" onClick={() => setSettingsOpen(false)}>
            Close
          </button>
        </div>

        <div className="settings-tabs">
          {[
            ['general', 'General'],
            ['appearance', 'Appearance'],
            ['files', 'Files & Search'],
            ['shortcuts', 'Shortcuts'],
            ['endpoints', 'API & MCP']
          ].map(([id, label]) => (
            <button
              key={id}
              className={`settings-tab${settingsTab === id ? ' active' : ''}`}
              onClick={() => setSettingsTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="modal-body">
          {settingsTab === 'general' && (
            <>
              <div className="field">
                <label>On startup / first open</label>
                <select
                  value={settings.startupMode}
                  onChange={(e) => setSettings((s) => ({ ...s, startupMode: e.target.value }))}
                >
                  <option value="readme">README.md</option>
                  <option value="last">Last opened note</option>
                  <option value="newtab">New tab launcher</option>
                  <option value="custom">Custom note path</option>
                </select>
                <div className="field-hint">
                  Used when opening the vault without a specific #note in the URL.
                </div>
              </div>
              {settings.startupMode === 'custom' && (
                <div className="field">
                  <label>Custom startup note path</label>
                  <input
                    type="text"
                    placeholder="core/README.md"
                    value={settings.startupPath}
                    onChange={(e) => setSettings((s) => ({ ...s, startupPath: e.target.value }))}
                  />
                </div>
              )}
              <label className="toggle-row">
                <span>Show vault title on New tab</span>
                <input
                  type="checkbox"
                  checked={settings.showNewTabTitle !== false}
                  onChange={(e) => setSettings((s) => ({ ...s, showNewTabTitle: e.target.checked }))}
                />
              </label>
              <label className="toggle-row">
                <span>Auto-save edits</span>
                <input
                  type="checkbox"
                  checked={settings.autoSave !== false}
                  onChange={(e) => setSettings((s) => ({ ...s, autoSave: e.target.checked }))}
                />
              </label>
              {settings.autoSave !== false && (
                <div className="field">
                  <label htmlFor="auto-save-interval">
                    Auto-save interval: {settings.autoSaveInterval ?? DEFAULT_SETTINGS.autoSaveInterval}s
                  </label>
                  <input
                    id="auto-save-interval"
                    type="range"
                    min="1"
                    max="60"
                    step="1"
                    value={Math.min(60, Math.max(1, settings.autoSaveInterval ?? DEFAULT_SETTINGS.autoSaveInterval))}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, autoSaveInterval: Number(e.target.value) }))
                    }
                  />
                  <div className="field-hint">
                    Saves unsaved edits automatically every {settings.autoSaveInterval ?? DEFAULT_SETTINGS.autoSaveInterval}s and when leaving edit mode.
                  </div>
                </div>
              )}
            </>
          )}

          {settingsTab === 'appearance' && (
            <>
              <div className="field">
                <label>Theme</label>
                <select
                  value={settings.theme}
                  onChange={(e) => setSettings((s) => ({ ...s, theme: e.target.value }))}
                >
                  <option value="dark">Dark</option>
                  <option value="light">Light</option>
                </select>
              </div>
              <div className="field">
                <label>Link color</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="color"
                    aria-label="Link color"
                    value={settings.linkColor || (settings.theme === 'light' ? '#6d28d9' : '#8b5cf6')}
                    onChange={(e) => setSettings((s) => ({ ...s, linkColor: e.target.value }))}
                    style={{ width: 44, height: 32, padding: 2, cursor: 'pointer' }}
                  />
                  <span style={{ color: 'var(--muted)', fontSize: '0.85em' }}>
                    {settings.linkColor ? settings.linkColor : 'Using theme accent'}
                  </span>
                  {settings.linkColor && (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => setSettings((s) => ({ ...s, linkColor: '' }))}
                    >
                      Use accent
                    </button>
                  )}
                </div>
                <div className="field-hint">
                  Used for Markdown links, wikilinks, and notebook HTML links. Falls back to the theme accent color
                  when not set.
                </div>
              </div>
              <div className="field">
                <label>Outline &amp; Backlinks panel</label>
                <select
                  value={settings.outlinePosition}
                  onChange={(e) => setSettings((s) => ({ ...s, outlinePosition: e.target.value }))}
                >
                  <option value="right">Right sidebar</option>
                  <option value="bottom">Bottom panel</option>
                  <option value="hidden">Hidden</option>
                </select>
              </div>
              <div className="field">
                <label>Reader font size: {settings.fontSize}px</label>
                <input
                  type="range"
                  min="10"
                  max="50"
                  value={settings.fontSize}
                  onChange={(e) => setSettings((s) => ({ ...s, fontSize: Number(e.target.value) }))}
                />
              </div>
              <div className="field">
                <label>Panel font size: {settings.panelFontSize}px</label>
                <input
                  type="range"
                  min="10"
                  max="36"
                  value={settings.panelFontSize}
                  onChange={(e) => setSettings((s) => ({ ...s, panelFontSize: Number(e.target.value) }))}
                />
              </div>
              <div className="field">
                <label>Toolbar &amp; panel icon size: {settings.toolbarIconSize}px</label>
                <input
                  type="range"
                  min="12"
                  max="32"
                  value={settings.toolbarIconSize}
                  onChange={(e) => setSettings((s) => ({ ...s, toolbarIconSize: Number(e.target.value) }))}
                />
              </div>
              <div className="field">
                <label>Line height: {settings.lineHeight}</label>
                <input
                  type="range"
                  min="1.35"
                  max="2.0"
                  step="0.05"
                  value={settings.lineHeight}
                  onChange={(e) => setSettings((s) => ({ ...s, lineHeight: Number(e.target.value) }))}
                />
              </div>
              <div className="field">
                <label>Max reading width: {settings.maxWidth}px</label>
                <input
                  type="range"
                  min="580"
                  max="980"
                  step="20"
                  value={settings.maxWidth}
                  onChange={(e) => setSettings((s) => ({ ...s, maxWidth: Number(e.target.value) }))}
                />
              </div>
            </>
          )}

          {settingsTab === 'files' && (
            <>
              <div className="field">
                <label>Auto-expand folder levels</label>
                <select
                  value={settings.autoExpandDepth}
                  onChange={(e) => {
                    const depth = Number(e.target.value);
                    setSettings((s) => ({ ...s, autoExpandDepth: depth }));
                    setCollapsed(computeCollapsedDirs(tree, settings.autoCollapsed, depth));
                  }}
                >
                  {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                    <option key={n} value={n}>
                      {n === 0 ? '0 (collapse all)' : n === 10 ? '10 (all)' : `${n} level${n === 1 ? '' : 's'}`}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Auto-collapsed folders (comma-separated)</label>
                <input
                  type="text"
                  placeholder="apps, templates"
                  value={autoCollapsedText}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setAutoCollapsedText(raw);
                    const list = parseFolderList(raw);
                    setSettings((s) => ({ ...s, autoCollapsed: list }));
                    setCollapsed(computeCollapsedDirs(tree, list, settings.autoExpandDepth));
                  }}
                  onBlur={() => setAutoCollapsedText(settings.autoCollapsed.join(', '))}
                />
              </div>
              <div className="field">
                <label>Pasted / dropped image folder</label>
                <select
                  value={settings.imageUploadDir}
                  onChange={(e) => setSettings((s) => ({ ...s, imageUploadDir: e.target.value }))}
                >
                  <option value="same">Same folder as note</option>
                  <option value="assets">assets/ subfolder next to note</option>
                  <option value="vault-assets">Vault root assets/</option>
                </select>
              </div>
              <div className="field">
                <label>Hidden folders (hide from sidebar & search)</label>
                <input
                  type="text"
                  placeholder="ideas, templates"
                  value={hiddenFoldersText}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setHiddenFoldersText(raw);
                    const list = parseFolderList(raw);
                    setSettings((s) => ({ ...s, hiddenFolders: list }));
                  }}
                  onBlur={() => setHiddenFoldersText(settings.hiddenFolders.join(', '))}
                />
              </div>
              <label className="toggle-row">
                <span>Show hidden files &amp; folders (lazy load)</span>
                <input
                  type="checkbox"
                  checked={settings.showHidden === true}
                  onChange={(e) => setSettings((s) => ({ ...s, showHidden: e.target.checked }))}
                />
              </label>
              <div className="field-hint">
                Dot entries like <code>.agents</code> appear in the sidebar and load one level at a time when expanded.
                Known tool folders (<code>.git</code>, <code>.cache</code>, <code>node_modules</code>) stay hidden, and hidden files are not added to search.
              </div>
            </>
          )}

          {settingsTab === 'shortcuts' && (
            <>
              <div className="field">
                <label>Navigation &amp; Workspace</label>
                {[
                  ['Open Quick Switcher', ['Cmd/Ctrl + K', 'Cmd/Ctrl + O', '/']],
                  ['Previous / next tab', ['[', ']', 'Alt + [ / ]']],
                  ['Open file in new tab (sidebar)', ['Double-click', 'Cmd/Ctrl + Click', 'Middle-click']],
                  ['Toggle left files sidebar', ['Cmd/Ctrl + \\']],
                  ['Toggle right outline sidebar', ['Cmd/Ctrl + /']],
                  ['Toggle Preview / Edit', ['Cmd/Ctrl + E']],
                  ['Toggle Raw mode', ['Cmd/Ctrl + Shift + E']],
                  ['Save note (in Editor / Raw)', ['Cmd/Ctrl + S']]
                ].map(([desc, keys]) => (
                  <div className="shortcut-row" key={desc}>
                    <span>{desc}</span>
                    <span className="shortcut-keys">
                      {keys.map((k) => (
                        <kbd className="shortcut-kbd" key={k}>
                          {k}
                        </kbd>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
              <div className="field">
                <label>Quick Switcher &amp; Dialogs</label>
                {[
                  ['Move selection', ['↑', '↓']],
                  ['Open selected file', ['Enter']],
                  ['Close Quick Switcher / dialog', ['Esc']]
                ].map(([desc, keys]) => (
                  <div className="shortcut-row" key={desc}>
                    <span>{desc}</span>
                    <span className="shortcut-keys">
                      {keys.map((k) => (
                        <kbd className="shortcut-kbd" key={k}>
                          {k}
                        </kbd>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}

          {settingsTab === 'endpoints' && (
            <>
              <div className="field">
                <label>REST API (v1) & Raw</label>
                <div className="endpoint-box">GET /api/v1/health — server root &amp; readOnly status</div>
                <div className="endpoint-box">GET /api/v1/tree · GET /api/v1/files?sort=mtime&amp;limit=50</div>
                <div className="endpoint-box">GET /api/v1/search?q=python</div>
                <div className="endpoint-box">GET /api/v1/file?path=README.md (supports ?download=1 &amp; Range)</div>
                <div className="endpoint-box">PUT / POST / PATCH /api/v1/file — {"{ path, content, append? } or { path, target, replacement, replaceAll? }"}</div>
                <div className="endpoint-box">POST /api/v1/file/rename · POST /api/v1/dir/rename · POST /api/v1/file/upload</div>
                <div className="endpoint-box">DELETE /api/v1/file?path=...</div>
                <div className="endpoint-box">GET /api/v1/changes · GET /api/v1/git/diff · POST /api/v1/git/discard · POST /api/v1/git/commit</div>
                <div className="endpoint-box">GET /api/v1/events (SSE) · GET /raw/&lt;path&gt;</div>
                <div className="endpoint-box">POST /api/v1/auth/login · POST /api/v1/auth/logout · GET /api/v1/auth/status</div>
              </div>
              <div className="field">
                <label>MCP Endpoint (/mcp — 2026-07-28, 2025-11-25, 2024-11-05)</label>
                <div className="endpoint-box">Read: list_vault, read_note, search_vault, get_vault_info, get_note_links, git_status, git_diff</div>
                <div className="endpoint-box">Write (--mcp write|full): write_note, move_path</div>
                <div className="endpoint-box">Full (--mcp full, default): delete_note</div>
                <div className="endpoint-box">Git (--mcp-git): git_commit, git_discard</div>
                <div className="endpoint-box">Flags: --auth-token-file &lt;path&gt; · --mcp &lt;read|write|full|off&gt; · --mcp-token-file &lt;path&gt; · --read-only</div>
              </div>
            </>
          )}
        </div>

        <div className="modal-foot">
          <button
            className="btn"
            onClick={() => {
              setSettings(DEFAULT_SETTINGS);
              setCollapsed(
                computeCollapsedDirs(
                  tree,
                  DEFAULT_SETTINGS.autoCollapsed,
                  DEFAULT_SETTINGS.autoExpandDepth
                )
              );
              setAutoCollapsedText(DEFAULT_SETTINGS.autoCollapsed.join(', '));
              setHiddenFoldersText(DEFAULT_SETTINGS.hiddenFolders.join(', '));
            }}
          >
            Reset defaults
          </button>
          <button className="btn primary" onClick={() => setSettingsOpen(false)}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
