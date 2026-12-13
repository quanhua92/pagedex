import React, { useEffect, useRef } from 'react';

const KIND_COLOR = { ok: 'var(--text)', warn: '#d9a441', error: '#e5534b', info: 'var(--muted)' };

export default function ZipProgressModal({ progress, onClose, onCancel }) {
  const logRef = useRef(null);
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [progress?.logs?.length]);

  if (!progress) return null;
  const { running, phase, percent, name, logs, written, skipped, error } = progress;
  const title = running
    ? phase === 'upload'
      ? `Uploading ${name}`
      : `Extracting ${name}`
    : error
      ? 'Zip upload failed'
      : 'Zip upload complete';

  return (
    <div className="modal-backdrop" onClick={running ? undefined : onClose}>
      <div className="modal" style={{ height: 'min(80vh, 520px)' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{title}</h2>
          {running && phase === 'upload' ? (
            <button className="btn" onClick={onCancel}>Cancel</button>
          ) : (
            <button className="btn" disabled={running} onClick={onClose}>Close</button>
          )}
        </div>
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0 }}>
          <div>
            <div style={{ height: 8, borderRadius: 4, background: 'var(--bg)', border: '1px solid var(--border)', overflow: 'hidden' }}>
              <div style={{ width: `${percent}%`, height: '100%', background: error ? '#e5534b' : 'var(--accent)', transition: 'width 0.1s' }} />
            </div>
            <div className="field-hint">
              {running ? `${phase === 'upload' ? 'Uploading' : 'Extracting'} ${percent}%` : error ? 'Stopped' : '100%'} · {written} written · {skipped} skipped
            </div>
          </div>
          <div
            ref={logRef}
            style={{ flex: 1, overflowY: 'auto', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 8, padding: '8px 10px', fontFamily: 'var(--font-mono)', fontSize: 12, lineHeight: 1.6 }}
          >
            {logs.map((l, i) => (
              <div key={i} style={{ color: KIND_COLOR[l.kind] || 'var(--text)', wordBreak: 'break-all' }}>{l.text}</div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
