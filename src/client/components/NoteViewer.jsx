import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Folder, Home, Plus, Search, Settings } from 'lucide-react';
import { parseDelimitedText } from '../lib/csv.js';
import { getImageSiblings, isTextEditablePath } from '../lib/paths.js';
import { useImageSwipe } from '../lib/useImageSwipe.js';
import { useBackCloses } from '../lib/useBackCloses.js';
import { drawDiagram } from '../lib/drawDiagram.js';
import { useRawToken } from '../hooks/useRawToken.js';
import ImageNavBar from './ImageNavBar.jsx';
import TiptapEditor from '../TiptapEditor.jsx';
import RawEditor from './RawEditor.jsx';
import NotebookViewer from './NotebookViewer.jsx';

const WELCOME_PREFIXES = [
  'Welcome to',
  'Back in',
  'Exploring',
  'Notes in',
  'Ready in',
  'Opening',
  'Inside',
  'Workspace:',
  'Knowledge base:',
  'Writing in'
];

export default function NoteViewer({
  scrollRef,
  activePath,
  vaultName = '',
  openNewNoteDialog,
  openFile,
  openSwitcher,
  setDrawerOpen,
  setSettingsOpen,
  isImg,
  isSvg,
  isMarkdown,
  isPdf,
  isAudio,
  isVideo,
  isHtml,
  isCsv,
  isNotebook = false,
  flatFiles = [],
  reloadTick,
  isBinaryDownload,
  viewMode,
  setViewMode,
  settings,
  diffData,
  requestDiscard,
  content,
  draftContent,
  saving,
  dirty,
  setDraftContent,
  setDirty,
  saveActiveNote,
  discardDraft,
  highlightedRawHtml,
  handleDocClick,
  renderedHtml,
  pendingJumpQuery = null, // { query, path } of a search hit to scroll to
  onClearJumpQuery,
  pendingHeading = null,
  onClearHeading,
  readOnly = false,
  onNavigateImage,
  isActive = true
}) {
  const editorValue = dirty ? draftContent : content;
  const saveTitle =
    settings.autoSave !== false
      ? `Auto-save every ${settings.autoSaveInterval ?? 10}s (Cmd/Ctrl+S)`
      : 'Save (Cmd/Ctrl+S)';
  const docRef = useRef(null);
  const [lightbox, setLightbox] = useState(null); // { src, alt }
  const welcomePrefix = useMemo(
    () => WELCOME_PREFIXES[Math.floor(Math.random() * WELCOME_PREFIXES.length)],
    [vaultName, activePath]
  );

  useEffect(() => {
    if (viewMode !== 'preview' || !isMarkdown || !docRef.current) return;
    const blocks = Array.from(docRef.current.querySelectorAll('.mermaid-block'));
    if (blocks.length === 0) return;

    let cancelled = false;
    const isDark = settings.theme === 'dark';
    const baseConfig = {
      startOnLoad: false,
      theme: isDark ? 'dark' : 'default',
      securityLevel: 'strict'
    };

    const renderBlock = async (block, code, { anyway = false } = {}) => {
      const id = `mermaid-${Math.random().toString(36).slice(2, 10)}`;
      try {
        const svg = await drawDiagram(id, code, baseConfig, { anyway });
        if (cancelled) return false;
        block.innerHTML = `<div class="mermaid-svg">${svg}</div>`;
        if (isDark) {
          const printId = `mermaid-p-${Math.random().toString(36).slice(2, 10)}`;
          try {
            const printSvg = await drawDiagram(
              printId,
              code,
              { startOnLoad: false, theme: 'default', securityLevel: 'strict' },
              { anyway }
            );
            if (!cancelled) {
              const printDiv = document.createElement('div');
              printDiv.className = 'mermaid-svg-print';
              printDiv.innerHTML = printSvg;
              block.appendChild(printDiv);
            }
          } catch {
            // Keep dark SVG fallback if light re-render fails
          }
        }
        return true;
      } catch (err) {
        if (cancelled) return false;
        block.querySelector('.mermaid-error')?.remove();
        const note = document.createElement('div');
        note.className = 'mermaid-error';
        if (err?.name === 'FrozeBefore') {
          const msg = document.createElement('span');
          msg.textContent = 'Skipped: this diagram previously froze the page. ';
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn';
          btn.textContent = 'Render anyway';
          btn.style.marginLeft = '6px';
          btn.onclick = () => {
            note.remove();
            void renderBlock(block, code, { anyway: true });
          };
          note.append(msg, btn);
        } else {
          note.textContent = `Mermaid error: ${err?.message || 'Invalid diagram syntax'}`;
        }
        block.prepend(note);
        return false;
      }
    };

    (async () => {
      for (const block of blocks) {
        if (cancelled) return;
        const code = block.querySelector('code')?.textContent || '';
        await renderBlock(block, code);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [renderedHtml, viewMode, isMarkdown, settings.theme]);

  useBackCloses(Boolean(lightbox), () => setLightbox(null));

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setLightbox(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);

  useEffect(() => {
    if (!pendingJumpQuery || viewMode !== 'preview' || !isMarkdown || !docRef.current) return;
    // The hit belongs to one note, so wait for that note rather than searching
    // whatever is on screen: the pane renders the new path with the previous
    // note's content for a render or two first.
    if (pendingJumpQuery.path && pendingJumpQuery.path !== activePath) return;
    const q = (pendingJumpQuery.query || '').trim().toLowerCase();
    if (!q) {
      onClearJumpQuery?.();
      return;
    }
    const walker = document.createTreeWalker(docRef.current, NodeFilter.SHOW_TEXT);
    let node;
    let foundMark = null;
    while ((node = walker.nextNode())) {
      const val = node.nodeValue || '';
      const idx = val.toLowerCase().indexOf(q);
      if (idx !== -1 && node.parentElement && !node.parentElement.closest('button')) {
        const range = document.createRange();
        range.setStart(node, idx);
        range.setEnd(node, idx + q.length);
        const mark = document.createElement('mark');
        mark.className = 'search-jump-hit';
        try {
          range.surroundContents(mark);
          foundMark = mark;
        } catch {
          node.parentElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        break;
      }
    }
    if (foundMark) {
      foundMark.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const timer = setTimeout(() => {
        if (foundMark.parentNode) {
          const text = document.createTextNode(foundMark.textContent || '');
          foundMark.parentNode.replaceChild(text, foundMark);
        }
      }, 2500);
      onClearJumpQuery?.();
      return () => clearTimeout(timer);
    }
    // Not found yet: the target note's HTML may still be a render away, so keep
    // the query for the next commit, and give up after a moment so a word that is
    // simply not in the note cannot leak into a later open.
    const giveUp = setTimeout(() => onClearJumpQuery?.(), 3000);
    return () => clearTimeout(giveUp);
  }, [pendingJumpQuery, activePath, renderedHtml, viewMode, isMarkdown, onClearJumpQuery]);

  useEffect(() => {
    if (!pendingHeading) return;
    if (pendingHeading.path !== activePath || !isMarkdown) {
      onClearHeading?.();
      return;
    }
    if (viewMode !== 'preview' || !docRef.current) return;
    const el = docRef.current.querySelector(`[id="${CSS.escape(pendingHeading.id)}"]`);
    onClearHeading?.(); // one-shot: the note is already loaded when this is set
    if (!el) return;
    // Two frames so the scroll-to-top reset from openFile runs first.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    );
  }, [pendingHeading, activePath, renderedHtml, viewMode, isMarkdown, onClearHeading]);

  const csvRows = useMemo(() => {
    if (!isCsv || viewMode !== 'preview' || !content) return [];
    const delimiter = activePath.toLowerCase().endsWith('.tsv') ? '\t' : ',';
    return parseDelimitedText(content, delimiter);
  }, [isCsv, viewMode, content, activePath]);

  const imageSiblings = useMemo(
    () => (isImg ? getImageSiblings(flatFiles, activePath) : null),
    [isImg, flatFiles, activePath]
  );
  const galleryMode = Boolean(imageSiblings && onNavigateImage && isImg && !(isSvg && viewMode === 'raw'));
  const imgWrapRef = useRef(null);
  const stepImage = (delta) => {
    if (!imageSiblings || !onNavigateImage) return;
    const next = imageSiblings.items[imageSiblings.index + delta];
    if (next) onNavigateImage(next);
  };
  useImageSwipe(imgWrapRef, {
    enabled: !!imageSiblings && !!onNavigateImage && !lightbox,
    onPrev: () => stepImage(-1),
    onNext: () => stepImage(1)
  });
  const fileUrl = activePath
    ? `/api/v1/file?path=${encodeURIComponent(activePath)}&t=${reloadTick}`
    : '';
  const downloadUrl = activePath
    ? `/api/v1/file?path=${encodeURIComponent(activePath)}&download=1`
    : '';
  const rawToken = useRawToken(Boolean(isHtml && activePath), vaultName);
  const rawHtmlUrl = activePath
    ? `/raw/${rawToken.token ? `${rawToken.token}/` : ''}${activePath
        .split('/')
        .map(encodeURIComponent)
        .join('/')}?t=${reloadTick}`
    : '';
  return (
    <div ref={scrollRef} className={`content-scroll${galleryMode ? ' gallery' : ''}`}>
      {!activePath ? (
        <div className="new-tab-view">
          {settings.showNewTabTitle !== false && vaultName && (
            <h1 className="new-tab-title">
              {welcomePrefix} <span className="new-tab-vault">{vaultName}</span>
            </h1>
          )}
          {!readOnly && (
            <button className="new-tab-btn" onClick={() => openNewNoteDialog('')}>
              <Plus size={16} strokeWidth={1.9} />
              <span>Create new note</span>
            </button>
          )}
          <button className="new-tab-btn" onClick={() => openFile('README.md')}>
            <Home size={16} strokeWidth={1.9} />
            <span>Go to README</span>
          </button>
          <button className="new-tab-btn" onClick={openSwitcher}>
            <Search size={16} strokeWidth={1.9} />
            <span>Go to file</span>
          </button>
          <button className="new-tab-btn" onClick={() => setDrawerOpen(true)}>
            <Folder size={16} strokeWidth={1.9} />
            <span>Browse files</span>
          </button>
          <button className="new-tab-btn" onClick={() => setSettingsOpen(true)}>
            <Settings size={16} strokeWidth={1.9} />
            <span>Settings</span>
          </button>
        </div>
      ) : isImg && !(isSvg && viewMode === 'raw') ? (
        <div className="image-view">
          <div className="doc img-wrap" ref={imgWrapRef}>
            <img
              src={fileUrl}
              alt={activePath}
              onClick={() => setLightbox({ src: fileUrl, alt: activePath })}
            />
          </div>
          {imageSiblings && onNavigateImage && (
            <ImageNavBar
              items={imageSiblings.items}
              index={imageSiblings.index}
              onNavigate={onNavigateImage}
              active={isActive}
              rawUrl={(p) => `/api/v1/file?path=${encodeURIComponent(p)}&t=${reloadTick}`}
            />
          )}
        </div>
      ) : isPdf ? (
        <div className="media-viewer pdf-viewer">
          <div className="media-bar">
            <span>{activePath.split('/').pop()}</span>
            <a className="btn" href={downloadUrl} download={activePath.split('/').pop()}>
              Download PDF
            </a>
          </div>
          <iframe className="pdf-frame" src={fileUrl} title={activePath} />
        </div>
      ) : isAudio ? (
        <div className="doc binary-card audio-viewer">
          <div className="binary-card-name">{activePath.split('/').pop()}</div>
          <div className="binary-card-path">{activePath}</div>
          <audio controls src={fileUrl} style={{ width: '100%', maxWidth: 460 }} />
          <a
            className="btn"
            href={downloadUrl}
            download={activePath.split('/').pop()}
            style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 12 }}
          >
            Download audio
          </a>
        </div>
      ) : isVideo ? (
        <div className="media-viewer video-viewer">
          <div className="media-bar">
            <span>{activePath.split('/').pop()}</span>
            <a className="btn" href={downloadUrl} download={activePath.split('/').pop()}>
              Download video
            </a>
          </div>
          <video controls src={fileUrl} className="video-player" />
        </div>
      ) : isBinaryDownload ? (
        <div className="doc binary-card">
          <div className="binary-card-name">{activePath.split('/').pop()}</div>
          <div className="binary-card-path">{activePath}</div>
          <a
            className="btn primary"
            href={`/api/v1/file?path=${encodeURIComponent(activePath)}&download=1`}
            download={activePath.split('/').pop()}
            style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            Download file
          </a>
        </div>
      ) : viewMode === 'diff' ? (
        <div className="diff-wrap" style={{ maxWidth: `${settings.maxWidth + 80}px` }}>
          <div className="diff-head">
            <span style={{ fontSize: 13, color: 'var(--muted)' }}>
              {diffData?.untracked ? 'Untracked file' : `${diffData?.hunks?.length || 0} hunk(s)`}
            </span>
            {diffData?.hunks?.length > 0 && (
              <button className="btn" style={{ color: '#f87171' }} onClick={() => requestDiscard()}>
                Discard file
              </button>
            )}
          </div>
          {!diffData || diffData.hunks.length === 0 ? (
            <div className="empty-note">No uncommitted changes for this file.</div>
          ) : (
            diffData.hunks.map((hunk, hIdx) => (
              <div key={hIdx} className="diff-hunk">
                <div className="diff-hunk-bar">
                  <span>{hunk.header}</span>
                  {!diffData.untracked && (
                    <button className="btn" onClick={() => requestDiscard({ hunkIndex: hIdx })}>
                      Discard hunk
                    </button>
                  )}
                </div>
                {hunk.lines.map((line, lIdx) => (
                  <div key={lIdx} className={`diff-line ${line.type}`}>
                    <span className="diff-ln">{line.newLine ?? line.oldLine ?? ''}</span>
                    <span className="diff-sig">
                      {line.type === 'add' ? '+' : line.type === 'del' ? '-' : ' '}
                    </span>
                    <span className="diff-txt">{line.text || ' '}</span>
                    {!diffData.untracked && line.type !== 'context' ? (
                      <button
                        className="diff-discard-btn"
                        title="Discard line"
                        onClick={() =>
                          requestDiscard({
                            hunkIndex: hIdx,
                            lineIndex: lIdx,
                            previewText: `${line.type === 'add' ? '+' : '-'} ${line.text}`
                          })
                        }
                      >
                        ↺
                      </button>
                    ) : (
                      <span />
                    )}
                  </div>
                ))}
              </div>
            ))
          )}
        </div>
      ) : viewMode === 'edit' && isMarkdown ? (
        <TiptapEditor
          fileKey={activePath}
          content={editorValue}
          flatFiles={flatFiles}
          imageUploadDir={settings.imageUploadDir}
          fontSize={settings.fontSize}
          lineHeight={settings.lineHeight}
          maxWidth={settings.maxWidth}
          saving={saving}
          dirty={dirty}
          saveTitle={saveTitle}
          onChange={(md) => {
            setDraftContent(md);
            setDirty(md !== content);
          }}
          onSave={saveActiveNote}
          onDiscard={discardDraft}
          onSwitchToRaw={() => setViewMode('raw')}
        />
      ) : isHtml && viewMode === 'preview' ? (
        <div className="media-viewer html-viewer">
          {rawToken.ready && (
            <iframe
              className="html-frame"
              src={rawHtmlUrl}
              sandbox="allow-scripts"
              title={activePath}
            />
          )}
        </div>
      ) : isCsv && viewMode === 'preview' ? (
        <div
          className="doc csv-wrap"
          style={{
            fontSize: `${Math.max(12, settings.fontSize - 1)}px`,
            maxWidth: `${settings.maxWidth + 160}px`
          }}
        >
          {csvRows.length === 0 ? (
            <div className="empty-note">Empty table.</div>
          ) : (
            <div className="csv-scroll">
              <table>
                <thead>
                  <tr>
                    {csvRows[0].map((cell, idx) => (
                      <th key={idx}>{cell}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {csvRows.slice(1).map((row, rIdx) => (
                    <tr key={rIdx}>
                      {csvRows[0].map((_, cIdx) => (
                        <td key={cIdx}>{row[cIdx] ?? ''}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : isNotebook && viewMode === 'preview' ? (
        <NotebookViewer content={content} settings={settings} />
      ) : (viewMode === 'raw' || (viewMode === 'edit' && !isMarkdown)) && isTextEditablePath(activePath) && !readOnly ? (
        <RawEditor
          value={editorValue}
          fontSize={settings.fontSize}
          lineHeight={settings.lineHeight}
          maxWidth={settings.maxWidth}
          saving={saving}
          dirty={dirty}
          saveTitle={saveTitle}
          label={isMarkdown ? 'Raw Markdown' : 'Edit Text'}
          onChange={(md) => {
            setDraftContent(md);
            setDirty(md !== content);
          }}
          onSave={saveActiveNote}
          onDiscard={discardDraft}
          onSwitchToEdit={isMarkdown ? () => setViewMode('edit') : undefined}
        />
      ) : viewMode === 'raw' || !isMarkdown ? (
        <pre
          className="raw-view"
          style={{
            fontSize: `${Math.max(12, settings.fontSize - 2)}px`,
            maxWidth: `${settings.maxWidth + 80}px`
          }}
        >
          <code className="hljs" dangerouslySetInnerHTML={{ __html: highlightedRawHtml }} />
        </pre>
      ) : (
        <div
          ref={docRef}
          className="doc"
          style={{
            fontSize: `${settings.fontSize}px`,
            lineHeight: settings.lineHeight,
            maxWidth: `${settings.maxWidth}px`
          }}
          onClick={(e) => {
            const img = e.target.closest('img');
            if (img && !e.target.closest('a')) {
              setLightbox({ src: img.src, alt: img.alt || '' });
              return;
            }
            handleDocClick(e);
          }}
          dangerouslySetInnerHTML={{ __html: renderedHtml }}
        />
      )}
      {lightbox && (
        <div className="lightbox-backdrop" onClick={() => setLightbox(null)}>
          {/* The img box fills the screen (object-fit: contain), so a click anywhere closes it. */}
          <img className="lightbox-img" src={lightbox.src} alt={lightbox.alt} />
        </div>
      )}
    </div>
  );
}
