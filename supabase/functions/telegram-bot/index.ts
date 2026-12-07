// Webhook of the bot @app_flava_bot: answers /start (and any other message) with a button that opens the mini app,
// plus a link to the shop cabinet. Telegram calls this URL; the reply goes back in the webhook response itself.
//
// Telegram signs each call with X-Telegram-Bot-Api-Secret-Token = a value derived from the bot token, so only
// Telegram can make the bot speak. Connecting the webhook: POST { "action": "setup" } once (idempotent: it can
// only point the bot at this same function).
// Secrets: TELEGRAM_BOT_TOKEN (shared with telegram-auth). Deploy with "Verify JWT" OFF.

const APP_URL = 'https://app.flava.world';
const PARTNER_URL = 'https://partner.flava.world';

async function webhookSecret(botToken: string): Promise<string> {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey('raw', enc.encode(botToken), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, enc.encode('flava-bot-webhook'));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 64);
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Same start parameters as the mini app (lib/telegram.ts startParamPath): s_ shared link, i_ invite, l_ listing.
function startPath(param: string | undefined): string {
  const m = param?.match(/^([sil])_([A-Za-z0-9-]{1,64})$/);
  if (!m) return '/';
  return m[1] === 'l' ? `/listing/${m[2]}` : `/${m[1]}/${m[2]}`;
}

const ok = () => new Response('ok');

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method_not_allowed', { status: 405 });
  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!botToken) return new Response('not_configured', { status: 500 });
  const secret = await webhookSecret(botToken);

  let body: Record<string, any>;
  try {
    body = await req.json();
  } catch {
    return new Response('bad_request', { status: 400 });
  }

  // One-time setup: point the bot's webhook at this function.
  if (body.action === 'setup') {
    const self = `${Deno.env.get('SUPABASE_URL')}/functions/v1/telegram-bot`;
    const r = await fetch(`https://api.telegram.org/bot${botToken}/setWebhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: self, secret_token: secret, allowed_updates: ['message'], drop_pending_updates: true }),
    });
    const res = await r.json().catch(() => ({}));
    return Response.json({ ok: !!res.ok, description: res.description ?? null });
  }

  // From here on only Telegram, which knows the secret.
  if (!safeEqual(req.headers.get('X-Telegram-Bot-Api-Secret-Token') ?? '', secret)) return new Response('forbidden', { status: 403 });

  const msg = body.message;
  if (!msg?.chat?.id || msg.chat.type !== 'private') return ok();
  const text: string = typeof msg.text === 'string' ? msg.text : '';
  const param = text.startsWith('/start') ? text.split(/\s+/)[1] : undefined;
  const name = typeof msg.from?.first_name === 'string' ? msg.from.first_name.slice(0, 40) : '';

  return Response.json({
    method: 'sendMessage',
    chat_id: msg.chat.id,
    text:
      `${name ? `${name}, привет` : 'Привет'}! Это Flava — букеты от цветочных магазинов Бишкека.\n\n` +
      'Листайте ленту, сохраняйте понравившееся и заказывайте с доставкой. Нажмите кнопку ниже, чтобы открыть приложение.\n\n' +
      'Вы магазин? Кабинет для загрузки букетов и заказов — по второй кнопке.',
    reply_markup: {
      inline_keyboard: [
        [{ text: '💐 Открыть Flava', web_app: { url: `${APP_URL}${startPath(param)}` } }],
        [{ text: 'Кабинет магазина', url: PARTNER_URL }],
      ],
    },
  });
});
