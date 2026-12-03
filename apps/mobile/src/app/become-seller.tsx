import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { ShopAddressFields } from '@/components/shop-address-fields';
import { Button, Chip, Input, Screen, Text } from '@/components/ui';
import { track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { normalize2gisUrl } from '@/lib/maps';
import { plansPurchasable } from '@/lib/plans';
import { useSellerMode } from '@/lib/seller-mode';
import { becomeSeller } from '@/lib/selling';
import { instagramHandle } from '@/lib/shop';
import { space } from '@/theme/tokens';

/** Step 1 of becoming a seller (from the profile): who you are and how buyers reach you. Step 2 is the plan. */
export default function BecomeSellerScreen() {
  const { session } = useAuth();
  const { seller, refreshSeller } = useSellerMode();
  const [name, setName] = useState('');
  const [type, setType] = useState<'private' | 'shop'>('private');
  const [whatsapp, setWhatsapp] = useState('');
  const [telegram, setTelegram] = useState('');
  const [address, setAddress] = useState('');
  const [mapUrl, setMapUrl] = useState('');
  const [instagram, setInstagram] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/profile'));

  if (!session) {
    return (
      <Screen>
        <EmptyState icon="storefront" title="Войдите, чтобы продавать" text="Продавать букеты можно после входа." action={{ title: 'Войти', href: '/auth' }} />
      </Screen>
    );
  }
  if (seller) {
    return (
      <Screen>
        <EmptyState
          icon="storefront"
          title="Вы уже продавец"
          text={plansPurchasable ? 'Выберите тариф или перейдите к своим букетам.' : 'Перейдите к своим букетам.'}
          action={plansPurchasable ? { title: 'Выбрать тариф', href: '/plans' } : { title: 'Мои букеты', href: '/sell' }}
          secondary={plansPurchasable ? { title: 'Мои букеты', href: '/sell' } : undefined}
        />
      </Screen>
    );
  }

  async function submit() {
    if (name.trim().length < 2) return setError(type === 'shop' ? 'Укажите название магазина' : 'Как вас показывать покупателям?');
    if (instagram.trim() && !instagramHandle(instagram)) return setError('Instagram: укажите ник, например @flowers.bishkek');
    const map = type === 'shop' && mapUrl.trim() ? normalize2gisUrl(mapUrl) : null;
    if (type === 'shop' && mapUrl.trim() && !map) return setError('Ссылка должна вести на 2ГИС, например https://go.2gis.com/…');
    const tg = telegram.trim().replace(/^https?:\/\/t\.me\//i, '').replace(/^@/, '');
    setBusy(true);
    setError(null);
    try {
      await becomeSeller({
        name: name.trim(),
        type,
        whatsapp: whatsapp.replace(/[^\d+]/g, '') || null,
        telegram: tg || null,
        address: type === 'shop' ? address.trim() || null : null,
        mapUrl: map,
        instagram: type === 'shop' ? instagramHandle(instagram) : null,
      });
      track('become_seller_started', { type });
      await refreshSeller();
      if (plansPurchasable) router.replace({ pathname: '/plans', params: { start: '1' } });
      else router.replace('/stats');
    } catch {
      setError('Не получилось сохранить. Попробуйте ещё раз.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen scroll edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Button title="Назад" variant="ghost" onPress={back} />
      </View>
      <Text variant="caption" tone="muted">Шаг 1 из 2</Text>
      <Text variant="title">Станьте продавцом</Text>
      <Text tone="muted" style={styles.lead}>Комиссия 0%. Подаренный букет или целый магазин — подходит всё. Дальше выберете тариф и добавите первый букет.</Text>
      <View style={styles.form}>
        <View style={styles.chips}>
          <Chip label="Частное лицо" selected={type === 'private'} onPress={() => setType('private')} />
          <Chip label="Магазин" selected={type === 'shop'} onPress={() => setType('shop')} />
        </View>
        <Input label={type === 'shop' ? 'Название магазина' : 'Имя для покупателей'} value={name} onChangeText={setName} maxLength={60} />
        {type === 'shop' ? (
          <>
            <ShopAddressFields address={address} onAddress={setAddress} mapUrl={mapUrl} onMapUrl={setMapUrl} />
            <Input label="Instagram (необязательно)" value={instagram} onChangeText={setInstagram} autoCapitalize="none" placeholder="@flowers.bishkek" />
          </>
        ) : null}
        <Input label="WhatsApp для связи (необязательно)" value={whatsapp} onChangeText={setWhatsapp} keyboardType="phone-pad" placeholder="+996 700 123 456" />
        <Input label="Telegram для связи (необязательно)" value={telegram} onChangeText={setTelegram} autoCapitalize="none" placeholder="@username" />
        {type === 'shop' ? (
          <Text variant="caption" tone="faint">После регистрации можно подать заявку на галочку «Проверенный магазин».</Text>
        ) : null}
        {error ? <Text tone="danger">{error}</Text> : null}
        <Button title="Дальше: выбрать тариф" onPress={submit} loading={busy} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', marginBottom: space.md, marginLeft: -space.md },
  lead: { marginTop: space.xs, marginBottom: space.xl },
  form: { gap: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
