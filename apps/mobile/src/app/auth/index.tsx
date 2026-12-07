import Ionicons from '@expo/vector-icons/Ionicons';
import * as AppleAuthentication from 'expo-apple-authentication';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Button, Screen, Text } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { TelegramLoginWidget, telegramWidgetAvailable } from '@/components/telegram-login-widget';
import { isTelegram } from '@/lib/telegram';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/theme';

export default function SignInScreen() {
  const colors = useColors();
  const { signInWithGoogle, signInWithApple, signInWithTelegram, signInWithTelegramWidget } = useAuth();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const partner = typeof next === 'string' && next.startsWith('/partner');
  const [busy, setBusy] = useState<null | 'google' | 'apple' | 'telegram'>(null);
  // Google and Apple refuse to sign in inside Telegram's built-in browser, so there only Telegram is offered.
  const inTelegram = isTelegram();
  const [error, setError] = useState<string | null>(null);

  const done = () => (router.canGoBack() ? router.back() : router.replace('/'));

  async function run(kind: 'google' | 'apple' | 'telegram', fn: () => Promise<void>) {
    setError(null);
    setBusy(kind);
    try {
      await fn();
      // On web OAuth redirects away; the session is picked up on return. Telegram sign-in stays on the page.
      if (Platform.OS !== 'web' || kind === 'telegram') done();
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      if (!/cancel/i.test(msg)) setError('Не получилось войти, попробуйте ещё раз');
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen scroll edges={['top', 'bottom']}>
      <View style={styles.close}>
        <Button title="Закрыть" variant="ghost" onPress={done} />
      </View>
      <Text variant="display">{partner ? 'Войдите в\nFlava Partner' : 'Войдите\nв Flava'}</Text>
      <Text tone="muted" style={styles.lead}>
        {partner
          ? 'Кабинет магазина: товары, продажи и оплата по вашему QR. Комиссия 0%.'
          : 'Сохраняйте избранное, покупайте букеты и получайте баллы.'}
      </Text>

      <View style={styles.block}>
        {inTelegram ? (
          <Button
            title="Войти через Telegram"
            icon={<Ionicons name="paper-plane" size={18} color={colors.accentText} />}
            loading={busy === 'telegram'}
            onPress={() => run('telegram', signInWithTelegram)}
          />
        ) : Platform.OS === 'ios' ? (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
            buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
            cornerRadius={26}
            style={styles.apple}
            onPress={() => run('apple', signInWithApple)}
          />
        ) : (
          <Button
            title="Войти с Apple"
            variant="light"
            icon={<Ionicons name="logo-apple" size={18} color={colors.paperText} />}
            loading={busy === 'apple'}
            onPress={() => run('apple', signInWithApple)}
          />
        )}
        {!inTelegram && telegramWidgetAvailable() ? (
          <TelegramLoginWidget
            onAuth={(u) => {
              setError(null);
              signInWithTelegramWidget(u).then(done, () => setError('Не получилось войти через Telegram, попробуйте ещё раз'));
            }}
          />
        ) : null}
        {inTelegram ? null : (
          <Button
            title="Войти с Google"
            variant="secondary"
            icon={<Ionicons name="logo-google" size={18} color={colors.text} />}
            loading={busy === 'google'}
            onPress={() => run('google', signInWithGoogle)}
          />
        )}
      </View>

      {error ? (
        <Text tone="danger" style={styles.error}>
          {error}
        </Text>
      ) : null}

      <Text variant="caption" tone="faint" style={styles.legal}>
        Продолжая, вы соглашаетесь с{' '}
        <Text variant="caption" tone="muted" onPress={() => router.push('/legal/privacy')} style={styles.link}>
          политикой конфиденциальности
        </Text>
        .
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  close: { alignItems: 'flex-end', marginBottom: space.lg },
  lead: { marginTop: space.md, marginBottom: space.xxl },
  block: { gap: space.md },
  apple: { height: 52, width: '100%' },
  error: { marginTop: space.lg },
  legal: { marginTop: space.xxl, textAlign: 'center' },
  link: { textDecorationLine: 'underline' },
});
