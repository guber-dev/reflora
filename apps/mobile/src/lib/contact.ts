import { Linking } from 'react-native';

/** Digits of a phone number for wa.me links; null when it does not look like a phone. */
export function whatsappDigits(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let d = raw.replace(/\D/g, '');
  if (d.length === 9) d = `996${d}`; // local KG number without country code
  if (d.length === 10 && d.startsWith('0')) d = `996${d.slice(1)}`; // 0700 123 456
  return d.length >= 10 && d.length <= 15 ? d : null;
}

/** Telegram username (without @) or +phone; accepts "@name", "t.me/name", "https://t.me/name". */
export function telegramHandle(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const v = raw.trim().replace(/^https?:\/\//i, '').replace(/^(www\.)?(t|telegram)\.me\//i, '').replace(/^@/, '').replace(/\/.*$/, '');
  if (/^\+?\d[\d\s-]{8,}$/.test(v)) return `+${v.replace(/\D/g, '')}`;
  return /^[a-zA-Z][a-zA-Z0-9_]{3,31}$/.test(v) ? v : null;
}

export function whatsappUrl(raw: string | null | undefined, text?: string): string | null {
  const d = whatsappDigits(raw);
  if (!d) return null;
  return `https://wa.me/${d}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

export function telegramUrl(raw: string | null | undefined, text?: string): string | null {
  const h = telegramHandle(raw);
  return h ? `https://t.me/${h}${text ? `?text=${encodeURIComponent(text)}` : ''}` : null;
}

export async function openContact(url: string) {
  try {
    await Linking.openURL(url);
  } catch {
    // Nothing to do: the link is shown as a button, the user can retry.
  }
}
