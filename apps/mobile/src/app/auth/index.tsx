import Ionicons from '@expo/vector-icons/Ionicons';
import * as AppleAuthentication from 'expo-apple-authentication';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Button, Chip, Input, Screen, Text } from '@/components/ui';
import { type OtpChannel, useAuth } from '@/lib/auth';
import { isValidKgPhone, normalizeKgPhone } from '@/lib/format';
import { colors, space } from '@/theme/tokens';

export default function SignInScreen() {
  const { sendPhoneCode, signInWithGoogle, signInWithApple } = useAuth();
  const [phone, setPhone] = useState('+996 ');
  const [channel, setChannel] = useState<OtpChannel>('whatsapp');
  const [busy, setBusy] = useState<null | 'phone' | 'google' | 'apple'>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(kind: 'phone' | 'google' | 'apple', fn: () => Promise<void>) {
    setError(null);
    setBusy(kind);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не получилось, попробуйте ещё раз');
    } finally {
      setBusy(null);
    }
  }

  const onPhone = () =>
    run('phone', async () => {
      if (!isValidKgPhone(phone)) throw new Error('Введите номер в формате +996 XXX XXX XXX');
      const normalized = normalizeKgPhone(phone);
      await sendPhoneCode(normalized, channel);
      router.push({ pathname: '/auth/verify', params: { phone: normalized, channel } });
    });

  const done = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <Screen scroll edges={['top', 'bottom']}>
      <View style={styles.close}>
        <Button title="Закрыть" variant="ghost" onPress={done} />
      </View>
      <Text variant="display">Войдите{'\n'}в Reflora</Text>
      <Text tone="muted" style={styles.lead}>
        Сохраняйте избранное, совершайте покупки и продавайте букеты.
      </Text>

      <View style={styles.block}>
        <Input
          label="Номер телефона"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          placeholder="+996 700 123 456"
        />
        <View style={styles.row}>
          <Text variant="label" tone="muted">
            Код придёт в
          </Text>
          <Chip label="WhatsApp" selected={channel === 'whatsapp'} onPress={() => setChannel('whatsapp')} />
          <Chip label="SMS" selected={channel === 'sms'} onPress={() => setChannel('sms')} />
        </View>
        <Button title="Получить код" onPress={onPhone} loading={busy === 'phone'} />
      </View>

      <View style={styles.divider}>
        <View style={styles.line} />
        <Text variant="caption" tone="faint">
          или
        </Text>
        <View style={styles.line} />
      </View>

      <View style={styles.block}>
        {Platform.OS === 'ios' ? (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
            buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
            cornerRadius={26}
            style={styles.apple}
            onPress={() => run('apple', async () => { await signInWithApple(); done(); })}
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
        <Button
          title="Войти с Google"
          variant="secondary"
          icon={<Ionicons name="logo-google" size={18} color={colors.text} />}
          loading={busy === 'google'}
          onPress={() => run('google', async () => { await signInWithGoogle(); if (Platform.OS !== 'web') done(); })}
        />
      </View>

      {error ? (
        <Text tone="danger" style={styles.error}>
          {error}
        </Text>
      ) : null}

      <Text variant="caption" tone="faint" style={styles.legal}>
        Продолжая, вы соглашаетесь с пользовательским соглашением и политикой конфиденциальности.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  close: { alignItems: 'flex-end', marginBottom: space.lg },
  lead: { marginTop: space.md, marginBottom: space.xxl },
  block: { gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  divider: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginVertical: space.xl },
  line: { flex: 1, height: 1, backgroundColor: colors.border },
  apple: { height: 52, width: '100%' },
  error: { marginTop: space.lg },
  legal: { marginTop: space.xxl, textAlign: 'center' },
});
