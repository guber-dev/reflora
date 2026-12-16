// Webhook of the bot @app_flava_bot: /start greets and opens the mini app; any other private message from a user is a
// support request: it is copied to the owner (SUPPORT_CHAT_ID) with the sender's chat id in the text, and the owner's
// Telegram "reply" to that message is relayed back to the user. Stateless: no tables, the id travels in the message text.
//
// Telegram signs each call with X-Telegram-Bot-Api-Secret-Token = a value derived from the bot token, so only
// Telegram can make the bot speak. The webhook is set once by hand (setWebhook with that secret, see docs/ops.md);
// there is deliberately no public setup action here.
// Secrets: TELEGRAM_BOT_TOKEN (shared with telegram-auth), SUPPORT_CHAT_ID (owner's Telegram id or a support group id; /id in the bot shows it). Deploy with "Verify JWT" OFF.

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

// Store links for the "download the app" buttons. Android: add { text: '🤖 Скачать для Android', url: '<Google Play link>' } here.
const STORES = [{ text: '🍎 Скачать для iOS', url: 'https://apps.apple.com/kg/app/id6841113547' }];

const BOT_URL = 'https://t.me/app_flava_bot';
const WHATSAPP_URL = 'https://wa.me/996551565382';

async function tg(botToken: string, method: string, payload: Record<string, unknown>) {
  try {
    const r = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return r.ok;
  } catch {
    return false;
  }
}

const reply = (chat_id: number, text: string, extra: Record<string, unknown> = {}) =>
  Response.json({ method: 'sendMessage', chat_id, text, ...extra });

const mainKeyboard = (param?: string) => ({
  inline_keyboard: [
    [{ text: '💐 Открыть Flava', web_app: { url: `${APP_URL}${startPath(param)}` } }],
    [{ text: 'Кабинет магазина', url: PARTNER_URL }],
    ...STORES.map((s) => [s]),
    [{ text: '💬 Написать в поддержку', url: `${BOT_URL}?start=support` }],
  ],
});

const SUPPORT_INTRO =
  'Поддержка Flava. Напишите вопрос одним сообщением (можно с фото), и мы ответим прямо здесь, в этом чате.\n\n' +
  'Если это про заказ, укажите номер заказа и название магазина.';

const ok = () => new Response('ok');

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method_not_allowed', { status: 405 });
  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!botToken) return new Response('not_configured', { status: 500 });
  const secret = await webhookSecret(botToken);

  // Only Telegram knows the secret.
  if (!safeEqual(req.headers.get('X-Telegram-Bot-Api-Secret-Token') ?? '', secret)) return new Response('forbidden', { status: 403 });

  let body: Record<string, any>;
  try {
    body = await req.json();
  } catch {
    return new Response('bad_request', { status: 400 });
  }

  const msg = body.message;
  if (!msg?.chat?.id) return ok();
  const chatId: number = msg.chat.id;
  const supportChat = Deno.env.get('SUPPORT_CHAT_ID')?.trim() ?? '';
  const isOwnerChat = supportChat !== '' && String(chatId) === supportChat;
  if (msg.chat.type !== 'private' && !isOwnerChat) return ok();

  const text: string = typeof msg.text === 'string' ? msg.text : '';
  const cmd = text.startsWith('/') ? text.split(/[\s@]/)[0].toLowerCase() : '';
  const arg = text.split(/\s+/)[1];
  const name = typeof msg.from?.first_name === 'string' ? msg.from.first_name.slice(0, 40) : '';

  if (cmd === '/id') return reply(chatId, `Ваш чат: ${chatId}`);

  // Owner side: answer a support request by replying to it.
  if (isOwnerChat && cmd !== '/start' && cmd !== '/support') {
    const src = msg.reply_to_message;
    const srcText: string = src?.text ?? src?.caption ?? '';
    const target = srcText.match(/ID: (\d{4,})/)?.[1];
    if (!target) return reply(chatId, 'Чтобы ответить пользователю, нажмите «Ответить» (reply) на его обращение.');
    const prefix = 'Ответ поддержки Flava:\n';
    const delivered = Array.isArray(msg.photo) && msg.photo.length
      ? await tg(botToken, 'sendPhoto', { chat_id: Number(target), photo: msg.photo.at(-1).file_id, caption: `${prefix}${msg.caption ?? ''}`.slice(0, 1000) })
      : text
        ? await tg(botToken, 'sendMessage', { chat_id: Number(target), text: `${prefix}${text}`.slice(0, 4000) })
        : false;
    return reply(chatId, delivered ? '✓ Отправлено' : 'Не удалось отправить: пользователь закрыл бота или это не текст и не фото.');
  }

  if (cmd === '/start' || cmd === '/support' || cmd === '/help') {
    if (cmd === '/support' || cmd === '/help' || arg === 'support') return reply(chatId, SUPPORT_INTRO);
    return reply(
      chatId,
      `${name ? `${name}, привет` : 'Привет'}! Это Flava — букеты от цветочных магазинов Бишкека.\n\n` +
        'Листайте ленту, сохраняйте понравившееся и заказывайте с доставкой. Нажмите кнопку ниже, чтобы открыть приложение.\n\n' +
        'Вы магазин? Кабинет для загрузки букетов и заказов — по второй кнопке. Вопрос или проблема — пишите сюда, мы ответим.',
      { reply_markup: mainKeyboard(arg) },
    );
  }

  // Any other message from a user is a support request.
  const hasPhoto = Array.isArray(msg.photo) && msg.photo.length > 0;
  if (!text && !hasPhoto) return reply(chatId, 'Пришлите, пожалуйста, текст или фото.');
  if (!supportChat) {
    return reply(chatId, 'Поддержка в боте скоро заработает. Пока напишите нам в WhatsApp.', {
      reply_markup: { inline_keyboard: [[{ text: 'WhatsApp', url: WHATSAPP_URL }]] },
    });
  }
  const who = [name, msg.from?.username ? `@${msg.from.username}` : ''].filter(Boolean).join(' ');
  const header = `✉️ Обращение${who ? ` · ${who}` : ''}\nID: ${chatId}\n\n`;
  const sent = hasPhoto
    ? await tg(botToken, 'sendPhoto', { chat_id: Number(supportChat), photo: msg.photo.at(-1).file_id, caption: `${header}${msg.caption ?? ''}`.slice(0, 1000) })
    : await tg(botToken, 'sendMessage', { chat_id: Number(supportChat), text: `${header}${text}`.slice(0, 4000) });
  return reply(chatId, sent ? '✓ Получили. Ответим здесь, в этом чате.' : 'Не получилось передать сообщение. Попробуйте позже или напишите нам в WhatsApp.');
});
