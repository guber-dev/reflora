import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { AddressRequests } from '@/components/admin/address-requests';
import { AdminShell, useAdminStyles } from '@/components/admin/shell';
import { Button, Chip, Input, Text } from '@/components/ui';
import { type AdminOrder, adminOrders, advanceOrder, confirmPayment, rejectPayment } from '@/lib/admin';
import { formatMoney } from '@/lib/format';
import { statusLabel, type OrderStatus } from '@/lib/orders';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/theme';

type Filter = 'check' | 'active' | 'all' | 'address';

function nextSteps(o: AdminOrder): { to: string; label: string }[] {
  switch (o.status) {
    case 'paid':
      return [{ to: 'accepted', label: 'Продавец принял' }];
    case 'accepted':
      return o.delivery_type === 'pickup' ? [{ to: 'ready_for_pickup', label: 'Готов к самовывозу' }] : [{ to: 'in_delivery', label: 'Передан в доставку' }];
    case 'in_delivery':
    case 'ready_for_pickup':
      return [{ to: 'completed', label: 'Получен' }];
    default:
      return [];
  }
}

export default function AdminOrders() {
  const adminStyles = useAdminStyles();
  const colors = useColors();
  const [filter, setFilter] = useState<Filter>('check');
  const [items, setItems] = useState<AdminOrder[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (filter === 'address') return; // its own list and data
    setItems(null);
    adminOrders(filter).then(setItems).catch(() => setItems([]));
  }, [filter]);
  useEffect(load, [load]);

  async function act(id: string, fn: () => Promise<void>) {
    setError(null);
    setBusy(id);
    try {
      await fn();
      setRejecting(null);
      setNote('');
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ошибка');
    } finally {
      setBusy(null);
    }
  }

  return (
    <AdminShell
      title="Заказы и оплаты"
      actions={
        <View style={adminStyles.row}>
          <Chip label="Проверить оплату" selected={filter === 'check'} onPress={() => setFilter('check')} />
          <Chip label="В работе" selected={filter === 'active'} onPress={() => setFilter('active')} />
          <Chip label="Все" selected={filter === 'all'} onPress={() => setFilter('all')} />
          <Chip label="Адреса для магазинов" selected={filter === 'address'} onPress={() => setFilter('address')} />
        </View>
      }>
      {error ? <Text tone="danger" style={{ marginBottom: space.md }}>{error}</Text> : null}
      {filter === 'address' ? (
        <AddressRequests />
      ) : items === null ? (
        <ActivityIndicator color={colors.accent} />
      ) : items.length === 0 ? (
        <Text tone="muted">Здесь пусто.</Text>
      ) : (
        <View style={{ gap: space.sm }}>
          {items.map((o) => {
            const pay = o.payments[o.payments.length - 1];
            return (
              <View key={o.id} style={adminStyles.card}>
                <View style={styles.head}>
                  <Text variant="heading">№{o.number} · {o.listing?.title ?? '—'}</Text>
                  <Text variant="heading">{formatMoney(o.total_minor)}</Text>
                </View>
                <Text tone="muted">
                  {statusLabel[o.status as OrderStatus] ?? o.status} · {o.delivery_type === 'pickup' ? 'самовывоз' : 'доставка'} · продавец: {o.seller?.name ?? '—'}
                </Text>
                <Text variant="caption" tone="faint">
                  {new Date(o.created_at).toLocaleString('ru-RU')}
                  {pay?.account ? ` · реквизиты: ${pay.account.label}` : ''}
                  {pay?.claimed_at ? ` · «оплатил» в ${new Date(pay.claimed_at).toLocaleTimeString('ru-RU')}` : ''}
                </Text>
                <View style={adminStyles.row}>
                  {o.status === 'awaiting_confirmation' || o.status === 'created' ? (
                    <>
                      <Button title="Деньги пришли" loading={busy === o.id} onPress={() => act(o.id, () => confirmPayment(o.id))} />
                      <Button title="Не пришли" variant="secondary" onPress={() => setRejecting(rejecting === o.id ? null : o.id)} />
                    </>
                  ) : null}
                  {nextSteps(o).map((s) => (
                    <Button key={s.to} title={s.label} variant="secondary" loading={busy === o.id} onPress={() => act(o.id, () => advanceOrder(o.id, s.to))} />
                  ))}
                </View>
                {rejecting === o.id ? (
                  <View style={adminStyles.row}>
                    <View style={{ flex: 1, minWidth: 240 }}>
                      <Input value={note} onChangeText={setNote} placeholder="Причина: перевод не найден" />
                    </View>
                    <Button title="Отклонить оплату" variant="secondary" onPress={() => act(o.id, () => rejectPayment(o.id, note || 'Перевод не найден'))} />
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      )}
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md, flexWrap: 'wrap' },
});
