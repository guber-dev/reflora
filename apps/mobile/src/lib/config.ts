// Public client configuration. The publishable key is safe to ship in the app;
// all access control is enforced in the database (RLS + security-definer functions).
export const config = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://txaksafqoozvdpjngjit.supabase.co',
  supabaseKey: process.env.EXPO_PUBLIC_SUPABASE_KEY ?? 'sb_publishable_vhw2Fqo8QvCK1TjB-rkuzw_RCNnE7wk',
  siteUrl: process.env.EXPO_PUBLIC_SITE_URL ?? 'https://flava.world',
  appScheme: 'reflora',
  defaultCity: 'bishkek',
  currency: 'KGS',
} as const;
