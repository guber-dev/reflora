// Linking the Telegram account to Google/Apple sign-in (see supabase/functions/telegram-link).
import { config } from './config';
import { supabase } from './supabase';
import { openInBrowser, telegramInitData } from './telegram';

/** Mini app side: asks the server for a short-lived token and opens the linking page in the phone's browser. */
export async function startAccountLink(): Promise<void> {
  const initData = telegramInitData();
  if (!initData) throw new Error('Not in Telegram');
  const { data, error } = await supabase.functions.invoke<{ token: string }>('telegram-link', {
    body: { action: 'create', initData },
  });
  if (error || !data?.token) throw error ?? new Error('No link token');
  // The token travels in the URL fragment: it is never sent to a server or written to access logs.
  if (!(await openInBrowser(`${config.appUrl}/link#t=${data.token}`))) throw new Error('Could not open the browser');
}

/** Browser side: whose account the token is for (no session is created). */
export async function previewLinkToken(token: string): Promise<{ name: string; username: string }> {
  const { data, error } = await supabase.functions.invoke<{ name: string; username: string }>('telegram-link', {
    body: { action: 'preview', token },
  });
  if (error || !data) throw error ?? new Error('Invalid link token');
  return data;
}

/** Browser side: swaps the token for a session of the same Telegram user. Replaces any session already in this browser. */
export async function openSessionFromLinkToken(token: string): Promise<void> {
  const { data, error } = await supabase.functions.invoke<{ access_token: string; refresh_token: string }>('telegram-link', {
    body: { action: 'exchange', token },
  });
  if (error || !data?.access_token) throw error ?? new Error('Invalid link token');
  await supabase.auth.signOut({ scope: 'local' });
  const { error: sessionError } = await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
  if (sessionError) throw sessionError;
}

export type LinkedProvider = 'google' | 'apple';

export async function linkedProviders(): Promise<LinkedProvider[]> {
  const { data } = await supabase.auth.getUserIdentities();
  const found = (data?.identities ?? []).map((i) => i.provider);
  return (['google', 'apple'] as const).filter((p) => found.includes(p));
}

/** Browser side: starts Google/Apple sign-in that attaches to the current (Telegram) user instead of creating a new one. */
export async function linkProvider(provider: LinkedProvider): Promise<void> {
  const { error } = await supabase.auth.linkIdentity({ provider, options: { redirectTo: `${config.appUrl}/link?done=1` } });
  if (error) throw error;
}
