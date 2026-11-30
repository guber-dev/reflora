import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Input, Screen, Text } from '@/components/ui';
import { type OtpChannel, useAuth } from '@/lib/auth';
import { space } from '@/theme/tokens';

export default function VerifyScreen() {
  const { phone, channel } = useLocalSearchParams<{ phone: string; channel: OtpChannel }>();
  const { verifyPhoneCode, sendPhoneCode } = useAuth();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resent, setResent] = useState(false);

  async function onVerify() {
    setError(null);
    setBusy(true);
    try {
      await verifyPhoneCode(phone, code.trim());
      router.dismissAll();
      router.replace('/');
    } catch {
      setError('Неверный или устаревший код');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Button title="Назад" variant="ghost" onPress={() => router.back()} />
      </View>
      <Text variant="title">Введите код</Text>
      <Text tone="muted" style={styles.lead}>
        Мы отправили 6-значный код {channel === 'whatsapp' ? 'в WhatsApp' : 'по SMS'} на номер {phone}.
      </Text>
      <Input
        value={code}
        onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        placeholder="000000"
        error={error ?? undefined}
        style={styles.code}
        autoFocus
      />
      <View style={styles.actions}>
        <Button title="Войти" onPress={onVerify} loading={busy} disabled={code.length !== 6} />
        <Button
          title={resent ? 'Код отправлен ещё раз' : 'Отправить код ещё раз'}
          variant="ghost"
          disabled={resent}
          onPress={async () => {
            await sendPhoneCode(phone, channel ?? 'sms').catch(() => undefined);
            setResent(true);
          }}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { alignItems: 'flex-start', marginBottom: space.lg },
  lead: { marginTop: space.md, marginBottom: space.xl },
  code: { fontSize: 28, letterSpacing: 8, textAlign: 'center' },
  actions: { marginTop: space.xl, gap: space.sm },
});
