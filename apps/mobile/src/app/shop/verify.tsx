import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { Button, Input, Screen, Text } from '@/components/ui';
import { VerifiedBadge } from '@/components/verified-badge';
import { useAuth } from '@/lib/auth';
import { formatDay } from '@/lib/plans';
import { instagramHandle, type MyVerification, myShopVerification, mySellerProfile, requestShopVerification, type SellerProfile } from '@/lib/shop';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

/** Shop registration: the seller sends shop details, an admin checks them and grants the badge. */
export default function VerifyShop() {
  const styles = useStyles();
  const colors = useColors();
  const { session } = useAuth();
  const [seller, setSeller] = useState<SellerProfile | null | undefined>(undefined);
  const [state, setState] = useState<MyVerification | null>(null);
  const [form, setForm] = useState(false);

  const load = useCallback(async () => {
    if (!session) return setSeller(null);
    const [s, v] = await Promise.all([mySellerProfile().catch(() => null), myShopVerification().catch(() => null)]);
    setSeller(s);
    setState(v);
  }, [session]);
  useEffect(() => {
    load();
  }, [load]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/partner/shop'));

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
        <EmptyState icon="storefront" title="Сначала станьте продавцом" text="Это займёт минуту в кабинете Flava для магазинов." action={{ title: 'Зарегистрировать магазин', href: '/partner' }} />
      </Screen>
    );
  }

  const req = state?.request ?? null;
  let body;
  if (state?.verified_at) {
    body = (
      <Status icon={<VerifiedBadge size={40} />} title="Магазин проверен" text={`Галочка стоит с ${formatDay(state.verified_at)}. Её видно на странице магазина и на всех ваших букетах.`} />
    );
  } else if (req?.status === 'pending' && !form) {
    body = (
      <Status
        icon={<Ionicons name="time-outline" size={40} color={colors.warning} />}
        title="Заявка на проверке"
        text="Обычно проверяем в течение рабочего дня. Можем позвонить по указанному номеру. Галочка появится автоматически."
      />
    );
  } else if (!form) {
    body = (
      <>
        {req?.status === 'rejected' ? (
          <View style={styles.rejected}>
            <Text variant="label" tone="danger">Прошлая заявка отклонена</Text>
            {req.rejection_reason ? <Text tone="muted">{req.rejection_reason}</Text> : null}
          </View>
        ) : null}
        <View style={styles.points}>
          <Point icon="checkmark-circle" text="Синяя галочка рядом с названием на странице магазина и на каждом букете" />
          <Point icon="trending-up" text="Покупатели охотнее заказывают у проверенных магазинов" />
          <Point icon="document-text-outline" text="Нужны название, адрес и телефон. ИНН и Instagram ускорят проверку" />
        </View>
        <Button title={req?.status === 'rejected' ? 'Подать заявку снова' : 'Подать заявку'} onPress={() => setForm(true)} />
      </>
    );
  } else {
    body = (
      <RequestForm
        seller={seller}
        onDone={async () => {
          setForm(false);
          await load();
        }}
      />
    );
  }

  return (
    <Screen scroll edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Button title="Назад" variant="ghost" onPress={form ? () => setForm(false) : back} />
      </View>
      <Text variant="title">Проверенный магазин</Text>
      <Text tone="muted" style={styles.lead}>Зарегистрируйте магазин и получите галочку после проверки.</Text>
      {body}
    </Screen>
  );
}

function RequestForm({ seller, onDone }: { seller: SellerProfile; onDone: () => void }) {
  const styles = useStyles();
  const [shopName, setShopName] = useState(seller.name);
  const [legalName, setLegalName] = useState('');
  const [inn, setInn] = useState('');
  const [address, setAddress] = useState(seller.address ?? '');
  const [phone, setPhone] = useState(seller.contact_whatsapp ?? '');
  const [instagram, setInstagram] = useState(seller.instagram ?? '');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (shopName.trim().length < 2) return setError('Укажите название магазина');
    if (address.trim().length < 3) return setError('Укажите адрес магазина');
    if (phone.replace(/\D/g, '').length < 9) return setError('Укажите телефон для связи');
    if (inn.trim() && !/^\d{10,14}$/.test(inn.trim())) return setError('ИНН — от 10 до 14 цифр');
    if (instagram.trim() && !instagramHandle(instagram)) return setError('Instagram: укажите ник, например @flowers.bishkek');
    setBusy(true);
    setError(null);
    try {
      await requestShopVerification({
        shopName: shopName.trim(),
        legalName: legalName.trim(),
        registrationNumber: inn.trim(),
        address: address.trim(),
        phone: phone.trim(),
        instagram: instagram.trim() ? instagramHandle(instagram) ?? '' : '',
        comment: comment.trim(),
      });
      onDone();
    } catch (e) {
      const msg = e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : '';
      setError(msg.includes('pending') ? 'Заявка уже на проверке.' : 'Не получилось отправить заявку. Попробуйте ещё раз.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.form}>
      <Input label="Название магазина" value={shopName} onChangeText={setShopName} maxLength={60} />
      {seller.verified_at === null && seller.type === 'private' ? (
        <Text variant="caption" tone="faint">Ваш профиль станет профилем магазина.</Text>
      ) : null}
      <Input label="Адрес" value={address} onChangeText={setAddress} maxLength={200} placeholder="ул. Киевская 95, ТЦ «Весна», 1 этаж" />
      <Input label="Телефон для проверки" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+996 700 123 456" hint="Можем позвонить, чтобы подтвердить" />
      <Input label="Instagram магазина (необязательно)" value={instagram} onChangeText={setInstagram} autoCapitalize="none" placeholder="@flowers.bishkek" />
      <Input label="ИП / ОсОО (необязательно)" value={legalName} onChangeText={setLegalName} maxLength={120} placeholder="ИП Асанова А. А." />
      <Input label="ИНН (необязательно)" value={inn} onChangeText={setInn} keyboardType="number-pad" maxLength={14} />
      <Input label="Комментарий (необязательно)" value={comment} onChangeText={setComment} maxLength={500} multiline placeholder="Сайт, 2ГИС, часы работы" />
      {error ? <Text tone="danger">{error}</Text> : null}
      <Button title="Отправить на проверку" onPress={submit} loading={busy} />
    </View>
  );
}

function Status({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  const styles = useStyles();
  return (
    <View style={styles.status}>
      {icon}
      <Text variant="heading">{title}</Text>
      <Text tone="muted" style={styles.statusText}>{text}</Text>
    </View>
  );
}

function Point({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={styles.point}>
      <Ionicons name={icon} size={20} color={colors.accent} />
      <Text style={styles.pointText}>{text}</Text>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  top: { flexDirection: 'row', marginBottom: space.md, marginLeft: -space.md },
  lead: { marginTop: space.xs, marginBottom: space.xl },
  form: { gap: space.md },
  status: { alignItems: 'center', gap: space.sm, padding: space.xl, borderRadius: radius.lg, backgroundColor: colors.surface },
  statusText: { textAlign: 'center' },
  rejected: { gap: 2, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, marginBottom: space.lg },
  points: { gap: space.md, marginBottom: space.xl },
  point: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  pointText: { flex: 1 },
}));
