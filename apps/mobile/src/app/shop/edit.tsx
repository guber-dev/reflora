import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { Button, Chip, Input, Screen, Text } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { fetchDistricts } from '@/lib/orders';
import { instagramHandle, mySellerProfile, type SellerProfile, updateSellerProfile } from '@/lib/shop';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/theme';

/** Seller edits the public profile and contacts buyers use to reach them. */
export default function EditSellerProfile() {
  const colors = useColors();
  const { session } = useAuth();
  const [seller, setSeller] = useState<SellerProfile | null | undefined>(undefined);
  const [districts, setDistricts] = useState<{ id: string; name: string }[]>([]);
  const [name, setName] = useState('');
  const [type, setType] = useState<'shop' | 'private'>('private');
  const [district, setDistrict] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [address, setAddress] = useState('');
  const [instagram, setInstagram] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [telegram, setTelegram] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!session) return setSeller(null);
    mySellerProfile()
      .then((s) => {
        setSeller(s);
        if (!s) return;
        setName(s.name);
        setType(s.type);
        setDistrict(s.district_id);
        setDescription(s.description ?? '');
        setAddress(s.address ?? '');
        setInstagram(s.instagram ?? '');
        setWhatsapp(s.contact_whatsapp ?? '');
        setTelegram(s.contact_telegram ?? '');
      })
      .catch(() => setSeller(null));
    fetchDistricts().then(setDistricts).catch(() => undefined);
  }, [session]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/sell'));

  if (seller === undefined) {
    return (
      <Screen>
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </Screen>
    );
  }
  if (!seller) {
    return (
      <Screen>
        <EmptyState icon="storefront" title="Вы ещё не продавец" text="Станьте продавцом на вкладке «Продать»." action={{ title: 'Продать букет', href: '/sell' }} />
      </Screen>
    );
  }

  const verified = !!seller.verified_at;
  const losesBadge = verified && (name.trim() !== seller.name || type !== seller.type);

  async function save() {
    if (name.trim().length < 2) return setError(type === 'shop' ? 'Укажите название магазина' : 'Как вас показывать покупателям?');
    const wa = whatsapp.replace(/[^\d+]/g, '');
    if (wa && wa.replace(/\D/g, '').length < 9) return setError('Проверьте номер WhatsApp');
    const tg = telegram.trim().replace(/^https?:\/\/t\.me\//i, '').replace(/^@/, '');
    if (tg && !/^[A-Za-z0-9_]{5,32}$/.test(tg) && tg.replace(/\D/g, '').length < 9) return setError('Telegram: укажите @ник или номер телефона');
    const ig = instagram.trim();
    if (ig && !instagramHandle(ig)) return setError('Instagram: укажите ник, например @flowers.bishkek');
    setBusy(true);
    setError(null);
    try {
      const s = await updateSellerProfile(seller!.id, {
        name: name.trim(),
        type,
        district_id: district,
        description: description.trim() || null,
        address: address.trim() || null,
        instagram: ig ? instagramHandle(ig) : null,
        contact_whatsapp: wa || null,
        contact_telegram: tg || null,
      });
      setSeller(s);
      setSaved(true);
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
      <Text variant="title">Профиль продавца</Text>
      <Text tone="muted" style={styles.lead}>Это видят покупатели на странице продавца и в заказе.</Text>
      <View style={styles.form}>
        <View style={styles.chips}>
          <Chip label="Частное лицо" selected={type === 'private'} onPress={() => setType('private')} />
          <Chip label="Магазин" selected={type === 'shop'} onPress={() => setType('shop')} />
        </View>
        <Input label={type === 'shop' ? 'Название магазина' : 'Имя для покупателей'} value={name} onChangeText={setName} maxLength={60} />
        {losesBadge ? (
          <Text variant="caption" tone="danger">
            После смены названия или типа галочка снимется, и магазин нужно будет проверить заново.
          </Text>
        ) : null}
        <Text variant="label" tone="muted">Район</Text>
        <View style={styles.chips}>
          {districts.map((d) => (
            <Chip key={d.id} label={d.name} selected={district === d.id} onPress={() => setDistrict(d.id)} />
          ))}
        </View>
        {type === 'shop' ? (
          <>
            <Input label="Адрес магазина" value={address} onChangeText={setAddress} maxLength={200} placeholder="ул. Киевская 95, ТЦ «Весна», 1 этаж" />
            <Input label="О магазине" value={description} onChangeText={setDescription} maxLength={500} multiline placeholder="Чем вы отличаетесь, часы работы, доставка" />
            <Input label="Instagram" value={instagram} onChangeText={setInstagram} autoCapitalize="none" placeholder="@flowers.bishkek" />
          </>
        ) : null}
        <Input label="WhatsApp" value={whatsapp} onChangeText={setWhatsapp} keyboardType="phone-pad" placeholder="+996 700 123 456" />
        <Input label="Telegram" value={telegram} onChangeText={setTelegram} autoCapitalize="none" placeholder="@username" hint="Покупатель сможет написать вам из заказа" />
        {error ? <Text tone="danger">{error}</Text> : null}
        {saved && !error ? <Text tone="accent">Сохранено</Text> : null}
        <Button title="Сохранить" onPress={save} loading={busy} />
        <Button title="Открыть мою страницу" variant="ghost" onPress={() => router.push({ pathname: '/seller/[id]', params: { id: seller.id } })} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  top: { flexDirection: 'row', marginBottom: space.md, marginLeft: -space.md },
  lead: { marginTop: space.xs, marginBottom: space.lg },
  form: { gap: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
