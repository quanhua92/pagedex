import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { applyTabIndent } from '../lib/indent.js';

export default function RawEditor({
  value,
  fontSize,
  lineHeight,
  maxWidth,
  saving,
  dirty,
  saveTitle,
  onChange,
  onSave,
  onDiscard,
  onSwitchToEdit,
  label = 'Raw Markdown'
}) {
  const textareaRef = useRef(null);
  const pendingSelectionRef = useRef(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => {
    if (!dirty) setConfirmDiscard(false);
  }, [dirty]);

  useEffect(() => {
    if (!confirmDiscard) return;
    const timer = setTimeout(() => setConfirmDiscard(false), 3000);
    return () => clearTimeout(timer);
  }, [confirmDiscard]);

  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    const scrollParent = el.closest('.content-scroll');
    const prevScrollTop = scrollParent?.scrollTop ?? null;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, 420)}px`;
    if (pendingSelectionRef.current) {
      const { start, end } = pendingSelectionRef.current;
      pendingSelectionRef.current = null;
      el.setSelectionRange(start, end);
    }
    if (scrollParent && prevScrollTop !== null) {
      scrollParent.scrollTop = prevScrollTop;
    }
  }, [value]);

  function handleKeyDown(e) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      onSave(value);
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const el = e.currentTarget;
      const result = applyTabIndent(value, el.selectionStart, el.selectionEnd, e.shiftKey);
      if (!result) return;
      pendingSelectionRef.current = { start: result.start, end: result.end };
      onChange(result.text);
    }
  }

  return (
    <div className="raw-editor-wrap" style={{ maxWidth: `${maxWidth + 80}px` }}>
      <div className="tiptap-toolbar">
        <span className="raw-editor-label">{label}</span>
        {onSwitchToEdit && (
          <button
            type="button"
            className="btn"
            style={{ marginLeft: 'auto' }}
            title="Switch to WYSIWYG Editor"
            onClick={onSwitchToEdit}
          >
            Edit
          </button>
        )}
        {dirty && onDiscard && (
          <button
            type="button"
            className={`btn danger${confirmDiscard ? ' confirming' : ''}`}
            style={onSwitchToEdit ? undefined : { marginLeft: 'auto' }}
            title={confirmDiscard ? 'Click again to discard unsaved changes' : 'Discard unsaved changes'}
            disabled={saving}
            onBlur={() => setConfirmDiscard(false)}
            onClick={() => {
              if (!confirmDiscard) {
                setConfirmDiscard(true);
                return;
              }
              setConfirmDiscard(false);
              onDiscard();
            }}
          >
            {confirmDiscard ? 'Confirm?' : 'Discard'}
          </button>
        )}
        <button
          type="button"
          className={`btn${dirty ? ' primary' : ''}`}
          style={onSwitchToEdit || (dirty && onDiscard) ? undefined : { marginLeft: 'auto' }}
          title={saveTitle}
          disabled={saving}
          onClick={() => onSave(value)}
        >
          {saving ? 'Saving...' : dirty ? 'Save *' : 'Saved'}
        </button>
      </div>
      <textarea
        ref={textareaRef}
        className="raw-textarea"
        aria-label="Raw Markdown editor"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        style={{
          fontSize: `${Math.max(12, fontSize - 2)}px`,
          lineHeight
        }}
      />
    </div>
  );
}
