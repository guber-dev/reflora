import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { BouquetPhoto } from '@/components/bouquet-photo';
import { Button, Chip, Input, Screen, Text } from '@/components/ui';
import { track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { fetchListing, type ListingCard } from '@/lib/listings';
import { addAddress, createOrder, fetchDistricts, myAddresses, orderErrorText } from '@/lib/orders';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

type Address = { id: string; label: string; address_line: string };

export default function CheckoutScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, loading: authLoading } = useAuth();
  const [card, setCard] = useState<ListingCard | null>(null);
  const [mode, setMode] = useState<'pickup' | 'delivery_buyer'>('pickup');
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [addressId, setAddressId] = useState<string | null>(null);
  const [newLine, setNewLine] = useState('');
  const [districts, setDistricts] = useState<{ id: string; name: string }[]>([]);
  const [district, setDistrict] = useState<string | null>(null);
  const [cardNote, setCardNote] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) return; // wait for the stored session before deciding the user is signed out
    if (!session) {
      router.replace('/auth');
      return;
    }
    fetchListing(id!).then((c) => {
      setCard(c);
      if (c && !c.pickup_available && c.delivery_available) setMode('delivery_buyer');
    });
    myAddresses().then((a) => {
      setAddresses(a);
      if (a[0]) setAddressId(a[0].id);
    });
    fetchDistricts().then(setDistricts);
  }, [id, session, authLoading]);

  if (!card) {
    return (
      <Screen>
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </Screen>
    );
  }

  const delivery = mode === 'delivery_buyer' ? card.delivery_price_minor : 0;
  const total = card.price_minor + delivery;
  const needsNewAddress = mode === 'delivery_buyer' && !addressId;

  async function submit() {
    setError(null);
    if (needsNewAddress && newLine.trim().length < 5) {
      setError('Укажите адрес: улица, дом, квартира');
      return;
    }
    setBusy(true);
    try {
      let address = mode === 'delivery_buyer' ? addressId : null;
      if (mode === 'delivery_buyer' && !address) address = await addAddress(newLine.trim(), district, null);
      const order = await createOrder({ listing: card!.id, deliveryType: mode, address, cardNote, comment });
      track('order_created', { listing_id: card!.id, delivery: mode, total_minor: total });
      router.replace({ pathname: '/order/[id]', params: { id: order } });
    } catch (e) {
      setError(orderErrorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen scroll edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Button title="Назад" variant="ghost" onPress={() => router.back()} />
      </View>
      <Text variant="title">Оформление</Text>

      <View style={styles.item}>
        <View style={styles.thumb}>
          <BouquetPhoto card={card} />
        </View>
        <View style={styles.itemText}>
          <Text variant="heading" numberOfLines={2}>{card.title}</Text>
          <Text tone="muted">{formatMoney(card.price_minor)}</Text>
        </View>
      </View>

      <Text variant="label" tone="muted" style={styles.section}>Как получить</Text>
      <View style={styles.row}>
        {card.pickup_available ? <Chip label="Самовывоз" selected={mode === 'pickup'} onPress={() => setMode('pickup')} /> : null}
        {card.delivery_available ? (
          <Chip label={`Доставка ${delivery || card.delivery_price_minor ? formatMoney(card.delivery_price_minor) : ''}`.trim()} selected={mode === 'delivery_buyer'} onPress={() => setMode('delivery_buyer')} />
        ) : null}
      </View>
      {mode === 'pickup' ? (
        <Text tone="muted" style={styles.hint}>
          Адрес самовывоза{card.district_name ? ` (${card.district_name})` : ''} пришлём после подтверждения оплаты.
        </Text>
      ) : (
        <View style={styles.block}>
          {addresses.map((a) => (
            <Chip key={a.id} label={a.label ? `${a.label} · ${a.address_line}` : a.address_line} selected={addressId === a.id} onPress={() => setAddressId(a.id)} />
          ))}
          {addresses.length ? <Chip label="Новый адрес" selected={!addressId} onPress={() => setAddressId(null)} /> : null}
          {!addressId ? (
            <>
              <Input label="Адрес доставки" value={newLine} onChangeText={setNewLine} placeholder="ул. Киевская 95, кв. 12" />
              <View style={styles.row}>
                {districts.map((d) => (
                  <Chip key={d.id} label={d.name} selected={district === d.id} onPress={() => setDistrict(d.id)} />
                ))}
              </View>
            </>
          ) : null}
        </View>
      )}

      <View style={styles.block}>
        <Input label="Текст открытки (необязательно)" value={cardNote} onChangeText={setCardNote} maxLength={300} multiline />
        <Input label="Комментарий продавцу (необязательно)" value={comment} onChangeText={setComment} maxLength={500} multiline />
      </View>

      <View style={styles.summary}>
        <Line label="Букет" value={formatMoney(card.price_minor)} />
        {delivery ? <Line label="Доставка" value={formatMoney(delivery)} /> : null}
        <Line label="Итого" value={formatMoney(total)} bold />
      </View>

      {error ? <Text tone="danger" style={styles.hint}>{error}</Text> : null}
      <Button title="Перейти к оплате" onPress={submit} loading={busy} style={styles.cta} />
      <Text variant="caption" tone="faint" style={styles.legal}>
        Букет бронируется за вами на 30 минут. Оплата — переводом по QR-коду, после проверки мы подтвердим заказ.
      </Text>
    </Screen>
  );
}

function Line({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  const styles = useStyles();
  return (
    <View style={styles.line}>
      <Text tone={bold ? 'default' : 'muted'} variant={bold ? 'heading' : 'body'}>{label}</Text>
      <Text variant={bold ? 'heading' : 'body'}>{value}</Text>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  top: { alignItems: 'flex-start', marginBottom: space.md },
  item: { flexDirection: 'row', gap: space.md, marginTop: space.lg, alignItems: 'center' },
  thumb: { width: 72, height: 88, borderRadius: radius.md, overflow: 'hidden' },
  itemText: { flex: 1, gap: 2 },
  section: { marginTop: space.xl, marginBottom: space.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  block: { gap: space.md, marginTop: space.lg },
  hint: { marginTop: space.md },
  summary: { marginTop: space.xl, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, gap: space.sm },
  line: { flexDirection: 'row', justifyContent: 'space-between' },
  cta: { marginTop: space.xl },
  legal: { marginTop: space.md, textAlign: 'center' },
}));
