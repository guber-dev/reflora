import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { AdminShell, useAdminStyles } from '@/components/admin/shell';
import { Button, Input, Text } from '@/components/ui';
import { addPaymentAccount, type PaymentAccount, paymentAccounts, setAccountActive } from '@/lib/admin';
import { qrUrl } from '@/lib/orders';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

export default function AdminPayments() {
  const adminStyles = useAdminStyles();
  const colors = useColors();
  const styles = useStyles();
  const [items, setItems] = useState<PaymentAccount[] | null>(null);
  const [label, setLabel] = useState('');
  const [bank, setBank] = useState('');
  const [holder, setHolder] = useState('');
  const [file, setFile] = useState<{ uri: string; mime?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    paymentAccounts().then(setItems).catch(() => setItems([]));
  }, []);
  useEffect(load, [load]);

  async function pick() {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (!r.canceled) setFile({ uri: r.assets[0].uri, mime: r.assets[0].mimeType });
  }

  async function add() {
    setError(null);
    if (!label.trim() || !file) return setError('Нужны название и картинка QR');
    setBusy(true);
    try {
      await addPaymentAccount({ label: label.trim(), bank: bank.trim(), holder: holder.trim(), file });
      setLabel('');
      setBank('');
      setHolder('');
      setFile(null);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не получилось сохранить');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminShell title="QR-реквизиты">
      <Text tone="muted" style={{ marginBottom: space.lg }}>
        Покупателю показывается один из активных QR. Чередуем их, чтобы нагрузка на карты была равномерной.
      </Text>
      {items === null ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <View style={adminStyles.grid}>
          {items.map((a) => (
            <View key={a.id} style={[adminStyles.card, styles.acc, !a.is_active && { opacity: 0.5 }]}>
              <Image source={{ uri: qrUrl(a.qr_image_path) }} style={styles.qr} contentFit="contain" />
              <Text variant="heading">{a.label}</Text>
              <Text variant="caption" tone="muted">{[a.bank, a.holder_name].filter(Boolean).join(' · ') || '—'}</Text>
              <Button
                title={a.is_active ? 'Выключить' : 'Включить'}
                variant="secondary"
                onPress={async () => {
                  await setAccountActive(a.id, !a.is_active);
                  load();
                }}
              />
            </View>
          ))}
        </View>
      )}

      <Text variant="heading" style={adminStyles.section}>Добавить реквизиты</Text>
      <View style={[adminStyles.card, { maxWidth: 520 }]}>
        <Input label="Название (видно только вам)" value={label} onChangeText={setLabel} placeholder="Карта Айбека, MBank" />
        <Input label="Банк" value={bank} onChangeText={setBank} placeholder="MBank" />
        <Input label="Получатель (видит покупатель)" value={holder} onChangeText={setHolder} placeholder="Айбек А." />
        <Pressable onPress={pick} style={styles.pick}>
          {file ? <Image source={{ uri: file.uri }} style={styles.qr} contentFit="contain" /> : <Text tone="muted">Выбрать картинку QR</Text>}
        </Pressable>
        {error ? <Text tone="danger">{error}</Text> : null}
        <Button title="Сохранить" onPress={add} loading={busy} />
      </View>
    </AdminShell>
  );
}

const useStyles = makeStyles((colors) => ({
  acc: { width: 220 },
  qr: { width: '100%', aspectRatio: 1, borderRadius: radius.md, backgroundColor: '#fff' },
  pick: { borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, borderRadius: radius.md, padding: space.lg, alignItems: 'center' },
}));
