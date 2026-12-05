// Contacting Flava support (the business WhatsApp shown on the landing page).
import { Linking } from 'react-native';

import { openInBrowser } from './telegram';

const SUPPORT_WHATSAPP = '996551565382';

export async function contactSupport(text: string) {
  const url = `https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent(text)}`;
  if (await openInBrowser(url)) return; // inside Telegram
  await Linking.openURL(url);
}
