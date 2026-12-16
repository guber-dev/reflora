// Contacting Flava support: the Telegram bot @app_flava_bot (buyers and shops write there, the owner answers in Telegram).
import { Linking } from 'react-native';

import { openInBrowser, telegramWebApp } from './telegram';

/** "Download the app" links. Android: add { label: 'Android', url: '<Google Play link>', icon: 'logo-android' } here. */
export const APP_STORES = [{ label: 'iOS', url: 'https://apps.apple.com/kg/app/id6841113547', icon: 'logo-apple' as const }];

export const SUPPORT_BOT_URL = 'https://t.me/app_flava_bot?start=support';

/** Opens the support chat with the bot. The argument (old WhatsApp prefill) is ignored. */
export async function contactSupport(_text?: string) {
  const app = await telegramWebApp();
  if (app) {
    app.openTelegramLink(SUPPORT_BOT_URL); // inside Telegram: stays in the app
    return;
  }
  await Linking.openURL(SUPPORT_BOT_URL);
}

export async function openStore(url: string) {
  if (await openInBrowser(url)) return; // inside Telegram
  await Linking.openURL(url);
}
