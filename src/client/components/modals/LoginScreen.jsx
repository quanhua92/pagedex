import React, { useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';

export default function LoginScreen({
  vaults = [],
  defaultVault = '',
  lostDrafts = [],
  onClearLostDrafts,
  onAuthenticated
}) {
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [selectedVault, setSelectedVault] = useState(() => defaultVault || vaults[0]?.id || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState(lostDrafts);
  const [copiedIdx, setCopiedIdx] = useState(-1);

  const effectiveVault = selectedVault || defaultVault || vaults[0]?.id || '';

  async function handleSubmit(e) {
    e.preventDefault();
    const clean = token.trim();
    if (!clean) {
      setError('Please enter an access token');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const payload = { token: clean };
      if (effectiveVault) payload.vault = effectiveVault;
      const res = await fetch('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || 'Invalid token');
        return;
      }
      setToken('');
      onAuthenticated();
    } catch {
      setError('Network error while signing in');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-screen">
      <form className="modal login-card" onSubmit={handleSubmit}>
        <div className="login-brand">
          <img src="/pagedex-logo.svg" alt="PageDex" width="44" height="44" className="brand-logo" />
          <div>
            <h2>PageDex</h2>
            <p className="modal-note">Private Markdown vault. Enter the access token to unlock.</p>
          </div>
        </div>
        {vaults.length > 1 && (
          <div className="field">
            <label htmlFor="pagedex-auth-vault">Vault</label>
            <select
              id="pagedex-auth-vault"
              value={effectiveVault}
              onChange={(e) => setSelectedVault(e.target.value)}
              disabled={busy}
            >
              {vaults.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.id}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="field">
          <label htmlFor="pagedex-auth-token">Access token</label>
          <div className="password-input-wrap">
            <input
              id="pagedex-auth-token"
              type={showToken ? 'text' : 'password'}
              autoFocus
              autoComplete="current-password"
              placeholder="Paste token..."
              value={token}
              onChange={(e) => setToken(e.target.value)}
              disabled={busy}
            />
            <button
              type="button"
              className="password-toggle-btn"
              aria-label={showToken ? 'Hide token' : 'Show token'}
              title={showToken ? 'Hide token' : 'Show token'}
              onClick={() => setShowToken((s) => !s)}
              disabled={busy}
            >
              {showToken ? <EyeOff size={15} strokeWidth={1.9} /> : <Eye size={15} strokeWidth={1.9} />}
            </button>
          </div>
        </div>
        {error && <div className="login-error" role="alert">{error}</div>}
        {drafts.length > 0 && (
          <div className="lost-drafts-box" role="region" aria-label="Unsaved drafts">
            <div className="lost-drafts-head">
              <strong>Unsaved changes kept in memory</strong>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  onClearLostDrafts?.();
                  setDrafts([]);
                }}
              >
                Dismiss
              </button>
            </div>
            <p className="modal-note" style={{ margin: '4px 0 8px' }}>
              Your session ended while editing. Copy your text before reloading or closing this tab.
            </p>
            {drafts.map((d, i) => (
              <div key={`${d.path}-${i}`} className="lost-draft-item">
                <span className="lost-draft-path">{d.path}</span>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    navigator.clipboard?.writeText(d.content);
                    setCopiedIdx(i);
                    setTimeout(() => setCopiedIdx((cur) => (cur === i ? -1 : cur)), 2000);
                  }}
                >
                  {copiedIdx === i ? 'Copied' : 'Copy'}
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="modal-actions">
          <button type="submit" className="btn primary" disabled={busy}>
            <Lock size={14} strokeWidth={2} />
            <span>{busy ? 'Unlocking...' : 'Unlock'}</span>
          </button>
        </div>
        <p className="modal-note login-footnote">
          Self-hosted PageDex notes server at {window.location.host}. This page never asks for
          account passwords, payment details, or personal information.
        </p>
      </form>
    </div>
  );
}
