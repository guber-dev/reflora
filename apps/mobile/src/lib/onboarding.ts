// Welcome slides (shown once per device) and the profile questionnaire after sign-in.
import AsyncStorage from '@react-native-async-storage/async-storage';

import { supabase } from './supabase';
import { t } from './i18n';

const WELCOME_KEY = 'reflora.welcomeSeen';

export async function welcomeSeen() {
  try {
    return (await AsyncStorage.getItem(WELCOME_KEY)) === '1';
  } catch {
    return true; // storage unavailable: don't nag on every visit
  }
}

export async function markWelcomeSeen() {
  try {
    await AsyncStorage.setItem(WELCOME_KEY, '1');
  } catch {}
}

export type Gender = 'female' | 'male' | 'other';

export type SavedAddress = { id: string; label: string; address_line: string; comment: string | null };
export type DraftAddress = { key: string; id?: string; label: string; address_line: string; comment: string };

export async function saveOnboarding(input: {
  gender: Gender | null;
  birthDate: string | null; // YYYY-MM-DD
  tagIds: string[];
  status: 'completed' | 'skipped';
}) {
  const { error } = await supabase.rpc('save_onboarding', {
    p_gender: input.gender,
    p_birth_date: input.birthDate,
    p_tags: input.tagIds,
    p_status: input.status,
  });
  if (error) throw error;
}

export async function myOnboardingTags(): Promise<string[]> {
  const { data } = await supabase.rpc('my_onboarding_tags');
  return (data as string[] | null) ?? [];
}

export async function mySavedAddresses(): Promise<SavedAddress[]> {
  const { data } = await supabase
    .from('addresses')
    .select('id, label, address_line, comment')
    .is('deleted_at', null)
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: true });
  return (data ?? []) as SavedAddress[];
}

/** Brings the saved addresses in line with the edited list: adds new, updates changed, hides removed. */
export async function syncAddresses(before: SavedAddress[], after: DraftAddress[]) {
  const { data: u } = await supabase.auth.getUser();
  const userId = u.user!.id;
  const keep = new Set(after.filter((a) => a.id).map((a) => a.id));
  const removed = before.filter((b) => !keep.has(b.id));
  if (removed.length) {
    const { error } = await supabase
      .from('addresses')
      .update({ deleted_at: new Date().toISOString(), is_default: false })
      .in('id', removed.map((r) => r.id));
    if (error) throw error;
  }
  for (const [i, a] of after.entries()) {
    const row = { label: a.label.trim() || t('Адрес'), address_line: a.address_line.trim(), comment: a.comment.trim() || null, is_default: i === 0 };
    if (a.id) {
      const { error } = await supabase.from('addresses').update(row).eq('id', a.id);
      if (error) throw error;
    } else {
      const { error } = await supabase.from('addresses').insert({ ...row, user_id: userId });
      if (error) throw error;
    }
  }
}

/** "31.12.1995" -> "1995-12-31", or null when the date is incomplete or impossible. */
export function parseBirthDate(day: string, month: string, year: string): string | null {
  const d = Number(day);
  const m = Number(month);
  const y = Number(year);
  if (!d || !m || !y || year.length !== 4) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  const now = new Date();
  if (y < 1900 || date > now) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// Styles picked in «Что тебе нравится?» (welcome step 2). Kept on the device; the feed reads them.
const STYLES_KEY = 'reflora.styles';
export const FLOWER_STYLES = [
  { name: 'Нежные', sub: 'Светлые и пастельные', image: require('@/assets/images/onboarding/0.webp') },
  { name: 'Яркие', sub: 'Сочные и контрастные', image: require('@/assets/images/onboarding/16.webp') },
  { name: 'Полевые', sub: 'Естественные и лёгкие', image: require('@/assets/images/onboarding/5.webp') },
  { name: 'Авторские', sub: 'Миксы и композиции', image: require('@/assets/images/onboarding/18.webp') },
  { name: 'Сладости', sub: 'Ягоды и десерты', image: require('@/assets/images/onboarding/9.webp') },
  { name: 'Подарки', sub: 'Наборы и игрушки', image: require('@/assets/images/onboarding/11.webp') },
] as const;

export async function myStylePrefs(): Promise<string[]> {
  try {
    const v = JSON.parse((await AsyncStorage.getItem(STYLES_KEY)) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function saveStylePrefs(names: string[]) {
  try {
    await AsyncStorage.setItem(STYLES_KEY, JSON.stringify(names));
  } catch {}
}
