/* Google sign-in, checked on this server (the same checks as TELO Parts and TELO PM; no Google packages needed).
   Two OAuth clients, both from this app's own Google Cloud project:
   'desktop' (GOOGLE_OAUTH_CLIENT_FILE, a "Desktop app" client): Google returns to http://localhost or 127.0.0.1, so it works
     on the host PC's own screen.
   'web' (GOOGLE_OAUTH_WEB_CLIENT_FILE, a "Web application" client): returns to APP_URL/auth/callback, for an https address.
   Google does not return to a plain office-network address (http://192.168...), so there people sign in with the team password. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..', '..');

const clients = {};
function oauthClient(kind = 'desktop') {
  if (clients[kind] !== undefined) return clients[kind];
  const f = kind === 'web' ? process.env.GOOGLE_OAUTH_WEB_CLIENT_FILE : process.env.GOOGLE_OAUTH_CLIENT_FILE; clients[kind] = null;
  if (f) try { const j = JSON.parse(fs.readFileSync(path.resolve(ROOT, f), 'utf8')); const c = (kind === 'web' ? j.web : j.installed) || j.web || j.installed; if (c && c.client_id && c.client_secret) clients[kind] = { id: c.client_id, secret: c.client_secret }; }
  catch (e) { console.warn(`Google sign-in (${kind}) is off:`, e.message); }
  return clients[kind];
}
let keys = { at: 0, list: [] };
async function googleKey(kid) {
  if (Date.now() - keys.at > 3600000 || !keys.list.some(k => k.kid === kid)) {
    const r = await fetch('https://www.googleapis.com/oauth2/v3/certs'); keys = { at: Date.now(), list: ((await r.json()).keys) || [] };
  }
  const k = keys.list.find(x => x.kid === kid); return k ? crypto.createPublicKey({ key: k, format: 'jwk' }) : null;
}
/* checks an ID token is Google-signed, for our client, current, and a verified address at the TELO domain */
async function verifyIdToken(idToken, domain) {
  const bad = m => Object.assign(new Error(m), { status: 403 });
  const [h, p, s] = String(idToken || '').split('.'); if (!h || !p || !s) throw bad('Google sign-in failed. Try again.');
  const head = JSON.parse(Buffer.from(h, 'base64url')), c = JSON.parse(Buffer.from(p, 'base64url'));
  const key = head.alg === 'RS256' ? await googleKey(head.kid) : null;
  if (!key || !crypto.verify('RSA-SHA256', Buffer.from(h + '.' + p), key, Buffer.from(s, 'base64url'))) throw bad('Google sign-in could not be checked. Try again.');
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(c.iss) || ![oauthClient('desktop'), oauthClient('web')].some(k => k && k.id === c.aud) || !(c.exp * 1000 > Date.now())) throw bad('Google sign-in could not be checked. Try again.');
  const email = String(c.email || '').toLowerCase();
  if (!c.email_verified || !email.endsWith('@' + domain) || String(c.hd || '').toLowerCase() !== domain) throw bad(`Sign in with your @${domain} Google account.`);
  return { email, name: c.name || '', given: c.given_name || '' };
}
async function exchangeCode(code, verifier, redirect, kind = 'desktop') {
  const c = oauthClient(kind); if (!c) throw Object.assign(new Error('Google sign-in is not set up for this address.'), { status: 503 });
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, code_verifier: verifier, redirect_uri: redirect, client_id: c.id, client_secret: c.secret, grant_type: 'authorization_code' }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.id_token) throw Object.assign(new Error('Google sign-in failed: ' + (j.error_description || j.error || r.status)), { status: 403 });
  return j.id_token;
}
module.exports = { oauthClient, verifyIdToken, exchangeCode };
