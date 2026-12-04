// Connects the app to Telegram when it runs as a Mini App: full height, Telegram's back button,
// header/background colours from our theme, and opening the place a t.me/...?startapp= link points to.
import { router, usePathname } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { isTelegram, startParamPath, telegramStartParam, type TelegramWebApp, telegramWebApp } from '@/lib/telegram';
import { useColors } from '@/theme/theme';

// Tab screens are top-level: Telegram shows "Close" there instead of "Back".
const TAB_ROOTS = new Set(['/', '/catalog', '/orders', '/profile', '/sell', '/sales', '/stats']);

const START_HANDLED_KEY = 'flava.tgStartHandled';

export function TelegramBridge() {
  return isTelegram() ? <Bridge /> : null;
}

function Bridge() {
  const colors = useColors();
  const pathname = usePathname();
  const [app, setApp] = useState<TelegramWebApp | null>(null);
  const opened = useRef(false);

  useEffect(() => {
    telegramWebApp().then((a) => {
      if (!a) return;
      a.ready();
      a.expand();
      // Vertical swipes would otherwise close the mini app mid-swipe in the feed.
      if (a.isVersionAtLeast('7.7')) a.disableVerticalSwipes?.();
      setApp(a);
    });
  }, []);

  // A shared link opens the mini app at the bouquet, shop or invite it points to (once, not again on reload).
  useEffect(() => {
    if (!app || opened.current) return;
    opened.current = true;
    const path = startParamPath(telegramStartParam());
    if (!path || sessionStorage.getItem(START_HANDLED_KEY)) return;
    sessionStorage.setItem(START_HANDLED_KEY, '1');
    router.push(path as never);
  }, [app]);

  useEffect(() => {
    if (!app) return;
    app.setHeaderColor(colors.bg);
    app.setBackgroundColor(colors.bg);
    if (app.isVersionAtLeast('7.10')) app.setBottomBarColor?.(colors.bg);
  }, [app, colors.bg]);

  useEffect(() => {
    if (!app) return;
    const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
    if (router.canGoBack() || !TAB_ROOTS.has(pathname)) app.BackButton.show();
    else app.BackButton.hide();
    app.BackButton.onClick(back);
    return () => app.BackButton.offClick(back);
  }, [app, pathname]);

  return null;
}
