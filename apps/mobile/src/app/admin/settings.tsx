import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { AdminShell, useAdminStyles } from '@/components/admin/shell';
import { Button, Input, Text } from '@/components/ui';
import { currentSettings, saveSetting, type Setting } from '@/lib/admin';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/theme';

const editable: Record<string, string> = {
  'commission.default': 'Комиссия по умолчанию, %',
  'commission.shop': 'Комиссия для магазинов, %',
  'commission.private': 'Комиссия для частных продавцов, %',
  'referral.percent': 'Баллы за покупку приглашённого, %',
  'referral.pending_hours': 'Через сколько часов баллы доступны',
  'order.reserve_minutes': 'Бронь букета на оплату, минут',
  'feed.cheap_first_som': 'Сначала показывать букеты дешевле, сом (0 = выключить)',
  'payment.mode': 'Куда платит покупатель: platform или direct',
  'mechanics.referrals_enabled': 'Рефералы включены (true/false)',
  'mechanics.tasks_enabled': 'Задания включены (true/false)',
};

function parse(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

export default function AdminSettings() {
  const adminStyles = useAdminStyles();
  const colors = useColors();
  const [items, setItems] = useState<Setting[] | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    currentSettings()
      .then((s) => {
        setItems(s);
        setDraft(Object.fromEntries(s.map((x) => [x.key, typeof x.value === 'string' ? x.value : JSON.stringify(x.value)])));
      })
      .catch(() => setItems([]));
  }, []);
  useEffect(load, [load]);

  async function save(key: string) {
    setError(null);
    try {
      await saveSetting(key, parse(draft[key]));
      setSaved(key);
      load();
    } catch {
      setError('Не получилось сохранить: менять настройки могут только владелец и финансист.');
    }
  }

  return (
    <AdminShell title="Настройки">
      <Text tone="muted" style={{ marginBottom: space.lg }}>
        Изменения применяются к новым заказам. История всех значений сохраняется.
      </Text>
      {error ? <Text tone="danger">{error}</Text> : null}
      {items === null ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <View style={{ gap: space.sm, maxWidth: 640 }}>
          {items
            .filter((s) => editable[s.key])
            .map((s) => (
              <View key={s.key} style={[adminStyles.card, styles.row]}>
                <View style={{ flex: 1, minWidth: 220 }}>
                  <Text>{editable[s.key]}</Text>
                  <Text variant="caption" tone="faint">{s.key}</Text>
                </View>
                <View style={{ width: 140 }}>
                  <Input value={draft[s.key] ?? ''} onChangeText={(t) => setDraft((d) => ({ ...d, [s.key]: t }))} />
                </View>
                <Button title={saved === s.key ? 'Сохранено' : 'Сохранить'} variant="secondary" onPress={() => save(s.key)} />
              </View>
            ))}
        </View>
      )}
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, flexWrap: 'wrap' },
});
