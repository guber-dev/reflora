import { t } from './i18n';
// Money is stored in minor units (tyiyn). 300000 -> "3 000 сом".
export function formatMoney(minor: number, currency = 'KGS') {
  const value = Math.round(minor / 100);
  const grouped = value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return currency === 'KGS' ? `${grouped} ${t('сом')}` : `${grouped} ${currency}`;
}

export function toMinor(som: number) {
  return Math.round(som * 100);
}

export function formatPoints(points: number) {
  return points.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** "+996 700 123 456" -> "+996700123456" */
export function normalizeKgPhone(input: string) {
  const digits = input.replace(/\D/g, '');
  if (digits.startsWith('996')) return `+${digits}`;
  if (digits.startsWith('0')) return `+996${digits.slice(1)}`;
  if (digits.length === 9) return `+996${digits}`;
  return `+${digits}`;
}

export function isValidKgPhone(input: string) {
  return /^\+996\d{9}$/.test(normalizeKgPhone(input));
}
