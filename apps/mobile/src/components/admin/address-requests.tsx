import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { useAdminStyles } from '@/components/admin/shell';
import { Button, Text } from '@/components/ui';
import { type AddressRequest, addressRequests, closeAddressRequest, revealAddress, type RevealedAddress } from '@/lib/admin';
import { openContact, telegramUrl, whatsappUrl } from '@/lib/contact';
import { useColors } from '@/theme/theme';
import { space } from '@/theme/tokens';

/** Hidden wishlist addresses for shops without payment details: the shop names the number, the admin sends the address to it. */
export function AddressRequests() {
  const adminStyles = useAdminStyles();
  const colors = useColors();
  const [items, setItems] = useState<AddressRequest[] | null>(null);
  /** null = the address is no longer available */
  const [open, setOpen] = useState<Record<number, RevealedAddress | null>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => addressRequests().then(setItems), []);
  useEffect(() => {
    load().catch((e) => {
      setItems([]);
      setError(String(e?.message ?? 'Не удалось загрузить'));
    });
  }, [load]);

  async function act(id: number, fn: () => Promise<void>) {
    setError(null);
    setBusy(id);
    try {
      await fn();
    } catch (e) {
      setError(String((e as { message?: string })?.message ?? 'Ошибка'));
    } finally {
      setBusy(null);
    }
  }

  if (items === null) return <ActivityIndicator color={colors.accent} />;
  return (
    <View style={{ gap: space.sm }}>
      <Text tone="muted">
        Подарок по вишлисту у магазина без QR. Магазин пишет вам номер заявки, вы отправляете адрес кнопкой ниже. Не пересылайте его тому, кто написал с другого номера: это может быть покупатель.
      </Text>
      {error ? <Text tone="danger">{error}</Text> : null}
      {items.length === 0 && !error ? <Text tone="muted">Заявок пока нет.</Text> : null}
      {items.map((r) => {
        const a = open[r.id];
        const text = a
          ? [`Flava, заявка ${r.id}: «${r.listing_title ?? ''}»`, `Получатель: ${a.recipient_name ?? ''}`, a.phone ? `Телефон: ${a.phone}` : null,
              `Адрес: ${a.address_line}${a.address_comment ? ` (${a.address_comment})` : ''}`, 'Адрес скрыт от покупателя, пожалуйста, не сообщайте его.'].filter(Boolean).join('\n')
          : '';
        const wa = whatsappUrl(r.shop_whatsapp, text);
        const tg = telegramUrl(r.shop_telegram, text);
        return (
          <View key={r.id} style={[adminStyles.card, r.done_at ? { opacity: 0.6 } : null]}>
            <Text variant="heading">Заявка {r.id} · {r.listing_title ?? '—'}</Text>
            <Text tone="muted">Магазин: {r.shop_name ?? '—'} · покупатель: {r.buyer_name ?? '—'} · получатель: {r.recipient_name ?? '—'}</Text>
            <Text variant="caption" tone="faint">
              {new Date(r.created_at).toLocaleString('ru-RU')}
              {r.done_at ? ' · обработана' : ''}
            </Text>
            {a ? <Text selectable>{[a.recipient_name, a.phone ?? 'телефон не указан', a.address_line, a.address_comment].filter(Boolean).join(' · ')}</Text> : null}
            {a === null ? <Text tone="danger">Адрес больше недоступен: получатель убрал его из вишлиста или заявка старше 30 дней.</Text> : null}
            {a && !wa && !tg ? <Text tone="danger">У магазина в базе нет контакта. Сначала проверьте, что номер принадлежит магазину.</Text> : null}
            <View style={adminStyles.row}>
              {a === undefined ? (
                <Button
                  title="Показать адрес"
                  loading={busy === r.id}
                  onPress={() => act(r.id, async () => {
                    const found = await revealAddress(r.id);
                    setOpen((o) => ({ ...o, [r.id]: found }));
                  })}
                />
              ) : null}
              {a && wa ? <Button title="Отправить магазину в WhatsApp" onPress={() => openContact(wa)} /> : null}
              {a && tg ? <Button title="Отправить в Telegram" variant="secondary" onPress={() => openContact(tg)} /> : null}
              <Button
                title={r.done_at ? 'Вернуть' : 'Обработана'}
                variant="secondary"
                disabled={busy === r.id}
                onPress={() => act(r.id, async () => {
                  await closeAddressRequest(r.id, !r.done_at);
                  await load();
                })}
              />
            </View>
          </View>
        );
      })}
    </View>
  );
}
