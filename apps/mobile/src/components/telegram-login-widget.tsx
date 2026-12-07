import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';

export const TELEGRAM_BOT = 'app_flava_bot';

/** True on the shop cabinet's own domain, where the bot's login domain is set in BotFather. */
export function telegramWidgetAvailable(): boolean {
  return Platform.OS === 'web' && typeof window !== 'undefined' && window.location.hostname === 'partner.flava.world';
}

/** Telegram Login Widget button (web only). Calls onAuth with the signed user payload. */
export function TelegramLoginWidget({ onAuth }: { onAuth: (user: Record<string, string | number>) => void }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const cb = useRef(onAuth);
  cb.current = onAuth;

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    if (!host) return;
    (window as unknown as Record<string, unknown>).onFlavaTelegramAuth = (u: Record<string, string | number>) => cb.current(u);
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://telegram.org/js/telegram-widget.js?22';
    script.setAttribute('data-telegram-login', TELEGRAM_BOT);
    script.setAttribute('data-size', 'large');
    script.setAttribute('data-radius', '26');
    script.setAttribute('data-userpic', 'false');
    script.setAttribute('data-request-access', 'write');
    script.setAttribute('data-onauth', 'onFlavaTelegramAuth(user)');
    host.appendChild(script);
    return () => {
      host.innerHTML = '';
    };
  }, [host]);

  return <View ref={(n) => setHost(n as unknown as HTMLElement | null)} style={{ alignItems: 'center', minHeight: 44 }} />;
}
