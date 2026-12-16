import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { Button, Input, Screen, Text } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { deletePaymentDetails, myPaymentDetails, type PaymentDetails, type PickedImage, privateImageUrl, savePaymentDetails } from '@/lib/payments';
import { useSellerMode } from '@/lib/seller-mode';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

/** Seller sets the QR code and requisites buyers pay to. Money goes straight to the shop. */
export default function ShopPaymentScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { seller } = useSellerMode();
  const { session, loading: authLoading } = useAuth();
  // Inside the cabinet (/partner/payment) the sidebar is the way back.
  const inCabinet = usePathname().startsWith('/partner');
  const [loaded, setLoaded] = useState(false);
  const [items, setItems] = useState<PaymentDetails[]>([]);
  const [previews, setPreviews] = useState<Record<string, string | null>>({});
  const [editing, setEditing] = useState<boolean>(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [qrPath, setQrPath] = useState<string | null>(null);
  const [qrPreview, setQrPreview] = useState<string | null>(null);
  const [newQr, setNewQr] = useState<PickedImage | null>(null);
  const [bank, setBank] = useState('');
  const [holder, setHolder] = useState('');
  const [account, setAccount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    if (!seller) return;
    try {
      const list = await myPaymentDetails(seller.id);
      setItems(list);
      const urls: Record<string, string | null> = {};
      await Promise.all(list.map(async (d) => { urls[d.id] = d.qr_image_path ? await privateImageUrl('seller-qr', d.qr_image_path) : null; }));
      setPreviews(urls);
      setEditing(list.length === 0);
    } catch {
      setError('Не получилось загрузить реквизиты');
    } finally {
      setLoaded(true);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seller]);

  function startEdit(d: PaymentDetails | null) {
    setEditId(d?.id ?? null);
    setQrPath(d?.qr_image_path ?? null);
    setQrPreview(d ? previews[d.id] ?? null : null);
    setNewQr(null);
    setBank(d?.bank ?? '');
    setHolder(d?.holder_name ?? '');
    setAccount(d?.account ?? '');
    setNote(d?.note ?? '');
    setError(null);
    setEditing(true);
  }

  async function remove(d: PaymentDetails) {
    try {
      await deletePaymentDetails(d.id, d.qr_image_path);
      await load();
    } catch {
      setError('Не получилось удалить');
    }
  }

  const back = () => (router.canGoBack() ? router.back() : router.replace('/partner/shop'));

  if (!authLoading && !session) {
    return (
      <Screen>
        <EmptyState icon="qr-code" title="Войдите в аккаунт магазина" text="Чтобы добавить QR для оплаты, войдите тем же аккаунтом, что и в приложении Flava." action={{ title: 'Войти', href: '/auth?next=/shop/payment' }} />
      </Screen>
    );
  }
  if (authLoading || seller === undefined || (seller && !loaded)) {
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
        <EmptyState icon="storefront" title="Вы ещё не продавец" text="Зарегистрируйте магазин в кабинете Flava для магазинов." action={{ title: 'Зарегистрировать магазин', href: '/partner' }} />
      </Screen>
    );
  }

  async function pick() {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (r.canceled) return;
    setNewQr({ uri: r.assets[0].uri, mime: r.assets[0].mimeType });
    setQrPreview(r.assets[0].uri);
  }

  async function save() {
    setError(null);
    if (!newQr && !qrPath && account.trim().length < 6) {
      return setError('Загрузите QR-код или укажите номер карты или телефона для перевода');
    }
    setBusy(true);
    try {
      await savePaymentDetails(seller!.id, { id: editId, qrPath, newQr, bank, holder, account, note });
      await load();
      setEditing(false);
    } catch {
      setError('Не получилось сохранить. Попробуйте ещё раз.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen scroll edges={['top', 'bottom']}>
      <View style={styles.top}>
        {inCabinet ? null : <Button title="Назад" variant="ghost" onPress={back} />}
      </View>
      <Text variant="title">Оплата от покупателей</Text>
      <Text tone="muted" style={styles.lead}>
        Покупатель переводит деньги сразу вам по этому QR, без посредников и комиссии Flava. Потом прикладывает чек, а вы подтверждаете заказ в разделе «Заказы».
      </Text>

      {!editing ? (
        <View style={styles.form}>
          {items.map((d) => (
            <View key={d.id} style={styles.card}>
              {previews[d.id] ? <Image source={{ uri: previews[d.id]! }} style={styles.thumb} contentFit="contain" /> : null}
              <View style={styles.cardText}>
                <Text variant="heading">{d.bank || 'QR-код'}</Text>
                {d.holder_name ? <Text tone="muted">{d.holder_name}</Text> : null}
                {d.account ? <Text tone="muted">{d.account}</Text> : null}
                <View style={styles.cardActions}>
                  <Button title="Изменить" variant="ghost" onPress={() => startEdit(d)} />
                  <Button title="Удалить" variant="ghost" onPress={() => remove(d)} />
                </View>
              </View>
            </View>
          ))}
          {error ? <Text tone="danger">{error}</Text> : null}
          {items.length < 5 ? <Button title="Добавить ещё QR другого банка" onPress={() => startEdit(null)} /> : null}
          <Text variant="caption" tone="faint">Покупатель сам выберет, в какой банк ему удобнее перевести.</Text>
        </View>
      ) : null}

      {editing ? (<>
      <Pressable onPress={pick} style={styles.qrBox}>
        {qrPreview ? (
          <Image source={{ uri: qrPreview }} style={styles.qr} contentFit="contain" />
        ) : (
          <View style={styles.qrEmpty}>
            <Ionicons name="qr-code-outline" size={56} color={colors.textMuted} />
            <Text variant="label">Загрузить QR-код</Text>
            <Text variant="caption" tone="muted" style={styles.centerText}>Скриншот QR из приложения банка (Mbank, Optima, О!Деньги и т.д.)</Text>
          </View>
        )}
      </Pressable>
      {qrPreview ? <Button title="Заменить QR" variant="ghost" onPress={pick} /> : null}

      <View style={styles.form}>
        <Input label="Банк" value={bank} onChangeText={setBank} maxLength={80} placeholder="Mbank" />
        <Input label="Получатель" value={holder} onChangeText={setHolder} maxLength={80} placeholder="Айгуль К." hint="Как имя видно при переводе" />
        <Input label="Номер карты или телефона (необязательно)" value={account} onChangeText={setAccount} maxLength={80} keyboardType="phone-pad" placeholder="+996 700 123 456" />
        <Input label="Подсказка покупателю (необязательно)" value={note} onChangeText={setNote} maxLength={300} multiline placeholder="Например: перевод по номеру телефона в Mbank" />
        <Text variant="caption" tone="faint">Реквизиты видит только покупатель, оформивший заказ. На странице магазина их нет.</Text>
        {error ? <Text tone="danger">{error}</Text> : null}
        <Button title="Сохранить" onPress={save} loading={busy} />
        {items.length > 0 ? <Button title="Отмена" variant="ghost" onPress={() => setEditing(false)} /> : null}
      </View>
      </>) : null}
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  centerText: { textAlign: 'center' },
  top: { flexDirection: 'row', marginBottom: space.md, marginLeft: -space.md },
  lead: { marginTop: space.xs, marginBottom: space.lg },
  qrBox: { borderRadius: radius.xl, backgroundColor: colors.surface, overflow: 'hidden' },
  qr: { width: '100%', aspectRatio: 1, backgroundColor: '#fff' },
  qrEmpty: { aspectRatio: 1.4, alignItems: 'center', justifyContent: 'center', gap: space.sm, padding: space.xl },
  form: { gap: space.md, marginTop: space.lg },
  card: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.xl, backgroundColor: colors.surface },
  thumb: { width: 96, height: 96, backgroundColor: '#fff', borderRadius: radius.md },
  cardText: { flex: 1, gap: 2 },
  cardActions: { flexDirection: 'row', marginLeft: -space.md },
}));
