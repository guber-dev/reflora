// Interface language: Russian, Kyrgyz or English.
// Russian text is the key: `t('Мой вишлист')` shows the Russian text as is, or its translation from en.ts / ky.ts.
// A missing translation falls back to Russian, so a new string never shows up empty.
// Default: the system language (Telegram's in the mini app); Russian → Russian, Kyrgyz → Kyrgyz, anything else → English.
// The person can override it in Profile → «Язык» and, in Kyrgyzstan, on the first welcome screen.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getCalendars, getLocales } from 'expo-localization';
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState, Fragment } from 'react';
import { Platform } from 'react-native';

import { telegramLanguage } from '../telegram';
import { en, enPlurals } from './en';
import { ky } from './ky';

export type Lang = 'ru' | 'ky' | 'en';
export type LangPreference = 'system' | Lang;

/** `code`: the Latin short name shown instead of an icon (the owner's choice: KG, RU, EN). */
export const LANGS: { key: Lang; label: string; code: string }[] = [
  { key: 'ky', label: 'Кыргызча', code: 'KG' },
  { key: 'ru', label: 'Русский', code: 'RU' },
  { key: 'en', label: 'English', code: 'EN' },
];

export function langCode(l: Lang): string {
  return LANGS.find((x) => x.key === l)?.code ?? l.toUpperCase();
}

// The choice made in this session, so a read right after a change doesn't race the storage write.
let chosen: LangPreference | null = null;
// Where to go after the app is redrawn in a new language (the tree remounts, see I18nProvider).
let returnRoute: string | null = null;

/** Ask the app to open this route once it has been redrawn in the new language. */
export function returnAfterLanguageChange(route: string) {
  returnRoute = route;
}
/** The route asked for by returnAfterLanguageChange, once. */
export function consumeReturnRoute(): string | null {
  const r = returnRoute;
  returnRoute = null;
  return r;
}

const STORAGE_KEY = 'reflora.lang';
const dicts: Record<Lang, Record<string, string> | null> = { ru: null, ky, en };

function isPreference(v: unknown): v is LangPreference {
  return v === 'system' || v === 'ru' || v === 'ky' || v === 'en';
}

function toLang(code: string | null | undefined): Lang {
  const c = (code ?? '').toLowerCase().slice(0, 2);
  return c === 'ru' ? 'ru' : c === 'ky' ? 'ky' : 'en';
}

/** Language of the device (or of Telegram inside the mini app). */
export function systemLang(): Lang {
  const tg = telegramLanguage();
  if (tg) return toLang(tg);
  try {
    return toLang(getLocales()[0]?.languageCode);
  } catch {
    return 'ru';
  }
}

/** The person is most likely in Kyrgyzstan: region KG, Bishkek time zone or a Kyrgyz system language. */
export function likelyInKyrgyzstan(): boolean {
  try {
    const locale = getLocales()[0];
    if (locale?.regionCode === 'KG' || locale?.languageCode === 'ky') return true;
    const tz = getCalendars()[0]?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz === 'Asia/Bishkek';
  } catch {
    return false;
  }
}

let current: Lang = 'ru';

function interpolate(text: string, params?: Record<string, string | number>) {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

/**
 * Translate a Russian string into the current language. `{name}` placeholders are filled from params.
 * Components must call `useT()` (not this) so they re-render when the language changes; plain functions in lib/ may call it.
 */
export function t(ru: string, params?: Record<string, string | number>): string {
  const dict = dicts[current];
  return interpolate((dict && dict[ru]) || ru, params);
}

/** Russian plural: 1 желание, 2 желания, 5 желаний. */
export function pluralRu(n: number, one: string, few: string, many: string) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
}

/** The plural word for n in the current language (Russian forms are the key; Kyrgyz has one form). */
export function tn(n: number, one: string, few: string, many: string): string {
  if (current === 'ru') return pluralRu(n, one, few, many);
  if (current === 'en') {
    const forms = enPlurals[one];
    if (forms) return Math.abs(n) === 1 ? forms[0] : forms[1];
  }
  return t(one) !== one ? t(one) : pluralRu(n, one, few, many);
}

/** BCP-47 tag for Intl / toLocaleString. */
export function locale(): string {
  return current === 'en' ? 'en-GB' : current === 'ky' ? 'ky-KG' : 'ru-RU';
}

export function currentLang(): Lang {
  return current;
}

type I18nValue = {
  lang: Lang;
  preference: LangPreference;
  setPreference: (p: LangPreference) => void;
  t: typeof t;
  tn: typeof tn;
};

const I18nContext = createContext<I18nValue>({ lang: 'ru', preference: 'system', setPreference: () => undefined, t, tn });

function readWebPreference(): LangPreference | null {
  if (Platform.OS !== 'web') return null;
  try {
    const v = globalThis.localStorage?.getItem(STORAGE_KEY);
    return isPreference(v) ? v : 'system';
  } catch {
    return 'system';
  }
}

/** Saved choice, or null if the person never picked a language. */
export async function savedLangPreference(): Promise<LangPreference | null> {
  if (chosen) return chosen;
  try {
    const v = await AsyncStorage.getItem(STORAGE_KEY);
    return isPreference(v) ? v : null;
  } catch {
    return null;
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [preference, setPref] = useState<LangPreference | null>(readWebPreference);

  useEffect(() => {
    if (preference !== null) return;
    savedLangPreference().then((v) => setPref(v ?? 'system'));
  }, [preference]);

  const pref = preference ?? 'system';
  const lang: Lang = pref === 'system' ? systemLang() : pref;
  // Set before children render, so plain t() calls during this render already use the new language.
  current = lang;

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') document.documentElement.lang = lang;
  }, [lang]);

  const value = useMemo<I18nValue>(
    () => ({
      lang,
      preference: pref,
      setPreference: (p) => {
        chosen = p;
        setPref(p);
        AsyncStorage.setItem(STORAGE_KEY, p).catch(() => undefined);
      },
      // New function identities per language, so memoised components that depend on t re-render.
      t: (ru, params) => t(ru, params),
      tn: (n, one, few, many) => tn(n, one, few, many),
    }),
    [lang, pref],
  );

  if (preference === null) return null; // native reads the saved choice asynchronously; the splash stays up
  // key={lang}: the whole app is drawn again on a language change. The React Compiler memoises JSX, so text from
  // t() and from lib helpers (statusLabel, formatMoney, months) would otherwise stay in the old language.
  return (
    <I18nContext.Provider value={value}>
      <Fragment key={lang}>{children}</Fragment>
    </I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}

/** `const t = useT();` in a component: translates and re-renders on language change. */
export function useT() {
  return useContext(I18nContext).t;
}

/** A label map or list whose Russian string values are translated on every read (statusLabel[o.status], MONTHS[i]). */
export function translated<T extends object>(source: T): T {
  return new Proxy(source, {
    get(target, key, receiver) {
      const v = Reflect.get(target, key, receiver);
      return typeof v === 'string' ? t(v) : v;
    },
  });
}

/** An object whose string field is translated on every read (taxonomy names). */
export function translatedField<R extends object>(row: R, field: keyof R & string): R {
  return new Proxy(row, {
    get(o, k, rcv) {
      const v = Reflect.get(o, k, rcv);
      return k === field && typeof v === 'string' ? t(v) : v;
    },
  });
}

/** A list of rows whose `label` is translated on every read (LEADS). */
export function translatedRows<R extends { label: string }>(rows: R[]): R[] {
  return rows.map((r) => translatedField(r, 'label'));
}
