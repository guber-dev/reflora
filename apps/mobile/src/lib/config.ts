// Public client configuration. The publishable key is safe to ship in the app;
// all access control is enforced in the database (RLS + security-definer functions).
export const config = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://txaksafqoozvdpjngjit.supabase.co',
  supabaseKey: process.env.EXPO_PUBLIC_SUPABASE_KEY ?? 'sb_publishable_vhw2Fqo8QvCK1TjB-rkuzw_RCNnE7wk',
  siteUrl: process.env.EXPO_PUBLIC_SITE_URL ?? 'https://flava.world',
  // Telegram Mini App link, e.g. https://t.me/<bot>/<app>. Empty until the bot is set up: shares then use siteUrl.
  telegramAppUrl: process.env.EXPO_PUBLIC_TELEGRAM_APP_URL ?? '',
  appScheme: 'reflora',
  defaultCity: 'bishkek',
  currency: 'KGS',
} as const;
