// Public client configuration. The publishable key is safe to ship in the app;
// all access control is enforced in the database (RLS + security-definer functions).
export const config = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://txaksafqoozvdpjngjit.supabase.co',
  supabaseKey: process.env.EXPO_PUBLIC_SUPABASE_KEY ?? 'sb_publishable_vhw2Fqo8QvCK1TjB-rkuzw_RCNnE7wk',
  siteUrl: process.env.EXPO_PUBLIC_SITE_URL ?? 'https://flava.world',
  // The web app itself (the site root is the shop landing). Mini app and /link live here.
  appUrl: process.env.EXPO_PUBLIC_APP_URL ?? 'https://app.flava.world',
  // Shop cabinet («Flava для магазинов»). Until partner.flava.world is added in Vercel, set EXPO_PUBLIC_PARTNER_URL or use flava.world/partner.
  partnerUrl: process.env.EXPO_PUBLIC_PARTNER_URL ?? 'https://partner.flava.world',
  // Telegram bot whose main Mini App is the app (BotFather → Bot Settings → Configure Mini App); links add ?startapp=.
  telegramAppUrl: process.env.EXPO_PUBLIC_TELEGRAM_APP_URL ?? 'https://t.me/app_flava_bot',
  // Flava's own Instagram: news, new shops and cities.
  instagramUrl: 'https://www.instagram.com/flava_app/',
  appScheme: 'reflora',
  defaultCity: 'bishkek',
  currency: 'KGS',
} as const;
