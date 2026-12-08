// Contacting Flava support: the Telegram bot @app_flava_bot (buyers and shops write there, the owner answers in Telegram).
import { Linking } from 'react-native';

import { telegramWebApp } from './telegram';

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
