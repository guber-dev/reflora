// Merging a Telegram account into a Google/Apple account: everything moves to the Google/Apple account,
// and signing in through Telegram opens it from then on (supabase/migrations/20261205120000_merge_accounts.sql).
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AdminShell, useAdminStyles } from '@/components/admin/shell';
import { Button, Input, Text } from '@/components/ui';
import { mergeAccounts, type MergePreview, type MergeSide, previewMerge } from '@/lib/admin';
import { formatPoints } from '@/lib/format';
import { space } from '@/theme/tokens';

function Side({ title, side, extra }: { title: string; side: MergeSide; extra: string }) {
  const adminStyles = useAdminStyles();
  return (
    <View style={[adminStyles.card, styles.side]}>
      <Text variant="label" tone="muted">{title}</Text>
      <Text variant="heading">{side.name || 'Без имени'}</Text>
      <Text variant="caption" tone="faint">{extra}</Text>
      <Text>Магазин: {side.shop ?? 'нет'}{side.shop ? ` · букетов ${side.listings}` : ''}</Text>
      <Text>Заказов {side.orders} · избранное {side.favorites} · адресов {side.addresses}</Text>
      <Text>Баллы: {formatPoints(side.points)}</Text>
    </View>
  );
}

export default function AdminAccounts() {
  const [telegram, setTelegram] = useState('');
  const [email, setEmail] = useState('');
  const [preview, setPreview] = useState<MergePreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function find() {
    setError(null);
    setDone(null);
    setPreview(null);
    setBusy(true);
    try {
      setPreview(await previewMerge(telegram, email));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function merge() {
    if (!preview) return;
    setError(null);
    setBusy(true);
    try {
      await mergeAccounts(preview.from.id, preview.to.id);
      setDone(`Готово. Вход через Telegram${preview.telegram_username ? ` @${preview.telegram_username}` : ''} теперь открывает аккаунт ${preview.to_email}.`);
      setPreview(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminShell title="Объединение аккаунтов">
      <View style={{ gap: space.md, maxWidth: 720 }}>
        <Text tone="muted">
          Если человек заходил и через Telegram, и через Google или Apple, перенесите всё из Telegram-аккаунта в аккаунт
          Google/Apple: магазин, букеты, заказы, избранное, адреса и баллы. После этого вход через Telegram открывает
          аккаунт Google/Apple. Отменить объединение нельзя.
        </Text>
        <Input label="Telegram: @ник или числовой id" value={telegram} onChangeText={setTelegram} autoCapitalize="none" />
        <Input label="Почта аккаунта Google или Apple" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
        <View style={styles.row}>
          <Button title="Найти аккаунты" variant="secondary" loading={busy && !preview} onPress={find} />
        </View>
        {error ? <Text tone="danger">{error}</Text> : null}
        {done ? <Text tone="accent">{done}</Text> : null}
        {preview ? (
          <>
            <View style={styles.row}>
              <Side
                title="Из (Telegram)"
                side={preview.from}
                extra={`${preview.telegram_username ? `@${preview.telegram_username} · ` : ''}id ${preview.telegram_id}`}
              />
              <Side title="В (Google/Apple)" side={preview.to} extra={preview.to_email} />
            </View>
            {preview.conflict ? (
              <Text tone="danger">Магазин есть в обоих аккаунтах. Объединить нельзя, сначала удалите лишний магазин.</Text>
            ) : (
              <View style={styles.row}>
                <Button title="Объединить" loading={busy} onPress={merge} />
              </View>
            )}
          </>
        ) : null}
      </View>
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md, flexWrap: 'wrap' },
  side: { flex: 1, minWidth: 260, gap: space.xs },
});
