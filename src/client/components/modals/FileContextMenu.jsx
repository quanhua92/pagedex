import React from 'react';
import {
  Copy,
  Download,
  ExternalLink,
  FolderInput,
  FolderPlus,
  GitCompare,
  Link2,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Trash2,
  Upload
} from 'lucide-react';
import { buildMoveTarget, buildRenameTarget, isImagePath } from '../../lib/paths.js';

function MenuIcon({ icon: Icon }) {
  return <Icon className="menu-item-icon" size={14} strokeWidth={1.9} aria-hidden="true" />;
}

export default function FileContextMenu({
  fileMenu,
  setFileMenu,
  openNewNoteDialog,
  openNewFolderDialog,
  uploadDirRef,
  uploadInputRef,
  uploadZipRef,
  setRenameError,
  setRenameTarget,
  setMoveError,
  setMoveTarget,
  openInNewTab,
  openFile,
  setViewMode,
  gitChanges,
  loadDiff,
  requestDiscard,
  setDeleteError,
  setDeleteTarget,
  isPinned,
  togglePin,
  flatFiles = [],
  readOnly = false,
  showToast
}) {
  if (!fileMenu) return null;

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 59 }}
      onClick={() => setFileMenu(null)}
    >
      <div
        className="file-ctx-menu"
        style={{ left: fileMenu.x, top: fileMenu.y, maxHeight: `calc(100dvh - ${fileMenu.y + 8}px)` }}
        onClick={(e) => e.stopPropagation()}
      >
        {fileMenu.type === 'dir' ? (
          <>
            {!readOnly && (
              <>
                <button
                  className="more-item"
                  onClick={() => {
                    const target = fileMenu.path;
                    setFileMenu(null);
                    openNewNoteDialog(target);
                  }}
                >
                  <MenuIcon icon={Plus} />
                  <span>New note here</span>
                </button>
                <button
                  className="more-item"
                  onClick={() => {
                    const target = fileMenu.path;
                    setFileMenu(null);
                    openNewFolderDialog(target);
                  }}
                >
                  <MenuIcon icon={FolderPlus} />
                  <span>New folder here</span>
                </button>
                <button
                  className="more-item"
                  onClick={() => {
                    uploadDirRef.current = fileMenu.path;
                    setFileMenu(null);
                    uploadInputRef.current?.click();
                  }}
                >
                  <MenuIcon icon={Upload} />
                  <span>Upload file...</span>
                </button>
                <button
                  className="more-item"
                  onClick={() => {
                    uploadDirRef.current = fileMenu.path;
                    setFileMenu(null);
                    uploadZipRef.current?.click();
                  }}
                >
                  <MenuIcon icon={Upload} />
                  <span>Upload zip here (extract)</span>
                </button>
                <button
                  className="more-item"
                  onClick={() => {
                    const target = fileMenu.path;
                    setFileMenu(null);
                    setRenameError('');
                    setRenameTarget(buildRenameTarget(target, 'dir'));
                  }}
                >
                  <MenuIcon icon={Pencil} />
                  <span>Rename</span>
                </button>
                <button
                  className="more-item"
                  onClick={() => {
                    const target = fileMenu.path;
                    setFileMenu(null);
                    setMoveError('');
                    setMoveTarget(buildMoveTarget(target, 'dir'));
                  }}
                >
                  <MenuIcon icon={FolderInput} />
                  <span>Move</span>
                </button>
              </>
            )}
            <a
              className="more-item"
              href={`/api/v1/folder-zip?path=${encodeURIComponent(fileMenu.path)}`}
              download
              onClick={() => setFileMenu(null)}
            >
              <MenuIcon icon={Download} />
              <span>Download folder as zip</span>
            </a>
            <button
              className="more-item"
              onClick={() => {
                const target = fileMenu.path;
                const type = fileMenu.type;
                setFileMenu(null);
                togglePin(target, type);
              }}
            >
              <MenuIcon icon={isPinned(fileMenu.path) ? PinOff : Pin} />
              <span>{isPinned(fileMenu.path) ? 'Unpin' : 'Pin'}</span>
            </button>
            <button
              className="more-item"
              onClick={() => {
                navigator.clipboard?.writeText(fileMenu.path);
                setFileMenu(null);
                showToast?.('Copied path');
              }}
            >
              <MenuIcon icon={Copy} />
              <span>Copy path</span>
            </button>
            {!readOnly && (
              <button
                className="more-item"
                style={{ color: '#f87171', borderTop: '1px solid var(--border)', marginTop: 2, paddingTop: 8 }}
                onClick={() => {
                  const target = fileMenu.path;
                  const prefix = `${target}/`;
                  const itemCount = flatFiles.filter((f) => f.startsWith(prefix)).length;
                  setFileMenu(null);
                  setDeleteError('');
                  setDeleteTarget({ path: target, type: 'dir', itemCount });
                }}
              >
                <MenuIcon icon={Trash2} />
                <span>Delete</span>
              </button>
            )}
          </>
        ) : (
          <>
            {!readOnly && (
              <>
                <button
                  className="more-item"
                  onClick={() => {
                    const target = fileMenu.path;
                    const parentDir = target.includes('/') ? target.split('/').slice(0, -1).join('/') : '';
                    setFileMenu(null);
                    openNewNoteDialog(parentDir);
                  }}
                >
                  <MenuIcon icon={Plus} />
                  <span>New note here</span>
                </button>
                <button
                  className="more-item"
                  onClick={() => {
                    const target = fileMenu.path;
                    const parentDir = target.includes('/') ? target.split('/').slice(0, -1).join('/') : '';
                    setFileMenu(null);
                    openNewFolderDialog(parentDir);
                  }}
                >
                  <MenuIcon icon={FolderPlus} />
                  <span>New folder here</span>
                </button>
              </>
            )}
            <button
              className="more-item"
              onClick={() => {
                const target = fileMenu.path;
                setFileMenu(null);
                openInNewTab(target, 'preview');
              }}
            >
              <MenuIcon icon={ExternalLink} />
              <span>Open in new tab</span>
            </button>
            <button
              className="more-item"
              onClick={() => {
                const target = fileMenu.path;
                const type = fileMenu.type;
                setFileMenu(null);
                togglePin(target, type);
              }}
            >
              <MenuIcon icon={isPinned(fileMenu.path) ? PinOff : Pin} />
              <span>{isPinned(fileMenu.path) ? 'Unpin' : 'Pin'}</span>
            </button>
            {!readOnly && (
              <>
                <button
                  className="more-item"
                  onClick={() => {
                    const target = fileMenu.path;
                    setFileMenu(null);
                    setRenameError('');
                    setRenameTarget(buildRenameTarget(target, 'file'));
                  }}
                >
                  <MenuIcon icon={Pencil} />
                  <span>Rename</span>
                </button>
                <button
                  className="more-item"
                  onClick={() => {
                    const target = fileMenu.path;
                    setFileMenu(null);
                    setMoveError('');
                    setMoveTarget(buildMoveTarget(target, 'file'));
                  }}
                >
                  <MenuIcon icon={FolderInput} />
                  <span>Move</span>
                </button>
              </>
            )}
            <button
              className="more-item"
              onClick={() => {
                navigator.clipboard?.writeText(fileMenu.path);
                setFileMenu(null);
                showToast?.('Copied path');
              }}
            >
              <MenuIcon icon={Copy} />
              <span>Copy path</span>
            </button>
            <button
              className="more-item"
              onClick={() => {
                navigator.clipboard?.writeText(`[[${fileMenu.path}]]`);
                setFileMenu(null);
                showToast?.('Copied wikilink');
              }}
            >
              <MenuIcon icon={Link2} />
              <span>Copy [[wikilink]]</span>
            </button>
            {isImagePath(fileMenu.path) && (
              <button
                className="more-item"
                onClick={() => {
                  const name = fileMenu.path.split('/').pop();
                  navigator.clipboard?.writeText(`![${name}](${fileMenu.path})`);
                  setFileMenu(null);
                  showToast?.('Copied image embed');
                }}
              >
                <MenuIcon icon={Copy} />
                <span>Copy ![image]</span>
              </button>
            )}
            <a
              className="more-item"
              href={`/api/v1/file?path=${encodeURIComponent(fileMenu.path)}&download=1`}
              download={fileMenu.path.split('/').pop()}
              onClick={() => setFileMenu(null)}
            >
              <MenuIcon icon={Download} />
              <span>Download</span>
            </a>
            {gitChanges.some((c) => c.path === fileMenu.path) && (
              <>
                <button
                  className="more-item"
                  onClick={() => {
                    const target = fileMenu.path;
                    setFileMenu(null);
                    setViewMode('diff');
                    openFile(target);
                    loadDiff(target);
                  }}
                >
                  <MenuIcon icon={GitCompare} />
                  <span>View Diff</span>
                </button>
                {!readOnly && (
                  <button
                    className="more-item"
                    style={{ color: 'var(--amber)' }}
                    onClick={() => {
                      const target = fileMenu.path;
                      setFileMenu(null);
                      requestDiscard({ path: target });
                    }}
                  >
                    <MenuIcon icon={RotateCcw} />
                    <span>Discard changes</span>
                  </button>
                )}
              </>
            )}
            {!readOnly && (
              <button
                className="more-item"
                style={{ color: '#f87171', borderTop: '1px solid var(--border)', marginTop: 2, paddingTop: 8 }}
                onClick={() => {
                  const target = fileMenu.path;
                  setFileMenu(null);
                  setDeleteError('');
                  setDeleteTarget(target);
                }}
              >
                <MenuIcon icon={Trash2} />
                <span>Delete</span>
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
