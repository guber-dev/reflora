// Important dates of close people (design kit «Важные даты»): occasion, day, who it is for, yearly, reminder lead.
// Table special_dates (migration 20261214180000); push reminders are sent by the server (stage 7).
import { bishkekDay } from './orders';
import { supabase } from './supabase';
import { t, tn, translated, translatedRows } from './i18n';

export type SpecialDate = {
  id: string;
  name: string;
  /** YYYY-MM-DD; for a yearly date only month and day matter. */
  on_date: string;
  yearly: boolean;
  remind: boolean;
  lead_days: 0 | 1 | 3 | 7;
  contact_id: string | null;
};

export const LEADS: { days: SpecialDate['lead_days']; label: string }[] = translatedRows([
  { days: 0, label: 'В этот день' },
  { days: 1, label: 'За день' },
  { days: 3, label: 'За 3 дня' },
  { days: 7, label: 'За неделю' },
]);

export const MONTHS = translated(['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']);
export const MONTHS_SHORT = translated(['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']);

const cols = 'id, name, on_date, yearly, remind, lead_days, contact_id';

export async function mySpecialDates(): Promise<SpecialDate[]> {
  const { data, error } = await supabase.from('special_dates').select(cols).order('on_date');
  if (error) throw error;
  return (data ?? []) as SpecialDate[];
}

export async function saveSpecialDate(d: Omit<SpecialDate, 'id'> & { id?: string }) {
  const row = { name: d.name.trim(), on_date: d.on_date, yearly: d.yearly, remind: d.remind, lead_days: d.lead_days, contact_id: d.contact_id };
  const { error } = d.id
    ? await supabase.from('special_dates').update(row).eq('id', d.id)
    : await supabase.from('special_dates').insert(row);
  if (error) throw error;
}

export async function setDateReminder(id: string, remind: boolean) {
  const { error } = await supabase.from('special_dates').update({ remind }).eq('id', id);
  if (error) throw error;
}

export async function deleteSpecialDate(id: string) {
  const { error } = await supabase.from('special_dates').delete().eq('id', id);
  if (error) throw error;
}

const iso = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

/** Today in Bishkek as YYYY-MM-DD. */
export function todayIso() {
  const t = bishkekDay(0);
  return iso(t.y, t.m, t.d);
}

/** Next occurrence (yearly dates roll over; 29 Feb falls on 28 Feb) and days left from today in Bishkek. */
export function nextOccurrence(d: Pick<SpecialDate, 'on_date' | 'yearly'>): { next: string; days: number } {
  const today = todayIso();
  let next = d.on_date;
  if (d.yearly) {
    const [, mm, dd] = d.on_date.split('-').map(Number);
    let y = Number(today.slice(0, 4));
    for (;;) {
      next = iso(y, mm - 1, Math.min(dd, daysInMonth(y, mm - 1)));
      if (next >= today) break;
      y += 1;
    }
  }
  const days = Math.round((Date.parse(next) - Date.parse(today)) / 86400_000);
  return { next, days };
}

/** Upcoming first (soonest on top), past one-time dates at the end. */
export function sortUpcoming<T extends SpecialDate>(list: T[]) {
  return list
    .map((d) => ({ ...d, ...nextOccurrence(d) }))
    .sort((a, b) => Number(a.days < 0) - Number(b.days < 0) || a.days - b.days);
}

export function countdown(days: number) {
  if (days < 0) return t('Прошла');
  if (days === 0) return t('Сегодня');
  if (days === 1) return t('Завтра');
  return t('Через {n} {days}', { n: days, days: tn(days, 'день', 'дня', 'дней') });
}
