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
  activePathRef.current = activePath;
  activeTabIdRef.current = activeTab?.id || activeTabId;
  tabsRef.current = tabs;
  draftContentRef.current = draftContent;
  dirtyRef.current = dirty;
  savingRef.current = saving;
  viewModeRef.current = viewMode;

  async function flushIfAutoSave() {
    if (autoSave && !readOnly && dirtyRef.current && activePathRef.current) {
      await saveActiveNoteRef.current?.(draftContentRef.current, { silent: true });
    }
  }

  function setViewMode(nextOrUpdater) {
    const prev = viewModeRef.current;
    const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(prev) : nextOrUpdater;
    const leavingEditor = (prev === 'edit' || prev === 'raw') && (next === 'preview' || next === 'diff');
    if (leavingEditor && autoSave && !readOnly && dirtyRef.current && activePathRef.current) {
      flushIfAutoSave().then(() => {
        setViewModeState(next);
        if (next === 'diff' && activePathRef.current) {
          onDiffRequestedRef?.current?.(activePathRef.current);
        }
      });
      return;
    }
    setViewModeState(next);
  }

  async function openFile(relPath, preserveScroll = false, targetTabId = activeTab?.id || activeTabId) {
    if (relPath !== activePathRef.current) {
      await flushIfAutoSave();
    }
    if (!relPath) {
      setContent('');
      return;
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
      if (!checkRes.ok) {
        setContent('');
        setDraftContent('');
        setDirty(false);
        setTabs((prev) =>
          prev.map((t) => (t.id === targetTabId ? { ...t, path: null, title: 'New tab', preview: '' } : t))
        );
        return;
      }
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
      if (!res.ok) {
        setContent('');
        setDraftContent('');
        setDirty(false);
        setTabs((prev) =>
          prev.map((t) => (t.id === targetTabId ? { ...t, path: null, title: 'New tab', preview: '' } : t))
        );
        return;
      }
      const text = await res.text();
      setContent(text);
      setDraftContent(text);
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
      requestAnimationFrame(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = 0;
      });
    } else {
      requestAnimationFrame(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = prevScroll;
      });
    }
    if (viewMode === 'diff') onDiffRequestedRef?.current?.(relPath);
  }

  async function openInNewTab(relPath, mode = 'preview', heading = '') {
    // Set only after the note is loaded, so the viewer never scrolls the previous note's DOM.
    const queueHeading = () => setPendingHeading(heading ? { path: relPath, id: heading } : null);
    const existing = tabsRef.current.find((t) => t.path === relPath);
    if (existing) {
      await switchTab(existing);
      setViewMode(mode);
      queueHeading();
      return;
    }
    await flushIfAutoSave();
    const id = `tab-${Date.now()}`;
    activePathRef.current = relPath;
    activeTabIdRef.current = id;
    setTabs((prev) => {
      if (prev.length === 1 && !prev[0].path) {
        return [{ id, path: relPath, title: baseTitle(relPath), preview: '' }];
      }
      return [...prev, { id, path: relPath, title: baseTitle(relPath), preview: '' }];
    });
    setActiveTabId(id);
    await openFile(relPath, false, id);
    setViewMode(mode);
    queueHeading();
  }

  async function createNewTab() {
    await flushIfAutoSave();
    const id = makeTabId();
    setTabs((prev) => [...prev, { id, path: null, title: 'New tab', preview: '' }]);
    setActiveTabId(id);
    setContent('');
    setDraftContent('');
    setDirty(false);
    onTabsOpenClose?.();
  }

  function resetPane() {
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

  function closeTab(id, e) {
    e?.stopPropagation();
    const isClosingActive = id === (activeTab?.id || activeTabId);
    if (isClosingActive && dirty && !window.confirm('You have unsaved changes. Discard and close tab?')) {
      return;
    }
    const next = tabs.filter((t) => t.id !== id);
    if (next.length === 0) {
      const fresh = { id: makeTabId(), path: null, title: 'New tab', preview: '' };
      setTabs([fresh]);
      setActiveTabId(fresh.id);
      setContent('');
      setDraftContent('');
      setDirty(false);
      if (persistNavigation) location.hash = '';
      return;
    }
    setTabs(next);
    if (isClosingActive) {
      setDirty(false);
      const target = next[next.length - 1];
      setActiveTabId(target.id);
      if (target.path) openFile(target.path, false, target.id);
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
    if (!isKeepingActive && dirtyRef.current) {
      if (autoSave && !readOnly) {
        await flushIfAutoSave();
      } else if (!window.confirm('You have unsaved changes. Discard and close other tabs?')) {
        return;
      }
    }
    setTabs([keep]);
    if (!isKeepingActive) {
      dirtyRef.current = false;
      setDirty(false);
      activeTabIdRef.current = keep.id;
      activePathRef.current = keep.path || '';
      setActiveTabId(keep.id);
      if (keep.path) {
        openFile(keep.path, false, keep.id);
      } else {
        setContent('');
        setDraftContent('');
        if (persistNavigation) location.hash = '';
      }
    }
  }

  async function closeAllTabs() {
    if (dirtyRef.current) {
      if (autoSave && !readOnly) {
        await flushIfAutoSave();
      } else if (!window.confirm('You have unsaved changes. Discard and close all tabs?')) {
        return;
      }
    }
    const fresh = { id: makeTabId(), path: null, title: 'New tab', preview: '' };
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

  async function switchTab(tab) {
    if (tab.id !== activeTabIdRef.current) {
      await flushIfAutoSave();
    }
    activeTabIdRef.current = tab.id;
    activePathRef.current = tab.path || '';
    setActiveTabId(tab.id);
    onTabsOpenClose?.(true);
    if (tab.path) {
      await openFile(tab.path, false, tab.id);
    } else {
      setContent('');
      setDraftContent('');
      setDirty(false);
      if (persistNavigation) location.hash = '';
    }
  }

  async function saveActiveNote(markdown, { silent = false } = {}) {
    const targetPath = activePathRef.current;
    if (!targetPath || readOnly || savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    try {
      const res = await fetch('/api/v1/file', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: targetPath, content: markdown })
      });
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
    dirtyRef,
    savingRef,
    lastSelfSaveRef,
    openFile,
    openInNewTab,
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
