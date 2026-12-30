import { useEffect, useMemo, useRef, useState } from 'react';
import {
  baseTitle,
  isAudioPath,
  isCsvPath,
  isDownloadOnlyPath,
  isHtmlPath,
  isImagePath,
  isMarkdownPath,
  isNotebookPath,
  isPdfPath,
  isSvgPath,
  isVideoPath
} from '../lib/paths.js';
import { highlightRawFile, renderMarkdownWithLinks } from '../lib/markdown.js';
import { captureScrollAnchor, restoreScrollAnchor } from '../lib/scrollAnchor.js';

let nextTabSeq = 1;
const makeTabId = () => `tab-${++nextTabSeq}`;

/**
 * Manage a single viewer/editor pane's tabs, document buffer, view mode, and rendered output.
 */
export function usePaneState({
  initialPath = null,
  flatFiles = [],
  onOpenCleanup,
  onDiffRequestedRef,
  onTabsOpenClose,
  onUnauthorized,
  showToast,
  persistNavigation = true,
  autoSave = true,
  autoSaveInterval = 10,
  readOnly = false
}) {
  const [tabs, setTabs] = useState(() => [
    { id: makeTabId(), path: initialPath, title: baseTitle(initialPath), preview: '' }
  ]);
  const [activeTabId, setActiveTabId] = useState('tab-1');
  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];
  const activePath = activeTab?.path || '';
  const [content, setContent] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [viewMode, setViewModeState] = useState('preview'); // 'preview' | 'edit' | 'diff' | 'raw'
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [pendingHeading, setPendingHeading] = useState(null); // { path, id } to scroll to after a link opens a note
  const clearPendingHeading = () => setPendingHeading(null);

  const scrollRef = useRef(null);
  const tabScrollRef = useRef(new Map()); // tab id -> { path, ...anchor }, so switching back keeps your place
  const domTabIdRef = useRef(null); // tab whose note is actually in the scroll container right now
  const domPathRef = useRef(''); // file currently rendered in the scroll container
  const restoreSeqRef = useRef(0); // newer loads cancel older scroll-restore loops
  const cancelRestoreRef = useRef(null); // stops the in-flight restore loop
  const suppressRestoreRef = useRef(false); // a jump target outranks the saved position
  const activePathRef = useRef(activePath);
  const activeTabIdRef = useRef(activeTab?.id || activeTabId);
  const tabsRef = useRef(tabs);
  const draftContentRef = useRef(draftContent);
  const dirtyRef = useRef(dirty);
  const savingRef = useRef(saving);
  const viewModeRef = useRef(viewMode);
  const lastSelfSaveRef = useRef({ path: '', at: 0 });
  const lastAutoSaveErrorRef = useRef(0);
  const saveActiveNoteRef = useRef(null);
  const runningSaveRef = useRef(null);
  const onUnauthorizedRef = useRef(onUnauthorized);
  onUnauthorizedRef.current = onUnauthorized;
  activePathRef.current = activePath;
  activeTabIdRef.current = activeTab?.id || activeTabId;
  tabsRef.current = tabs;
  draftContentRef.current = draftContent;
  dirtyRef.current = dirty;
  savingRef.current = saving;
  viewModeRef.current = viewMode;

  async function flushOrConfirmLeave(confirmMessage = 'You have unsaved changes. Discard them?') {
    if (!dirtyRef.current) return true;
    if (autoSave && !readOnly && activePathRef.current) {
      for (let pass = 0; pass < 3 && dirtyRef.current; pass++) {
        const ok = await saveActiveNoteRef.current?.(draftContentRef.current, { silent: true });
        if (!ok) {
          return window.confirm('Could not save your changes. Discard unsaved changes and continue?');
        }
      }
      if (!dirtyRef.current) return true;
    }
    return window.confirm(confirmMessage);
  }

  function setViewMode(nextOrUpdater) {
    const prev = viewModeRef.current;
    const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(prev) : nextOrUpdater;
    const leavingEditor = (prev === 'edit' || prev === 'raw') && (next === 'preview' || next === 'diff');
    if (leavingEditor && autoSave && !readOnly && dirtyRef.current && activePathRef.current) {
      flushOrConfirmLeave('Could not save your changes. Switch view without saving?').then((ok) => {
        if (!ok) return;
        setViewModeState(next);
        if (next === 'diff' && activePathRef.current) {
          onDiffRequestedRef?.current?.(activePathRef.current);
        }
      });
      return;
    }
    setViewModeState(next);
  }

  // Called before the next search hit is scrolled to, so the remembered reading
  // position does not pull the view back off the match.
  function suppressNextRestore() {
    suppressRestoreRef.current = true;
  }

  // Save under the tab that owns the DOM on screen, then forget it, so the next
  // save cannot attribute a blank or still-loading view to that tab.
  function saveTabScroll() {
    const id = domTabIdRef.current;
    const anchor = id ? captureScrollAnchor(scrollRef.current) : null;
    if (anchor) tabScrollRef.current.set(id, { ...anchor, path: domPathRef.current });
    domTabIdRef.current = null;
  }

  async function openFile(
    relPath,
    preserveScroll = false,
    targetTabId = activeTab?.id || activeTabId,
    restoreScroll = false,
    { keepTyped = false, skipLeaveGuard = false } = {}
  ) {
    if (relPath !== activePathRef.current && !skipLeaveGuard) {
      const ok = await flushOrConfirmLeave('You have unsaved changes. Discard and open another file?');
      if (!ok) return false;
    }
    const restoreSeq = ++restoreSeqRef.current;
    cancelRestoreRef.current?.();
    const suppressRestore = suppressRestoreRef.current;
    suppressRestoreRef.current = false;
    if (!relPath) {
      setContent('');
      return true;
    }
    const prevScroll = scrollRef.current?.scrollTop ?? 0;

    let nextPreview = '';
    const isBinaryMedia =
      (isImagePath(relPath) && !isSvgPath(relPath)) ||
      isPdfPath(relPath) ||
      isAudioPath(relPath) ||
      isVideoPath(relPath) ||
      isDownloadOnlyPath(relPath);
    if (isBinaryMedia) {
      const checkRes = await fetch(`/api/v1/file?path=${encodeURIComponent(relPath)}`, {
        method: 'HEAD'
      });
      if (restoreSeq !== restoreSeqRef.current) return false;
      if (checkRes.status === 401) {
        onUnauthorizedRef.current?.();
        return false;
      }
      if (!checkRes.ok) {
        if (keepTyped && dirtyRef.current) return false;
        setContent('');
        setDraftContent('');
        setDirty(false);
        setTabs((prev) =>
          prev.map((t) => (t.id === targetTabId ? { ...t, path: null, title: 'New tab', preview: '' } : t))
        );
        return false;
      }
      if (keepTyped && dirtyRef.current) return false;
      domTabIdRef.current = targetTabId;
      domPathRef.current = relPath;
      setContent('');
      setDraftContent('');
      setDirty(false);
      if (isImagePath(relPath)) nextPreview = '[Image preview]';
      else if (isPdfPath(relPath)) nextPreview = '[PDF document]';
      else if (isAudioPath(relPath)) nextPreview = '[Audio]';
      else if (isVideoPath(relPath)) nextPreview = '[Video]';
      else nextPreview = '[Binary file — download]';
    } else {
      const res = await fetch(`/api/v1/file?path=${encodeURIComponent(relPath)}`);
      if (restoreSeq !== restoreSeqRef.current) return false;
      if (res.status === 401) {
        onUnauthorizedRef.current?.();
        return false;
      }
      if (!res.ok) {
        if (keepTyped && dirtyRef.current) return false;
        setContent('');
        setDraftContent('');
        setDirty(false);
        setTabs((prev) =>
          prev.map((t) => (t.id === targetTabId ? { ...t, path: null, title: 'New tab', preview: '' } : t))
        );
        return false;
      }
      const text = await res.text();
      if (restoreSeq !== restoreSeqRef.current) return false;
      if (keepTyped && dirtyRef.current) return false;
      domTabIdRef.current = targetTabId;
      domPathRef.current = relPath;
      setContent(text);
      setDraftContent(text);
      dirtyRef.current = false;
      setDirty(false);
      nextPreview = text.replace(/^#+\s*/gm, '').slice(0, 260);
    }

    if (persistNavigation) {
      location.hash = encodeURIComponent(relPath);
      localStorage.setItem('vault-last-path', relPath);
    }

    setTabs((prev) =>
      prev.map((t) =>
        t.id === targetTabId ? { ...t, path: relPath, title: baseTitle(relPath), preview: nextPreview } : t
      )
    );

    if (!preserveScroll) {
      onOpenCleanup?.();
      const saved = restoreScroll && !suppressRestore ? tabScrollRef.current.get(targetTabId) : null;
      // Only reuse a position that belongs to the file being opened.
      const anchor = saved && saved.path === relPath && saved.top > 0 ? saved : null;
      requestAnimationFrame(() => {
        // A newer open already owns the pane: leave its scrolling alone.
        if (!scrollRef.current || restoreSeq !== restoreSeqRef.current) return;
        // A jump to a search hit positions the view itself; resetting here would
        // cancel its smooth scroll.
        if (!suppressRestore) scrollRef.current.scrollTop = 0;
        if (!anchor) return;
        cancelRestoreRef.current = restoreScrollAnchor(scrollRef.current, anchor, {
          isStale: () => restoreSeq !== restoreSeqRef.current
        });
      });
    } else {
      requestAnimationFrame(() => {
        if (!scrollRef.current || restoreSeq !== restoreSeqRef.current) return;
        scrollRef.current.scrollTop = prevScroll;
      });
    }
    if (viewMode === 'diff') onDiffRequestedRef?.current?.(relPath);
    return true;
  }

  async function openInNewTab(relPath, mode = 'preview', heading = '') {
    // Set only after the note is loaded, so the viewer never scrolls the previous note's DOM.
    const queueHeading = () => setPendingHeading(heading ? { path: relPath, id: heading } : null);
    const existing = tabsRef.current.find((t) => t.path === relPath);
    if (existing) {
      const switched = await switchTab(existing, { restore: !heading }); // a heading link wins over the saved position
      if (!switched) return;
      setViewMode(mode);
      queueHeading();
      return;
    }
    if (!(await flushOrConfirmLeave('You have unsaved changes. Discard and open a new tab?'))) return;
    saveTabScroll();
    const id = makeTabId();
    activePathRef.current = relPath;
    activeTabIdRef.current = id;
    setTabs((prev) => {
      if (prev.length === 1 && !prev[0].path) {
        return [{ id, path: relPath, title: baseTitle(relPath), preview: '' }];
      }
      return [...prev, { id, path: relPath, title: baseTitle(relPath), preview: '' }];
    });
    setActiveTabId(id);
    await openFile(relPath, false, id, false, { skipLeaveGuard: true });
    setViewMode(mode);
    queueHeading();
  }

  async function createNewTab() {
    if (!(await flushOrConfirmLeave('You have unsaved changes. Discard and open a new tab?'))) return;
    saveTabScroll(); // the outgoing note is still on screen; keep its place
    const id = makeTabId();
    setTabs((prev) => [...prev, { id, path: null, title: 'New tab', preview: '' }]);
    setActiveTabId(id);
    setContent('');
    setDraftContent('');
    dirtyRef.current = false;
    setDirty(false);
    onTabsOpenClose?.();
  }

  function resetPane() {
    cancelRestoreRef.current?.();
    domTabIdRef.current = null;
    tabScrollRef.current.clear();
    const fresh = { id: makeTabId(), path: null, title: 'New tab', preview: '' };
    setTabs([fresh]);
    setActiveTabId(fresh.id);
    activeTabIdRef.current = fresh.id;
    activePathRef.current = '';
    setContent('');
    setDraftContent('');
    setDirty(false);
    setViewMode('preview');
  }

  async function closeTab(id, e) {
    e?.stopPropagation();
    const isClosingActive = id === (activeTab?.id || activeTabId);
    if (isClosingActive && !(await flushOrConfirmLeave('You have unsaved changes. Discard and close tab?'))) {
      return;
    }
    const next = tabsRef.current.filter((t) => t.id !== id);
    tabScrollRef.current.delete(id);
    if (next.length === 0) {
      domTabIdRef.current = null;
      const fresh = { id: makeTabId(), path: null, title: 'New tab', preview: '' };
      setTabs([fresh]);
      setActiveTabId(fresh.id);
      setContent('');
      setDraftContent('');
      dirtyRef.current = false;
      setDirty(false);
      if (persistNavigation) location.hash = '';
      return;
    }
    setTabs(next);
    if (isClosingActive) {
      dirtyRef.current = false;
      setDirty(false);
      const target = next[next.length - 1];
      setActiveTabId(target.id);
      // Keep the refs in step before opening, so the hashchange listener does not
      // re-open the note in a second, non-restoring pass.
      activeTabIdRef.current = target.id;
      activePathRef.current = target.path || '';
      if (target.path) openFile(target.path, false, target.id, true, { skipLeaveGuard: true });
      else {
        setContent('');
        setDraftContent('');
        if (persistNavigation) location.hash = '';
      }
    }
  }

  async function closeOtherTabs(id) {
    const list = tabsRef.current;
    const keep = list.find((t) => t.id === id);
    if (!keep || list.length <= 1) return;
    const isKeepingActive = id === activeTabIdRef.current;
    if (!isKeepingActive && !(await flushOrConfirmLeave('You have unsaved changes. Discard and close other tabs?'))) {
      return;
    }
    setTabs([keep]);
    for (const tabId of [...tabScrollRef.current.keys()]) {
      if (tabId !== keep.id) tabScrollRef.current.delete(tabId);
    }
    if (!isKeepingActive) {
      dirtyRef.current = false;
      setDirty(false);
      activeTabIdRef.current = keep.id;
      activePathRef.current = keep.path || '';
      setActiveTabId(keep.id);
      if (keep.path) {
        openFile(keep.path, false, keep.id, true, { skipLeaveGuard: true });
      } else {
        setContent('');
        setDraftContent('');
        if (persistNavigation) location.hash = '';
      }
    }
  }

  async function closeAllTabs() {
    if (!(await flushOrConfirmLeave('You have unsaved changes. Discard and close all tabs?'))) {
      return;
    }
    const fresh = { id: makeTabId(), path: null, title: 'New tab', preview: '' };
    tabScrollRef.current.clear();
    domTabIdRef.current = null;
    setTabs([fresh]);
    activeTabIdRef.current = fresh.id;
    activePathRef.current = '';
    setActiveTabId(fresh.id);
    setContent('');
    setDraftContent('');
    dirtyRef.current = false;
    setDirty(false);
    if (persistNavigation) location.hash = '';
  }

  async function switchTab(tab, { restore = true } = {}) {
    if (tab.id !== activeTabIdRef.current) {
      if (!(await flushOrConfirmLeave('You have unsaved changes. Discard and switch tab?'))) {
        return false;
      }
    }
    saveTabScroll();
    activeTabIdRef.current = tab.id;
    activePathRef.current = tab.path || '';
    setActiveTabId(tab.id);
    onTabsOpenClose?.(true);
    if (tab.path) {
      await openFile(tab.path, false, tab.id, restore, { skipLeaveGuard: true });
    } else {
      setContent('');
      setDraftContent('');
      dirtyRef.current = false;
      setDirty(false);
      if (persistNavigation) location.hash = '';
    }
    return true;
  }

  async function runSave(markdown, { silent = false } = {}) {
    const targetPath = activePathRef.current;
    if (!targetPath || readOnly) return false;
    savingRef.current = true;
    setSaving(true);
    try {
      const res = await fetch('/api/v1/file', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: targetPath, content: markdown })
      });
      if (res.status === 401) {
        onUnauthorizedRef.current?.();
        return false;
      }
      if (res.ok) {
        lastSelfSaveRef.current = { path: targetPath, at: Date.now() };
        if (activePathRef.current === targetPath) {
          setContent(markdown);
          if (draftContentRef.current === markdown) {
            dirtyRef.current = false;
            setDirty(false);
          }
        }
        if (!silent) showToast('Saved');
        return true;
      }
      if (!silent) {
        showToast('Save failed');
      } else if (Date.now() - lastAutoSaveErrorRef.current > 30000) {
        lastAutoSaveErrorRef.current = Date.now();
        showToast('Auto-save failed');
      }
      return false;
    } catch {
      if (!silent) {
        showToast('Save failed');
      } else if (Date.now() - lastAutoSaveErrorRef.current > 30000) {
        lastAutoSaveErrorRef.current = Date.now();
        showToast('Auto-save failed');
      }
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function saveActiveNote(markdown, options = {}) {
    if (runningSaveRef.current) return runningSaveRef.current;
    const p = runSave(markdown, options).finally(() => {
      if (runningSaveRef.current === p) runningSaveRef.current = null;
    });
    runningSaveRef.current = p;
    return p;
  }
  saveActiveNoteRef.current = saveActiveNote;

  useEffect(() => {
    if (!autoSave || readOnly || !activePath || !dirty) return;
    const intervalMs = Math.max(1, Number(autoSaveInterval) || 10) * 1000;
    const timer = setInterval(() => {
      if (!dirtyRef.current || savingRef.current || !activePathRef.current) return;
      saveActiveNoteRef.current?.(draftContentRef.current, { silent: true });
    }, intervalMs);
    return () => clearInterval(timer);
  }, [autoSave, autoSaveInterval, readOnly, activePath, dirty]);

  // A pane can be closed mid-restore (split view): drop the observers with it.
  useEffect(() => () => cancelRestoreRef.current?.(), []);

  function discardDraft() {
    if (!dirtyRef.current || savingRef.current) return;
    setDraftContent(content);
    draftContentRef.current = content;
    dirtyRef.current = false;
    setDirty(false);
    showToast('Changes discarded');
  }

  const { renderedHtml, headings } = useMemo(() => {
    if (!isMarkdownPath(activePath) || viewMode !== 'preview' || isImagePath(activePath) || isDownloadOnlyPath(activePath)) {
      return { renderedHtml: '', headings: [] };
    }
    return renderMarkdownWithLinks(content, activePath, flatFiles);
  }, [content, activePath, viewMode, flatFiles]);

  const highlightedRawHtml = useMemo(() => {
    if (!content) return '';
    if (viewMode !== 'raw' && isMarkdownPath(activePath)) return '';
    return highlightRawFile(content, activePath);
  }, [content, activePath, viewMode]);

  return {
    tabs,
    setTabs,
    activeTabId,
    setActiveTabId,
    activeTab,
    activePath,
    content,
    setContent,
    draftContent,
    setDraftContent,
    dirty,
    setDirty,
    saving,
    viewMode,
    setViewMode,
    moreMenuOpen,
    setMoreMenuOpen,
    scrollRef,
    activePathRef,
    activeTabIdRef,
    tabsRef,
    draftContentRef,
    dirtyRef,
    savingRef,
    lastSelfSaveRef,
    flushOrConfirmLeave,
    openFile,
    openInNewTab,
    suppressNextRestore,
    pendingHeading,
    clearPendingHeading,
    createNewTab,
    resetPane,
    closeTab,
    closeOtherTabs,
    closeAllTabs,
    switchTab,
    saveActiveNote,
    discardDraft,
    renderedHtml,
    headings,
    highlightedRawHtml,
    isImg: isImagePath(activePath),
    isSvg: isSvgPath(activePath),
    isMarkdown: isMarkdownPath(activePath),
    isPdf: isPdfPath(activePath),
    isAudio: isAudioPath(activePath),
    isVideo: isVideoPath(activePath),
    isHtml: isHtmlPath(activePath),
    isCsv: isCsvPath(activePath),
    isNotebook: isNotebookPath(activePath),
    isBinaryDownload: isDownloadOnlyPath(activePath)
  };
}
