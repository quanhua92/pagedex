import React, { useRef } from 'react';
import TopbarAndTabs, { DesktopTabs } from './TopbarAndTabs.jsx';
import NoteViewer from './NoteViewer.jsx';

/**
 * Single editor/viewer pane pairing TopbarAndTabs with NoteViewer.
 */
export default function NotePane({
  pane,
  paneId = 'primary',
  isSplit = false,
  isActive = true,
  splitMode = 'single',
  onSplitPane,
  onClosePane,
  vaultName,
  settings,
  flatFiles,
  reloadTick,
  onBumpReloadTick,
  readOnly,
  setDrawerOpen,
  openNewNoteDialog,
  openSwitcher,
  setSettingsOpen,
  loadDiff,
  diffData,
  requestDiscard,
  setDeleteError,
  setDeleteTarget,
  setRenameError,
  setRenameTarget,
  setMoveError,
  setMoveTarget,
  isPinned,
  togglePin,
  gitChanges,
  showToast,
  handleDocClick,
  pendingJumpQuery,
  onClearJumpQuery,
  pendingHeading,
  onClearHeading,
  outlinePosition,
  outlineDrawerOpen,
  sidebarCollapsed,
  onToggleSidebar,
  onToggleOutline,
  onOpenOutline
}) {
  const handleCloseTab = (tabId, e) => {
    if (isSplit && pane.tabs.length <= 1 && onClosePane) {
      e?.stopPropagation?.();
      onClosePane(paneId);
      return;
    }
    pane.closeTab(tabId, e);
  };

  const handleRefreshNote = async () => {
    if (!pane.activePath) return;
    if (pane.dirty && !window.confirm('Discard unsaved changes and reload from disk?')) {
      return;
    }
    await pane.openFile(pane.activePath, true, pane.activeTabId);
    onBumpReloadTick?.();
  };

  // One image navigation at a time, so held keys can't resolve out of order.
  const navigatingRef = useRef(false);
  const handleNavigateImage = async (p) => {
    if (navigatingRef.current) return;
    if (pane.dirty && !window.confirm('Discard unsaved changes and open the next image?')) return;
    navigatingRef.current = true;
    try {
      await pane.openFile(p, false, pane.activeTabId);
    } finally {
      navigatingRef.current = false;
    }
  };

  return (
    <div className={`note-pane${isSplit ? ' is-split' : ''}${isSplit && isActive ? ' active' : ''}`}>
      {isSplit && (
        <DesktopTabs
          tabs={pane.tabs}
          activeTabId={pane.activeTabId}
          switchTab={pane.switchTab}
          closeTab={handleCloseTab}
          closeOtherTabs={pane.closeOtherTabs}
          closeAllTabs={pane.closeAllTabs}
          createNewTab={pane.createNewTab}
        />
      )}
      <TopbarAndTabs
        setDrawerOpen={setDrawerOpen}
        activePath={pane.activePath}
        moreMenuOpen={pane.moreMenuOpen}
        setMoreMenuOpen={pane.setMoreMenuOpen}
        viewMode={pane.viewMode}
        setViewMode={pane.setViewMode}
        onRefreshNote={handleRefreshNote}
        loadDiff={loadDiff}
        setDeleteError={setDeleteError}
        setDeleteTarget={setDeleteTarget}
        setRenameError={setRenameError}
        setRenameTarget={setRenameTarget}
        setMoveError={setMoveError}
        setMoveTarget={setMoveTarget}
        openInNewTab={pane.openInNewTab}
        isPinned={isPinned}
        togglePin={togglePin}
        gitChanges={gitChanges}
        requestDiscard={requestDiscard}
        showToast={showToast}
        outlinePosition={outlinePosition}
        outlineDrawerOpen={outlineDrawerOpen}
        sidebarCollapsed={sidebarCollapsed}
        onToggleSidebar={onToggleSidebar}
        onToggleOutline={onToggleOutline}
        onOpenOutline={onOpenOutline}
        readOnly={readOnly}
        isSplit={isSplit}
        splitMode={splitMode}
        onSplitPane={onSplitPane}
        onClosePane={onClosePane ? () => onClosePane(paneId) : null}
      />

      <NoteViewer
        scrollRef={pane.scrollRef}
        activePath={pane.activePath}
        vaultName={vaultName}
        openNewNoteDialog={openNewNoteDialog}
        openFile={pane.openFile}
        openSwitcher={openSwitcher}
        setDrawerOpen={setDrawerOpen}
        setSettingsOpen={setSettingsOpen}
        isImg={pane.isImg}
        isSvg={pane.isSvg}
        isMarkdown={pane.isMarkdown}
        isPdf={pane.isPdf}
        isAudio={pane.isAudio}
        isVideo={pane.isVideo}
        isHtml={pane.isHtml}
        isCsv={pane.isCsv}
        isNotebook={pane.isNotebook}
        flatFiles={flatFiles}
        reloadTick={reloadTick}
        isBinaryDownload={pane.isBinaryDownload}
        viewMode={pane.viewMode}
        setViewMode={pane.setViewMode}
        settings={settings}
        diffData={diffData}
        requestDiscard={requestDiscard}
        content={pane.content}
        draftContent={pane.draftContent}
        saving={pane.saving}
        dirty={pane.dirty}
        setDraftContent={pane.setDraftContent}
        setDirty={pane.setDirty}
        saveActiveNote={pane.saveActiveNote}
        discardDraft={pane.discardDraft}
        highlightedRawHtml={pane.highlightedRawHtml}
        handleDocClick={handleDocClick}
        renderedHtml={pane.renderedHtml}
        pendingJumpQuery={pendingJumpQuery}
        onClearJumpQuery={onClearJumpQuery}
        pendingHeading={pendingHeading}
        onClearHeading={onClearHeading}
        readOnly={readOnly}
        onNavigateImage={handleNavigateImage}
        isActive={!isSplit || isActive}
      />
    </div>
  );
}
