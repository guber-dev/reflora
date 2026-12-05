// Linking a Telegram account to Google/Apple sign-in, so the same shop works in the iOS app.
//
// Google and Apple refuse to sign in inside Telegram, so the mini app opens a normal browser page (/link) and
// hands it a short-lived token. The page exchanges the token for a session of the SAME Telegram user, then calls
// supabase.auth.linkIdentity(google|apple). Afterwards signing in with that Google/Apple account anywhere
// (iOS app, site) opens the same user, with the same shop and listings. No data is copied or merged.
//
// Actions (POST JSON):
//   { action: 'create',   initData }  -> { token }        initData verified like in telegram-auth
//   { action: 'preview',  token }     -> { name, username } who the token belongs to (no session; the page asks to confirm)
//   { action: 'exchange', token }     -> { access_token, refresh_token, ... }   single use
// Secrets: TELEGRAM_BOT_TOKEN (shared with telegram-auth). Deploy with "Verify JWT" OFF.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const EMAIL_DOMAIN = 'telegram.flava.world'; // same synthetic addresses as telegram-auth
const TOKEN_TTL = 120; // seconds a link token works

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

function serviceKey(): string | undefined {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy) return legacy;
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
    return keys.default ?? Object.values(keys)[0];
  } catch {
    return undefined;
  }
}

const enc = new TextEncoder();

async function hmac(key: ArrayBuffer | Uint8Array, data: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, enc.encode(data));
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function b64url(s: string): string {
  return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64url(s: string): string {
  return atob(s.replace(/-/g, '+').replace(/_/g, '/'));
}

type TgUser = { id: number; first_name?: string; last_name?: string; username?: string };

/** Telegram user if `initData` is signed by our bot and fresh (same check as telegram-auth). */
async function verifyInitData(initData: string, botToken: string, maxAge: number): Promise<TgUser | null> {
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  const pairs: string[] = [];
  params.forEach((value, key) => {
    if (key !== 'hash') pairs.push(`${key}=${value}`);
  });
  pairs.sort();
  const secret = await hmac(enc.encode('WebAppData'), botToken);
  if (!safeEqual(toHex(await hmac(secret, pairs.join('\n'))), hash.toLowerCase())) return null;
  const authDate = Number(params.get('auth_date'));
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(authDate) || authDate > now + 60 || now - authDate > maxAge) return null;
  try {
    const user = JSON.parse(params.get('user') ?? 'null') as TgUser | null;
    return user && Number.isSafeInteger(user.id) && user.id > 0 ? user : null;
  } catch {
    return null;
  }
}

async function linkKey(botToken: string): Promise<ArrayBuffer> {
  return hmac(enc.encode(botToken), 'flava-link-token');
}

type LinkToken = { t: number; e: number; i: number; n: string; u: string };

async function signToken(tgId: number, name: string, username: string, botToken: string): Promise<string> {
  const now = Date.now();
  const body: LinkToken = { t: tgId, e: Math.floor(now / 1000) + TOKEN_TTL, i: now, n: name.slice(0, 40), u: username.slice(0, 40) };
  const payload = b64url(JSON.stringify(body));
  return `${payload}.${toHex(await hmac(await linkKey(botToken), payload))}`;
}

