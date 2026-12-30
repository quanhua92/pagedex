// Cross-tab auth synchronization and in-memory unsaved draft rescue.
// Rescued drafts stay strictly in memory (never written to localStorage) so private note content
// does not linger on disk after sign-out or session expiry.

const CHANNEL_NAME = 'pagedex-auth';
const STORAGE_KEY = 'pagedex-auth-event';

let lostDrafts = [];

export function keepLostDrafts(drafts) {
  const valid = (drafts || []).filter((d) => d && typeof d.content === 'string' && d.content.length > 0);
  if (valid.length > 0) {
    lostDrafts = valid.map((d) => ({ path: d.path || 'Untitled', content: d.content }));
  }
}

export function peekLostDrafts() {
  return lostDrafts;
}

export function clearLostDrafts() {
  lostDrafts = [];
}

export function broadcastAuthEvent(type) {
  const payload = { type, at: Date.now(), nonce: Math.random().toString(36).slice(2) };
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.postMessage(payload);
      ch.close();
    }
  } catch {
    // Fall back to storage event below
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Storage may be disabled
  }
}

export function subscribeAuthEvents(onEvent) {
  let ch = null;
  let lastNonce = '';
  const deliver = (payload) => {
    if (!payload || typeof payload.type !== 'string') return;
    if (payload.nonce && payload.nonce === lastNonce) return;
    lastNonce = payload.nonce || '';
    onEvent(payload);
  };

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      ch = new BroadcastChannel(CHANNEL_NAME);
      ch.onmessage = (e) => deliver(e.data);
    }
  } catch {
    ch = null;
  }

  const onStorage = (e) => {
    if (e.key !== STORAGE_KEY || !e.newValue) return;
    try {
      deliver(JSON.parse(e.newValue));
    } catch {}
  };
  window.addEventListener('storage', onStorage);

  return () => {
    if (ch) ch.close();
    window.removeEventListener('storage', onStorage);
  };
}
