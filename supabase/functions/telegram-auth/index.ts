// Sign-in for the Telegram Mini App.
//
// The mini app sends Telegram's `initData` string. We check its HMAC signature with the
// bot token (https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app),
// find or create the Supabase user for that Telegram id and return a normal Supabase session.
//
// Secrets (Edge Functions → Secrets): TELEGRAM_BOT_TOKEN. Optional: TELEGRAM_AUTH_MAX_AGE (seconds, default 3600).
// Deploy with "Verify JWT" OFF: the caller is not signed in yet.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// Telegram users get a synthetic, undeliverable address: the subdomain has no mail server,
// so nobody can receive a sign-in email for it. The Telegram id is the real identity. The address carries a
// tag derived from the bot token, so nobody can register it in advance and lock a Telegram user out.
const EMAIL_DOMAIN = 'telegram.flava.world';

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

async function hmac(key: ArrayBuffer | Uint8Array, data: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, new TextEncoder().encode(data));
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

type TgUser = { id: number; first_name?: string; last_name?: string; username?: string; photo_url?: string; language_code?: string };

/** Returns the Telegram user if `initData` is signed by our bot and fresh enough, otherwise null. */
async function verifyInitData(initData: string, botToken: string, maxAge: number): Promise<TgUser | null> {
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  const pairs: string[] = [];
  params.forEach((value, key) => {
    if (key !== 'hash') pairs.push(`${key}=${value}`);
  });
  pairs.sort();
  const secret = await hmac(new TextEncoder().encode('WebAppData'), botToken);
  const expected = toHex(await hmac(secret, pairs.join('\n')));
  if (!safeEqual(expected, hash.toLowerCase())) return null;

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

/**
 * Telegram Login Widget (website sign-in, used by the shop cabinet outside Telegram).
 * https://core.telegram.org/widgets/login#checking-authorization : the secret key is SHA-256(bot token).
 * The bot's domain must be set in BotFather (/setdomain).
 */
async function verifyWidget(data: Record<string, unknown>, botToken: string, maxAge: number): Promise<TgUser | null> {
  const hash = typeof data.hash === 'string' ? data.hash.toLowerCase() : '';
  if (!hash) return null;
  const pairs: string[] = [];
  for (const [k, v] of Object.entries(data)) {
    if (k === 'hash' || v === undefined || v === null) continue;
    if (typeof v !== 'string' && typeof v !== 'number') return null;
    pairs.push(`${k}=${v}`);
  }
  pairs.sort();
  const secret = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(botToken));
  const expected = toHex(await hmac(secret, pairs.join('\n')));
  if (!safeEqual(expected, hash)) return null;
  const authDate = Number(data.auth_date);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(authDate) || authDate > now + 60 || now - authDate > maxAge) return null;
  const id = Number(data.id);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
  return { id, first_name: str(data.first_name), last_name: str(data.last_name), username: str(data.username), photo_url: str(data.photo_url) };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
  const url = Deno.env.get('SUPABASE_URL');
  const key = serviceKey();
  if (!botToken || !url || !key) return json({ error: 'not_configured' }, 500);
  const maxAge = Number(Deno.env.get('TELEGRAM_AUTH_MAX_AGE') ?? 3600);

  let initData: unknown;
  let widget: unknown;
  try {
    const body = await req.json();
    initData = body?.initData;
    widget = body?.widget;
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  let tg: TgUser | null;
  if (widget && typeof widget === 'object') {
    tg = await verifyWidget(widget as Record<string, unknown>, botToken, maxAge);
  } else {
    if (typeof initData !== 'string' || !initData || initData.length > 8192) return json({ error: 'bad_request' }, 400);
    tg = await verifyInitData(initData, botToken, maxAge);
  }
  if (!tg) return json({ error: 'invalid_init_data' }, 401);

  const admin = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

  // Merged by an admin into a Google/Apple account: open that account instead (table telegram_accounts).
  const mapped = await admin.from('telegram_accounts').select('user_id').eq('telegram_id', tg.id).maybeSingle();
  if (mapped.error) return json({ error: 'auth_failed' }, 500); // never fall back to the old account
  if (mapped.data?.user_id) {
    const target = await admin.auth.admin.getUserById(mapped.data.user_id);
    const targetEmail = target.data.user?.email;
    if (target.error || !targetEmail) return json({ error: 'auth_failed' }, 500);
    const tl = await admin.auth.admin.generateLink({ type: 'magiclink', email: targetEmail });
    const th = tl.data?.properties?.hashed_token;
    if (tl.error || !th || tl.data.user?.id !== mapped.data.user_id) return json({ error: 'auth_failed' }, 500);
    const v = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
    const r = await v.auth.verifyOtp({ type: 'magiclink', token_hash: th });
    if (r.error || !r.data.session) return json({ error: 'auth_failed' }, 500);
    const ms = r.data.session;
    return json({ access_token: ms.access_token, refresh_token: ms.refresh_token, expires_in: ms.expires_in, expires_at: ms.expires_at });
  }

  const tag = toHex(await hmac(new TextEncoder().encode(botToken), `email:${tg.id}`)).slice(0, 16);
  const email = `tg${tg.id}.${tag}@${EMAIL_DOMAIN}`;
  const fullName = [tg.first_name, tg.last_name].filter(Boolean).join(' ').trim() || tg.username || null;

  // First visit: create the user (the profile row is made by the on_auth_user_created trigger).
  const created = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { full_name: fullName, telegram_username: tg.username ?? null, avatar_url: tg.photo_url ?? null },
    app_metadata: { telegram_id: tg.id },
  });
  if (created.error && created.error.code !== 'email_exists' && created.error.status !== 422) {
    console.error('createUser', created.error.message);
    return json({ error: 'auth_failed' }, 500);
  }

  // Mint a session without sending any email: a one-time magic-link token, redeemed right here.
  const link = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  const tokenHash = link.data?.properties?.hashed_token;
  if (link.error || !tokenHash) {
    console.error('generateLink', link.error?.message);
    return json({ error: 'auth_failed' }, 500);
  }
  // Only Telegram accounts may be signed into here, never a Google/Apple account with a lookalike email.
  if (link.data.user?.app_metadata?.telegram_id !== tg.id) return json({ error: 'auth_failed' }, 403);

  const verifier = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data, error } = await verifier.auth.verifyOtp({ type: 'magiclink', token_hash: tokenHash });
  if (error || !data.session) {
    console.error('verifyOtp', error?.message);
    return json({ error: 'auth_failed' }, 500);
  }

  const s = data.session;
  return json({ access_token: s.access_token, refresh_token: s.refresh_token, expires_in: s.expires_in, expires_at: s.expires_at });
});
