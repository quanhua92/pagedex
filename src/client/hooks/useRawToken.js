import { useEffect, useState } from 'react';

const RETRY_MS = 30_000;
const MIN_REFRESH_MS = 5_000;

/**
 * Short-lived path token for /raw/<token>/<path> (sandboxed HTML previews send no cookie).
 * Returns { token, ready }. token is null when the vault has no auth, so the URL stays /raw/<path>.
 * Refreshes at 80% of the lifetime and refetches when the vault changes.
 */
export function useRawToken(enabled, vaultKey = '') {
  const [state, setState] = useState({ token: null, ready: false });

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    let timer = null;

    const load = async () => {
      let next = RETRY_MS;
      try {
        const res = await fetch('/api/v1/raw-token', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (!cancelled) setState({ token: data.token || null, ready: true });
          next = data.token && data.ttlMs ? Math.max(MIN_REFRESH_MS, data.ttlMs * 0.8) : null;
        } else if (!cancelled) {
          setState((s) => ({ ...s, ready: true }));
        }
      } catch {
        if (!cancelled) setState((s) => ({ ...s, ready: true }));
      }
      if (!cancelled && next) timer = setTimeout(load, next);
    };

    setState({ token: null, ready: false });
    load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [enabled, vaultKey]);

  return state;
}
