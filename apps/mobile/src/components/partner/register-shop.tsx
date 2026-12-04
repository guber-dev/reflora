import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ShopAddressFields } from '@/components/shop-address-fields';
import { Button, Input, Screen, Text } from '@/components/ui';
import { track } from '@/lib/analytics';
import { normalize2gisUrl } from '@/lib/maps';
import { useSellerMode } from '@/lib/seller-mode';
import { becomeSeller } from '@/lib/selling';
import { instagramHandle } from '@/lib/shop';
import { space } from '@/theme/tokens';

/** First visit to the shop cabinet: one form, then the cabinet opens. Free plan applies until the shop picks another. */
export function RegisterShop() {
  const { refreshSeller } = useSellerMode();
  const [name, setName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [telegram, setTelegram] = useState('');
  const [address, setAddress] = useState('');
  const [mapUrl, setMapUrl] = useState('');
  const [instagram, setInstagram] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (name.trim().length < 2) return setError('Укажите название магазина');
    if (instagram.trim() && !instagramHandle(instagram)) return setError('Instagram: укажите ник, например @flowers.bishkek');
    const map = mapUrl.trim() ? normalize2gisUrl(mapUrl) : null;
    if (mapUrl.trim() && !map) return setError('Ссылка должна вести на 2ГИС, например https://go.2gis.com/…');
    const tg = telegram.trim().replace(/^https?:\/\/t\.me\//i, '').replace(/^@/, '');
    setBusy(true);
    setError(null);
    try {
      await becomeSeller({
        name: name.trim(),
        type: 'shop',
        whatsapp: whatsapp.replace(/[^\d+]/g, '') || null,
        telegram: tg || null,
        address: address.trim() || null,
        mapUrl: map,
        instagram: instagramHandle(instagram),
      });
      track('become_seller_started', { type: 'shop', from: 'partner' });
      await refreshSeller();
    } catch {
      setError('Не получилось сохранить. Попробуйте ещё раз.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen scroll edges={['top', 'bottom']}>
      <View style={styles.wrap}>
        <Text variant="caption" tone="muted">Flava для магазинов</Text>
        <Text variant="title">Регистрация магазина</Text>
        <Text tone="muted" style={styles.lead}>
          Бесплатно, комиссия 0%. Покупатели платят вам напрямую по вашему QR. После регистрации добавите QR и первый букет.
        </Text>
        <View style={styles.form}>
          <Input label="Название магазина" value={name} onChangeText={setName} maxLength={60} />
          <ShopAddressFields address={address} onAddress={setAddress} mapUrl={mapUrl} onMapUrl={setMapUrl} />
          <Input label="WhatsApp для связи" value={whatsapp} onChangeText={setWhatsapp} keyboardType="phone-pad" placeholder="+996 700 123 456" />
          <Input label="Telegram для связи (необязательно)" value={telegram} onChangeText={setTelegram} autoCapitalize="none" placeholder="@username" />
          <Input label="Instagram (необязательно)" value={instagram} onChangeText={setInstagram} autoCapitalize="none" placeholder="@flowers.bishkek" />
          {error ? <Text tone="danger">{error}</Text> : null}
          <Button title="Зарегистрировать магазин" onPress={submit} loading={busy} />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', maxWidth: 560, alignSelf: 'center' },
  lead: { marginTop: space.xs, marginBottom: space.xl },
  form: { gap: space.md },
});
