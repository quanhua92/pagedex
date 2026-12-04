import React, { useEffect, useRef, useState } from 'react';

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
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => {
    if (!dirty) setConfirmDiscard(false);
  }, [dirty]);

  useEffect(() => {
    if (!confirmDiscard) return;
    const timer = setTimeout(() => setConfirmDiscard(false), 3000);
    return () => clearTimeout(timer);
  }, [confirmDiscard]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, 420)}px`;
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
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const next = `${value.slice(0, start)}  ${value.slice(end)}`;
      onChange(next);
      requestAnimationFrame(() => {
        el.selectionStart = start + 2;
        el.selectionEnd = start + 2;
      });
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
