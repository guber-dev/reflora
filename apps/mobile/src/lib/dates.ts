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
  /** Holiday whose date moves every year (migration 20261223090000); on_date then keeps the next occurrence. */
  rule?: HolidayRule | null;
};

export type HolidayRule = 'mothers_day_kg' | 'orozo_ait' | 'kurman_ait';

// Orozo and Kurman ait follow the lunar calendar: approximate dates, the muftiyat announces the exact day.
// Same table as public.special_date_on in SQL: keep them in sync.
const LUNAR: Record<'orozo_ait' | 'kurman_ait', string[]> = {
  orozo_ait: ['2027-03-10', '2028-02-27', '2029-02-15', '2030-02-05', '2031-01-25'],
  kurman_ait: ['2027-05-16', '2028-05-05', '2029-04-24', '2030-04-13', '2031-04-02'],
};

/** The holiday's date in a given year (YYYY-MM-DD), or null when it is not known for that year. */
export function ruleDate(rule: HolidayRule, year: number): string | null {
  if (rule === 'mothers_day_kg') {
    // third Sunday of May
    const may1 = new Date(Date.UTC(year, 4, 1)).getUTCDay();
    return iso(year, 4, 1 + ((7 - may1) % 7) + 14);
  }
  return LUNAR[rule][year - 2027] ?? null;
}

/** The holiday's next date from today on, or null when the table has no date for it yet. */
export function nextRuleDate(rule: HolidayRule): string | null {
  const today = todayIso();
  const y0 = Number(today.slice(0, 4));
  return [y0, y0 + 1].map((y) => ruleDate(rule, y)).find((x): x is string => !!x && x >= today) ?? null;
}

/** Ready-made occasions for a new date: fixed ones fill the day, moving ones keep a rule. */
export const HOLIDAYS: { name: string; month?: number; day?: number; rule?: HolidayRule; approx?: boolean }[] = [
  { name: '14 февраля', month: 1, day: 14 },
  { name: '8 марта', month: 2, day: 8 },
  { name: 'Нооруз', month: 2, day: 21 },
  { name: 'День матери', rule: 'mothers_day_kg' },
  { name: 'Орозо айт', rule: 'orozo_ait', approx: true },
  { name: 'Курман айт', rule: 'kurman_ait', approx: true },
  { name: 'Новый год', month: 0, day: 1 },
];

export const LEADS: { days: SpecialDate['lead_days']; label: string }[] = translatedRows([
  { days: 0, label: 'В этот день' },
  { days: 1, label: 'За день' },
  { days: 3, label: 'За 3 дня' },
  { days: 7, label: 'За неделю' },
]);

export const MONTHS = translated(['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']);
export const MONTHS_SHORT = translated(['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']);

const cols = 'id, name, on_date, yearly, remind, lead_days, contact_id, rule';

export async function mySpecialDates(): Promise<SpecialDate[]> {
  const { data, error } = await supabase.from('special_dates').select(cols).order('on_date');
  if (error) throw error;
  return (data ?? []) as SpecialDate[];
}

export async function saveSpecialDate(d: Omit<SpecialDate, 'id'> & { id?: string }) {
  const row: Record<string, unknown> = { name: d.name.trim(), on_date: d.on_date, yearly: d.yearly, remind: d.remind, lead_days: d.lead_days, contact_id: d.contact_id };
  if (d.rule !== undefined) row.rule = d.rule;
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
export function nextOccurrence(d: Pick<SpecialDate, 'on_date' | 'yearly' | 'rule'>): { next: string; days: number } {
  const today = todayIso();
  let next = d.on_date;
  const fromRule = d.rule ? nextRuleDate(d.rule) : null;
  if (fromRule) {
    next = fromRule;
  } else if (d.yearly) {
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