async function readToken(token: string, botToken: string): Promise<LinkToken | null> {
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  if (!safeEqual(toHex(await hmac(await linkKey(botToken), payload)), sig.toLowerCase())) return null;
  try {
    const v = JSON.parse(decodeURIComponent(escape(unb64url(payload)))) as Partial<LinkToken>;
    if (!Number.isSafeInteger(v.t) || (v.t as number) <= 0) return null;
    if (!Number.isFinite(v.e) || (v.e as number) < Math.floor(Date.now() / 1000)) return null;
    if (!Number.isFinite(v.i)) return null;
    return { t: v.t as number, e: v.e as number, i: v.i as number, n: String(v.n ?? ''), u: String(v.u ?? '') };
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
  const url = Deno.env.get('SUPABASE_URL');
  const key = serviceKey();
  if (!botToken || !url || !key) return json({ error: 'not_configured' }, 500);

  let body: { action?: unknown; initData?: unknown; token?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'bad_request' }, 400);
  }

  if (body.action === 'create') {
    if (typeof body.initData !== 'string' || !body.initData || body.initData.length > 8192) return json({ error: 'bad_request' }, 400);
    const user = await verifyInitData(body.initData, botToken, Number(Deno.env.get('TELEGRAM_AUTH_MAX_AGE') ?? 3600));
    if (!user) return json({ error: 'invalid_init_data' }, 401);
    const name = [user.first_name, user.last_name].filter(Boolean).join(' ').trim();
    return json({ token: await signToken(user.id, name, user.username ?? '', botToken), expires_in: TOKEN_TTL });
  }

  if (body.action === 'preview') {
    if (typeof body.token !== 'string' || body.token.length > 1024) return json({ error: 'bad_request' }, 400);
    const t = await readToken(body.token, botToken);
    if (!t) return json({ error: 'invalid_token' }, 401);
    return json({ name: t.n, username: t.u });
  }

  if (body.action === 'exchange') {
    if (typeof body.token !== 'string' || body.token.length > 1024) return json({ error: 'bad_request' }, 400);
    const t = await readToken(body.token, botToken);
    if (!t) return json({ error: 'invalid_token' }, 401);
    const tgId = t.t;

    // Same account as telegram-auth: address derived from the id, user must carry that telegram_id.
    const admin = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

    // Already merged by an admin into a Google/Apple account: that account is the one to open.
    const mapped = await admin.from('telegram_accounts').select('user_id').eq('telegram_id', tgId).maybeSingle();
    if (mapped.error) return json({ error: 'auth_failed' }, 500); // never fall back to the old account
    if (mapped.data?.user_id) {
      const target = await admin.auth.admin.getUserById(mapped.data.user_id);
      const meta = target.data.user?.app_metadata ?? {};
      if (target.error || !target.data.user?.email) return json({ error: 'auth_failed' }, 500);
      if (!(t.i > Number(meta.link_token_used_at ?? 0))) return json({ error: 'invalid_token' }, 401);
      const m = await admin.auth.admin.updateUserById(mapped.data.user_id, { app_metadata: { ...meta, link_token_used_at: t.i } });
      if (m.error) return json({ error: 'auth_failed' }, 500);
      const tl = await admin.auth.admin.generateLink({ type: 'magiclink', email: target.data.user.email });
      const th = tl.data?.properties?.hashed_token;
      if (tl.error || !th || tl.data.user?.id !== mapped.data.user_id) return json({ error: 'auth_failed' }, 500);
      const v = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
      const r = await v.auth.verifyOtp({ type: 'magiclink', token_hash: th });
      if (r.error || !r.data.session) return json({ error: 'auth_failed' }, 500);
      const ms = r.data.session;
      return json({ access_token: ms.access_token, refresh_token: ms.refresh_token, expires_in: ms.expires_in, expires_at: ms.expires_at });
    }

    const tag = toHex(await hmac(enc.encode(botToken), `email:${tgId}`)).slice(0, 16);
    const email = `tg${tgId}.${tag}@${EMAIL_DOMAIN}`;
    // Make sure the user exists with the right app_metadata (never let generateLink create a bare one).
    const created = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { full_name: t.n || null, telegram_username: t.u || null },
      app_metadata: { telegram_id: tgId },
    });
    if (created.error && created.error.code !== 'email_exists' && created.error.status !== 422) return json({ error: 'auth_failed' }, 500);

    const link = await admin.auth.admin.generateLink({ type: 'magiclink', email });
    const tokenHash = link.data?.properties?.hashed_token;
    const linkUser = link.data?.user;
    if (link.error || !tokenHash || !linkUser) return json({ error: 'auth_failed' }, 500);
    if (linkUser.app_metadata?.telegram_id !== tgId) return json({ error: 'auth_failed' }, 403);

    // Single use: a token is only accepted if it is newer than the last one redeemed for this user.
    const lastUsed = Number(linkUser.app_metadata?.link_token_used_at ?? 0);
    if (!(t.i > lastUsed)) return json({ error: 'invalid_token' }, 401);
    const marked = await admin.auth.admin.updateUserById(linkUser.id, { app_metadata: { ...linkUser.app_metadata, link_token_used_at: t.i } });
    if (marked.error) return json({ error: 'auth_failed' }, 500);

    const verifier = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data, error } = await verifier.auth.verifyOtp({ type: 'magiclink', token_hash: tokenHash });
    if (error || !data.session) return json({ error: 'auth_failed' }, 500);
    const s = data.session;
    return json({ access_token: s.access_token, refresh_token: s.refresh_token, expires_in: s.expires_in, expires_at: s.expires_at });
  }

  return json({ error: 'bad_request' }, 400);
});
