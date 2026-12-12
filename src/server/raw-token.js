import { createHmac } from 'node:crypto';
import {
  getVaultAuthTokens,
  isRequestAuthenticated,
  isVaultAuthEnabled,
  parseVaultCookie,
  safeEqual
} from './auth.js';
import { getDefaultVault, getVault, vaultStorage } from './vault-manager.js';

/**
 * Short-lived signed path token for /raw/*.
 *
 * Sandboxed HTML previews run with a null origin and send no cookie, so /raw cannot use the login
 * cookie. When a vault has auth enabled, /raw requires the first path segment to be:
 *
 *   ~t.<vaultId base64url>.<expiry seconds base36>.<22-char signature>
 *
 * The signature is HMAC-SHA256 over "<vaultId>.<expiry>" with a key derived from a vault auth token
 * and a fixed label, so it cannot be replayed as a login cookie or used on another vault. Relative
 * URLs inside the HTML resolve under the same /raw/<token>/ prefix, so sibling files just work.
 */

const PREFIX = '~t';
const SIG_LEN = 22; // 132 bits of base64url
const KEY_LABEL = 'pagedex-raw-v1';

export function rawTokenTtlMs() {
  const n = Number(process.env.PAGEDEX_RAW_TTL_MS);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 60 * 60 * 1000;
}

function sign(authToken, vaultId, exp) {
  const key = createHmac('sha256', authToken).update(KEY_LABEL).digest();
  return createHmac('sha256', key).update(`${vaultId}.${exp}`).digest('base64url').slice(0, SIG_LEN);
}

/** Returns { token, expiresAt, ttlMs } or null when the vault has no auth. */
export function signRawToken(vault, now = Date.now()) {
  if (!isVaultAuthEnabled(vault)) return null;
  const authTokens = getVaultAuthTokens(vault);
  if (authTokens.length === 0) return null;
  const ttl = rawTokenTtlMs();
  const expiresAt = now + ttl;
  const exp = Math.ceil(expiresAt / 1000).toString(36);
  const vid = Buffer.from(vault.id, 'utf8').toString('base64url');
  return {
    token: `${PREFIX}.${vid}.${exp}.${sign(authTokens[0], vault.id, exp)}`,
    expiresAt,
    ttlMs: ttl
  };
}

/** Parses a well-formed token segment; returns null if the segment is not shaped like a token. */
export function parseRawToken(segment) {
  if (typeof segment !== 'string') return null;
  const parts = segment.split('.');
  if (parts.length !== 4 || parts[0] !== PREFIX) return null;
  const [, vid, exp, sig] = parts;
  if (!/^[A-Za-z0-9_-]+$/.test(vid) || !/^[0-9a-z]+$/.test(exp) || sig.length !== SIG_LEN) return null;
  return { vaultId: Buffer.from(vid, 'base64url').toString('utf8'), exp, sig };
}

/** Returns the vault the token is valid for, or null. Re-reads the token file, so rotation revokes. */
export function verifyRawToken(segment, now = Date.now()) {
  const parsed = parseRawToken(segment);
  if (!parsed) return null;
  const vault = getVault(parsed.vaultId);
  if (!vault || !isVaultAuthEnabled(vault)) return null;
  let ok = false;
  for (const t of getVaultAuthTokens(vault)) {
    if (safeEqual(parsed.sig, sign(t, vault.id, parsed.exp))) ok = true;
  }
  if (!ok) return null;
  if (Number.parseInt(parsed.exp, 36) * 1000 < now) return null;
  return vault;
}

/**
 * Replaces the generic vault resolver on /raw/*.
 * - Token segment: the vault comes only from the verified token (?vault, header and cookie are ignored).
 * - Otherwise: normal vault resolution, but a vault with auth requires a Bearer token or login cookie.
 * Fails closed: a well-formed but invalid token never falls back to serving the path.
 */
export async function rawAuthMiddleware(c, next) {
  const rest = c.req.path.replace(/^\/raw\/?/, '');
  const slash = rest.indexOf('/');
  const first = slash === -1 ? rest : rest.slice(0, slash);

  if (parseRawToken(first)) {
    const vault = verifyRawToken(first);
    if (!vault) return c.text('Unauthorized', 401);
    c.set('rawRel', slash === -1 ? '' : rest.slice(slash + 1));
    return vaultStorage.run(vault, () => next());
  }

  const requestedId =
    c.req.query('vault') || c.req.header('x-pagedex-vault') || parseVaultCookie(c.req.header('cookie') || '');
  const vault = (requestedId && getVault(requestedId)) || getDefaultVault();
  if (isVaultAuthEnabled(vault) && !isRequestAuthenticated(c, vault)) {
    return c.text('Unauthorized', 401);
  }
  return vaultStorage.run(vault, () => next());
}
