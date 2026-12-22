// Telegram Mini App support. Only the web build runs inside Telegram; on iOS/Android everything here is a no-op.
// Docs: https://core.telegram.org/bots/webapps
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { config } from './config';

type Listener = () => void;

export type TelegramWebApp = {
  initData: string;
  version: string;
  platform: string;
  colorScheme: 'light' | 'dark';
  isVersionAtLeast: (v: string) => boolean;
  ready: () => void;
  expand: () => void;
  disableVerticalSwipes?: () => void;
  setHeaderColor: (color: string) => void;
  setBackgroundColor: (color: string) => void;
  setBottomBarColor?: (color: string) => void;
  openTelegramLink: (url: string) => void;
  openLink: (url: string) => void;
  onEvent: (event: string, cb: Listener) => void;
  offEvent: (event: string, cb: Listener) => void;
  BackButton: { show: () => void; hide: () => void; onClick: (cb: Listener) => void; offClick: (cb: Listener) => void };
};

const SDK_URL = 'https://telegram.org/js/telegram-web-app.js';
// The Telegram SDK keeps launch params under this sessionStorage key, so they survive reloads.
const SDK_PARAMS_KEY = '__telegram__initParams';

const isWeb = Platform.OS === 'web' && typeof window !== 'undefined';

/**
 * Launch params Telegram puts in the URL hash (#tgWebAppData=...&tgWebAppThemeParams=...).
 * Read once at startup, before the router touches the URL, and handed to the SDK via sessionStorage.
 */
const launch: Record<string, string> | null = (() => {
  if (!isWeb) return null;
  try {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    if (hash.get('tgWebAppData')) {
      const params: Record<string, string> = {};
      hash.forEach((v, k) => {
        if (k.startsWith('tgWebApp')) params[k] = v;
      });
      window.sessionStorage.setItem(SDK_PARAMS_KEY, JSON.stringify(params));
      return params;
    }
    const stored = JSON.parse(window.sessionStorage.getItem(SDK_PARAMS_KEY) ?? 'null');
    return stored?.tgWebAppData ? stored : null;
  } catch {
    return null;
  }
})();

/** True when the page was opened as a Telegram Mini App. */
export function isTelegram(): boolean {
  return launch !== null;
}

/** The signed init data string; the server verifies it (supabase/functions/telegram-auth). */
export function telegramInitData(): string | null {
  return launch?.tgWebAppData ?? null;
}

/** Telegram's interface language (`ru`, `en`, …) inside the mini app; null elsewhere. */
export function telegramLanguage(): string | null {
  const initData = telegramInitData();
  if (!initData) return null;
  try {
    const user = JSON.parse(new URLSearchParams(initData).get('user') ?? 'null') as { language_code?: string } | null;
    return user?.language_code ?? null;
  } catch {
    return null;
  }
}

/** `startapp` parameter of a t.me/<bot>/<app>?startapp=... link. */
export function telegramStartParam(): string | null {
  const initData = telegramInitData();
  return (initData && new URLSearchParams(initData).get('start_param')) || launch?.tgWebAppStartParam || null;
}

// start_param allows only [A-Za-z0-9_-]: s_<code> = shared link, i_<code> = invite, l_<uuid> = listing.
export function startParamPath(param: string | null): string | null {
  const m = param?.match(/^([sil])_([A-Za-z0-9-]{1,64})$/);
  if (!m) return null;
  return m[1] === 'l' ? `/listing/${m[2]}` : `/${m[1]}/${m[2]}`;
}

/** Link that opens the mini app at a given place, or null if the mini app URL is not configured. */
export function miniAppLink(param: string): string | null {
  if (!config.telegramAppUrl) return null;
  return `${config.telegramAppUrl}?startapp=${encodeURIComponent(param)}`;
}

function isDark(hex: string | undefined): boolean | null {
  const m = hex?.match(/^#?([0-9a-f]{6})$/i);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return Math.sqrt(0.299 * r * r + 0.587 * g * g + 0.114 * b * b) < 120;
}

/** Telegram's light/dark mode at launch, known before the SDK loads (no theme flash). */
function launchScheme(): 'light' | 'dark' | null {
  try {
    const theme = JSON.parse(launch?.tgWebAppThemeParams ?? 'null') as { bg_color?: string } | null;
    const dark = isDark(theme?.bg_color);
    return dark === null ? null : dark ? 'dark' : 'light';
  } catch {
    return null;
  }
}

let sdk: Promise<TelegramWebApp | null> | null = null;

/** Loads Telegram's SDK once (only inside Telegram). */
export function telegramWebApp(): Promise<TelegramWebApp | null> {
  if (!launch) return Promise.resolve(null);
  if (!sdk) {
    sdk = new Promise((resolve) => {
      const w = window as unknown as { Telegram?: { WebApp?: TelegramWebApp } };
      if (w.Telegram?.WebApp) return resolve(w.Telegram.WebApp);
      const script = document.createElement('script');
      script.src = SDK_URL;
      script.async = true;
      script.onload = () => resolve(w.Telegram?.WebApp ?? null);
      script.onerror = () => resolve(null);
      document.head.appendChild(script);
    });
  }
  return sdk;
}

/** Telegram's colour scheme inside the mini app (null elsewhere); follows theme changes in Telegram. */
export function useTelegramColorScheme(): 'light' | 'dark' | null {
  const [scheme, setScheme] = useState(launchScheme);
  useEffect(() => {
    if (!launch) return;
    let app: TelegramWebApp | null = null;
    const update = () => app && setScheme(app.colorScheme);
    telegramWebApp().then((a) => {
      app = a;
      if (!a) return;
      update();
      a.onEvent('themeChanged', update);
    });
    return () => app?.offEvent('themeChanged', update);
  }, []);
  return scheme;
}

/** Opens Telegram's "share to chat" picker. */
export async function shareInTelegram(url: string, text: string): Promise<boolean> {
  const app = await telegramWebApp();
  if (!app) return false;
  app.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`);
  return true;
}

/** Opens a page in the phone's normal browser (Google and Apple sign-in work there, not inside Telegram). */
export async function openInBrowser(url: string): Promise<boolean> {
  const app = await telegramWebApp();
  if (!app) return false;
  app.openLink(url);
  return true;
}
