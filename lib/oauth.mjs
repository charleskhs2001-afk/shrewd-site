// "Continue with Google" and "Continue with Microsoft": the OpenID Connect
// authorisation-code flow with state and PKCE, using plain fetch (no SDK).
//
// Each provider is OFF until both its settings are present:
//   GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET
//   MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET
// Redirect addresses are PUBLIC_URL + /auth/google/callback and /auth/microsoft/callback.
//
// Only the email address is used. It is read from the id_token that the provider's token
// endpoint returns directly to this server over TLS, so its signature is not re-checked.

import crypto from 'node:crypto';

const PROVIDERS = {
  google: {
    label: 'Google',
    authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scope: 'openid email profile',
    env: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
  },
  microsoft: {
    label: 'Microsoft',
    authUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    scope: 'openid email profile',
    env: ['MICROSOFT_CLIENT_ID', 'MICROSOFT_CLIENT_SECRET'],
  },
};
// Personal Microsoft accounts (outlook.com, hotmail.com, live.com) all share this tenant.
const MSA_TENANT = '9188040d-6c67-4c5b-b112-36a304b66dad';

export function providerConfig(name, env = process.env) {
  const p = PROVIDERS[name];
  if (!p) return null;
  const id = String(env[p.env[0]] || '').trim(), secret = String(env[p.env[1]] || '').trim();
  if (!id || !secret) return null;
  return { name, ...p, clientId: id, clientSecret: secret };
}
export const enabledProviders = (env = process.env) => ({ google: Boolean(providerConfig('google', env)), microsoft: Boolean(providerConfig('microsoft', env)) });

export function pkcePair() {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

export function authorizeUrl(cfg, { redirectUri, state, challenge, nonce }) {
  const u = new URL(cfg.authUrl);
  u.searchParams.set('client_id', cfg.clientId);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('redirect_uri', redirectUri);
  u.searchParams.set('scope', cfg.scope);
  u.searchParams.set('state', state);
  u.searchParams.set('code_challenge', challenge);
  u.searchParams.set('code_challenge_method', 'S256');
  if (nonce) u.searchParams.set('nonce', nonce);
  if (cfg.name === 'google') u.searchParams.set('prompt', 'select_account');
  if (cfg.name === 'microsoft') { u.searchParams.set('response_mode', 'query'); u.searchParams.set('prompt', 'select_account'); }
  return u.toString();
}

export async function exchangeCode(cfg, { code, redirectUri, verifier }, fetchImpl = (...a) => fetch(...a)) {
  const body = new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, code, redirect_uri: redirectUri, grant_type: 'authorization_code', code_verifier: verifier });
  const r = await fetchImpl(cfg.tokenUrl, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: body.toString(), signal: AbortSignal.timeout(10000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.id_token) throw new Error(`token endpoint ${r.status} ${String(j.error || '').slice(0, 80)}`);
  return j;
}

export function decodeJwt(token) {
  const parts = String(token || '').split('.');
  if (parts.length < 2) return null;
  try { return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')); } catch { return null; }
}

// What we accept from each provider's id_token. Returns { email, trusted } or { error }.
// trusted: safe to join onto an existing account with the same email address.
export function emailFromClaims(provider, claims, { clientId, nonce, now = Date.now() } = {}) {
  if (!claims || typeof claims !== 'object') return { error: 'no claims' };
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (clientId && !aud.includes(clientId)) return { error: 'wrong audience' };
  if (typeof claims.exp === 'number' && claims.exp * 1000 < now - 60000) return { error: 'expired' };
  if (nonce && claims.nonce !== nonce) return { error: 'wrong nonce' };
  const looks = (e) => typeof e === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());
  if (provider === 'google') {
    if (!/^(https:\/\/)?accounts\.google\.com$/.test(String(claims.iss || ''))) return { error: 'wrong issuer' };
    if (!looks(claims.email)) return { error: 'no email' };
    if (claims.email_verified !== true && claims.email_verified !== 'true') return { error: 'unverified' };
    return { email: claims.email.trim().toLowerCase(), trusted: true };
  }
  if (provider === 'microsoft') {
    if (!/^https:\/\/login\.microsoftonline\.com\/[0-9a-f-]{36}\/v2\.0$/.test(String(claims.iss || ''))) return { error: 'wrong issuer' };
    const e = looks(claims.email) ? claims.email : looks(claims.preferred_username) ? claims.preferred_username : null;
    if (!e) return { error: 'no email' };
    // Work and school tenants can set any address as a user's email, so only personal
    // Microsoft accounts (or a tenant-verified email) may join an existing Shrewd account.
    const trusted = claims.tid === MSA_TENANT || claims.xms_edov === true || claims.xms_edov === '1' || claims.xms_edov === 1;
    return { email: e.trim().toLowerCase(), trusted };
  }
  return { error: 'unknown provider' };
}
