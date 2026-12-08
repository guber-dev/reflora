import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, View } from 'react-native';

import { AdminShell, useAdminStyles } from '@/components/admin/shell';
import { type AdminShopRow, adminAllShops } from '@/lib/admin';
import { Button, Chip, Input, Text } from '@/components/ui';
import { VerifiedBadge } from '@/components/verified-badge';
import { type AdminVerification, adminShopVerifications, approveShop, instagramUrl, rejectShop, revokeShop } from '@/lib/shop';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/theme';

type Filter = 'pending' | 'verified' | 'all' | 'registry';
const filters: { key: Filter; label: string }[] = [
  { key: 'pending', label: 'Ждут проверки' },
  { key: 'verified', label: 'С галочкой' },
  { key: 'all', label: 'Все заявки' },
  { key: 'registry', label: 'Все магазины' },
];
const statusLabel: Record<string, string> = { pending: 'ждёт проверки', approved: 'одобрена', rejected: 'отклонена', cancelled: 'отменена' };

export default function AdminShops() {
  const adminStyles = useAdminStyles();
  const colors = useColors();
  const [filter, setFilter] = useState<Filter>('pending');
  const [items, setItems] = useState<AdminVerification[] | null>(null);
  const [reason, setReason] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [shops, setShops] = useState<AdminShopRow[] | null>(null);

  const load = useCallback(() => {
    setItems(null);
    setShops(null);
    if (filter === 'registry') {
      adminAllShops().then(setShops).catch(() => setShops([]));
      return;
    }
    adminShopVerifications(filter).then(setItems).catch(() => setItems([]));
  }, [filter]);
  useEffect(load, [load]);

  async function run(id: string, fn: () => Promise<void>) {
    setBusy(id);
    setError(null);
    try {
      await fn();
      load();
    } catch {
      setError('Не получилось. Обновите страницу и попробуйте ещё раз.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <AdminShell title="Магазины и галочки">
      <View style={[adminStyles.row, { marginBottom: space.lg }]}>
        {filters.map((f) => (
          <Chip key={f.key} label={f.label} selected={filter === f.key} onPress={() => setFilter(f.key)} />
        ))}
      </View>
      <Text tone="muted" style={{ marginBottom: space.lg }}>
        Перед одобрением проверьте магазин: позвоните по телефону, найдите его в Instagram или 2ГИС, при наличии сверьте ИНН на salyk.kg.
      </Text>
      {error ? <Text tone="danger">{error}</Text> : null}
      {filter === 'registry' ? (
        shops === null ? (
          <ActivityIndicator color={colors.accent} />
        ) : shops.length === 0 ? (
          <Text tone="muted">Магазинов пока нет.</Text>
        ) : (
          <View style={{ gap: space.md }}>
            <Text tone="muted">Всего магазинов: {shops.length}</Text>
            {shops.map((s) => {
              const ig = instagramUrl(s.instagram);
              return (
                <View key={s.id} style={adminStyles.card}>
                  <View style={[adminStyles.row, { gap: space.xs }]}>
                    <Text variant="heading">{s.name}</Text>
                    {s.verified_at ? <VerifiedBadge size={18} /> : null}
                  </View>
                  <Text variant="caption" tone="faint">
                    Зарегистрирован {new Date(s.created_at).toLocaleDateString('ru-RU')} · {s.verified_at ? 'с галочкой' : 'без галочки'}
                    {s.status === 'blocked' ? ' · заблокирован' : ''} · тариф: {s.plan ?? 'бесплатный'} · букетов: {s.listings_active} в ленте / {s.listings_total} всего
                  </Text>
                  {s.address ? <Text>Адрес: {s.address}</Text> : null}
                  {s.phone ? (
                    <Pressable onPress={() => Linking.openURL(`tel:${s.phone!.replace(/[^\d+]/g, '')}`)}>
                      <Text tone="accent">Телефон: {s.phone}</Text>
                    </Pressable>
                  ) : null}
                  {s.contact_whatsapp ? <Text>WhatsApp: {s.contact_whatsapp}</Text> : null}
                  {s.contact_telegram ? <Text>Telegram: {s.contact_telegram}</Text> : null}
                  {ig ? (
                    <Pressable onPress={() => Linking.openURL(ig)}>
                      <Text tone="accent">Instagram: @{s.instagram}</Text>
                    </Pressable>
                  ) : null}
                  <View style={adminStyles.row}>
                    <Button title="Страница магазина" variant="ghost" onPress={() => router.push({ pathname: '/seller/[id]', params: { id: s.id } })} />
                  </View>
                </View>
              );
            })}
          </View>
        )
      ) : items === null ? (
        <ActivityIndicator color={colors.accent} />
      ) : items.length === 0 ? (
        <Text tone="muted">{filter === 'pending' ? 'Новых заявок нет.' : 'Пока пусто.'}</Text>
      ) : (
        <View style={{ gap: space.md }}>
          {items.map((r) => {
            const ig = instagramUrl(r.instagram);
            return (
              <View key={r.id} style={adminStyles.card}>
                <View style={[adminStyles.row, { gap: space.xs }]}>
                  <Text variant="heading">{r.shop_name}</Text>
                  {r.seller_verified_at ? <VerifiedBadge size={18} /> : null}
                </View>
                <Text variant="caption" tone="faint">
                  Заявка {statusLabel[r.status] ?? r.status} · {new Date(r.created_at).toLocaleString('ru-RU')} · сейчас в профиле: {r.seller_name} (
                  {r.seller_type === 'shop' ? 'магазин' : 'частное лицо'}) · букетов в ленте: {r.listings_active}
                </Text>
                <Text>Адрес: {r.address}</Text>
                <Pressable onPress={() => Linking.openURL(`tel:${r.phone.replace(/[^\d+]/g, '')}`)}>
                  <Text tone="accent">Телефон: {r.phone}</Text>
                </Pressable>
                {ig ? (
                  <Pressable onPress={() => Linking.openURL(ig)}>
                    <Text tone="accent">Instagram: @{r.instagram}</Text>
                  </Pressable>
                ) : null}
                {r.legal_name || r.registration_number ? (
                  <Text tone="muted">{[r.legal_name, r.registration_number ? `ИНН ${r.registration_number}` : null].filter(Boolean).join(' · ')}</Text>
                ) : null}
                {r.comment ? <Text tone="muted">«{r.comment}»</Text> : null}
                {r.status === 'rejected' && r.rejection_reason ? <Text tone="danger">Причина отказа: {r.rejection_reason}</Text> : null}

                <View style={adminStyles.row}>
                  {r.status === 'pending' ? (
                    <>
                      <Button title="Дать галочку" loading={busy === r.id} onPress={() => run(r.id, () => approveShop(r.id))} />
                      <View style={{ flex: 1, minWidth: 220 }}>
                        <Input
                          value={reason[r.id] ?? ''}
                          onChangeText={(t) => setReason((x) => ({ ...x, [r.id]: t }))}
                          placeholder="Причина отказа (увидит продавец)"
                        />
                      </View>
                      <Button title="Отклонить" variant="secondary" onPress={() => run(r.id, () => rejectShop(r.id, reason[r.id] ?? ''))} />
                    </>
                  ) : null}
                  {r.status === 'approved' && r.seller_verified_at ? (
                    <Button title="Снять галочку" variant="secondary" loading={busy === r.id} onPress={() => run(r.id, () => revokeShop(r.seller_id))} />
                  ) : null}
                  <Button title="Страница магазина" variant="ghost" onPress={() => router.push({ pathname: '/seller/[id]', params: { id: r.seller_id } })} />
                </View>
              </View>
            );
          })}
        </View>
      )}
    </AdminShell>
  );
}
