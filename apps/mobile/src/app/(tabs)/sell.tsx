import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { Button, Chip, Input, Screen, Text } from '@/components/ui';
import { VerifiedBadge } from '@/components/verified-badge';
import { useAuth } from '@/lib/auth';
import { formatMoney, toMinor } from '@/lib/format';
import { fetchTaxonomy, photoUrl, type Tag, videoUrl } from '@/lib/listings';
import { formatDay, listingsQuotaText, myPlanStatus, type MyPlanStatus, planErrorText, plansPurchasable } from '@/lib/plans';
import { useSellerTab } from '@/lib/seller-mode';
import { deleteListing, editableStatuses, fetchEditableListing, type ListingStats, listingStatusLabel, MAX_VIDEO_BYTES, myListings, type MySeller, mySellerStats, submitListing, updateListing } from '@/lib/selling';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

export default function SellScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { session } = useAuth();
  const { seller, refreshSeller } = useSellerTab();
  const params = useLocalSearchParams<{ new?: string }>();
  const [listings, setListings] = useState<ListingStats[]>([]);
  const [mode, setMode] = useState<'list' | 'form'>(params.new === '1' ? 'form' : 'list');
  const [plan, setPlan] = useState<MyPlanStatus | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  async function remove(id: string) {
    setListError(null);
    try {
      await deleteListing(id);
      setConfirmDelete(null);
      await refresh();
    } catch {
      setListError('Не получилось удалить. Букет мог уже быть опубликован или по нему есть заказ.');
    }
  }

  useEffect(() => {
    if (params.new === '1') {
      setEditId(null);
      setMode('form');
      router.setParams({ new: undefined });
    }
  }, [params.new]);

  const refresh = useCallback(async () => {
    if (!seller) return;
    const [ls, pl] = await Promise.all([
      mySellerStats(30)
        .then((st) => st?.listings ?? [])
        // Before the stats migration: plain list without numbers.
        .catch(() => myListings(seller.id).then((rows) => rows.map((l) => ({ ...l, photo: null, impressions: 0, views: 0, viewers: 0, favorites: 0, orders: 0, revenue_minor: 0 })))),
      myPlanStatus().catch(() => null),
    ]);
    setListings(ls);
    setPlan(pl);
  }, [seller]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  if (!session) {
    return (
      <Screen>
        <Text variant="title">Мои букеты</Text>
        <EmptyState icon="camera" title="Продавайте букеты бесплатно" text="Войдите, чтобы опубликовать объявление." action={{ title: 'Войти', href: '/auth' }} />
      </Screen>
    );
  }
  if (seller === undefined) {
    return (
      <Screen>
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </Screen>
    );
  }
  if (seller === null) {
    return (
      <Screen>
        <Text variant="title">Мои букеты</Text>
        <EmptyState
          icon="storefront"
          title="Станьте продавцом"
          text="Комиссия 0%. Зарегистрируйтесь, выберите тариф и добавьте первый букет."
          action={{ title: 'Стать продавцом', href: '/become-seller' }}
        />
      </Screen>
    );
  }
  if (mode === 'form') {
    return (
      <ListingForm
        seller={seller}
        plan={plan}
        editId={editId}
        onCancel={() => setMode('list')}
        onDone={async () => {
          setMode('list');
          await refreshSeller();
          await refresh();
        }}
      />
    );
  }

  return (
    <Screen scroll>
      <Text variant="title">Мои букеты</Text>
      <Pressable accessibilityRole="button" onPress={() => router.push('/shop/edit')} style={styles.sellerRow}>
        <Text tone="muted" numberOfLines={1} style={styles.sellerName}>{seller.name}</Text>
        {seller.verified_at ? <VerifiedBadge size={16} /> : null}
        <Text variant="caption" tone="accent">Профиль</Text>
      </Pressable>
      <ShopBanner seller={seller} />
      {plan ? <PlanBanner plan={plan} /> : null}
      <Button
        title="Добавить букет"
        icon={<Ionicons name="add" size={20} color={colors.accentText} />}
        onPress={() => {
          setEditId(null);
          setMode('form');
        }}
        disabled={!!plan && plan.remaining < 1}
      />
      {plan && plan.remaining < 1 ? (
        <Text variant="caption" tone="muted" style={styles.limitNote}>
          {plan.next_slot_at ? `Следующий букет можно добавить ${formatDay(plan.next_slot_at)}. ` : ''}
          Чтобы публиковать больше, выберите другой тариф.
        </Text>
      ) : null}
      {listError ? <Text tone="danger" style={styles.limitNote}>{listError}</Text> : null}
      <View style={styles.list}>
        {listings.length === 0 ? (
          <Text tone="muted">Пока нет букетов. После проверки модератором букет появится в ленте.</Text>
        ) : (
          listings.map((l) => (
            <View key={l.id} style={styles.item}>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/listing/[id]', params: { id: l.id } })}
              style={styles.row}>
              {l.photo ? <Image source={{ uri: photoUrl(l.photo) }} style={styles.thumb} contentFit="cover" /> : <View style={styles.thumb} />}
              <View style={styles.rowText}>
                <Text variant="heading" numberOfLines={1}>{l.title}</Text>
                <Text variant="caption" tone="muted">{formatMoney(l.price_minor)}</Text>
                <View style={styles.stats}>
                  <Stat icon="eye-outline" value={l.views} label="просмотры" />
                  <Stat icon="layers-outline" value={l.impressions} label="показы в ленте" />
                  <Stat icon="heart-outline" value={l.favorites} label="в избранном" />
                  {l.orders ? <Stat icon="bag-handle-outline" value={l.orders} label="заказы" /> : null}
                </View>
                {l.status === 'rejected' && l.rejection_reason ? <Text variant="caption" tone="danger">{l.rejection_reason}</Text> : null}
              </View>
              <View style={[styles.badge, l.status === 'active' && styles.badgeActive]}>
                <Text variant="caption" style={l.status === 'active' ? { color: colors.accentText } : undefined}>
                  {listingStatusLabel[l.status] ?? l.status}
                </Text>
              </View>
            </Pressable>
            {editableStatuses.includes(l.status) ? (
              <View style={styles.actions}>
                {confirmDelete === l.id ? (
                  <>
                    <Text variant="caption" tone="muted" style={styles.flex}>Удалить букет «{l.title}»?</Text>
                    <Button title="Да, удалить" variant="ghost" onPress={() => remove(l.id)} />
                    <Button title="Нет" variant="ghost" onPress={() => setConfirmDelete(null)} />
                  </>
                ) : (
                  <>
                    <Button
                      title="Изменить"
                      variant="ghost"
                      onPress={() => {
                        setEditId(l.id);
                        setMode('form');
                      }}
                    />
                    <Button title="Удалить" variant="ghost" onPress={() => setConfirmDelete(l.id)} />
                  </>
                )}
              </View>
            ) : null}
            </View>
          ))
        )}
      </View>
    </Screen>
  );
}

function ShopBanner({ seller }: { seller: MySeller }) {
  const styles = useStyles();
  const colors = useColors();
  if (seller.verified_at) return null;
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push('/shop/verify')} style={styles.plan}>
      <VerifiedBadge size={22} />
      <View style={styles.planText}>
        <Text variant="label">{seller.type === 'shop' ? 'Получите галочку проверенного магазина' : 'У вас магазин? Зарегистрируйте его'}</Text>
        <Text variant="caption" tone="muted">Галочка видна на странице магазина и на всех ваших букетах</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

function PlanBanner({ plan }: { plan: MyPlanStatus }) {
  const styles = useStyles();
  const p = plan.plan;
  return (
    <Pressable accessibilityRole="button" disabled={!plansPurchasable} onPress={() => router.push('/plans')} style={styles.plan}>
      <View style={styles.planText}>
        <Text variant="label">
          Тариф «{p.name}»{plan.active_until ? ` до ${formatDay(plan.active_until)}` : ''}
        </Text>
        <Text variant="caption" tone="muted">
          Лимит: {listingsQuotaText(p)}, осталось {plan.remaining} · до {p.max_photos} фото{p.video_allowed ? ' · видео' : ''}
        </Text>
        {plan.pending && plansPurchasable ? (
          <Text variant="caption" tone="accent">
            {plan.pending.status === 'awaiting_confirmation' ? 'Проверяем оплату тарифа' : 'Тариф ждёт оплаты'}
          </Text>
        ) : null}
      </View>
      {plansPurchasable ? <Text variant="label" tone="accent">Тарифы</Text> : null}
    </Pressable>
  );
}

function Stat({ icon, value, label }: { icon: keyof typeof Ionicons.glyphMap; value: number; label: string }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={styles.stat} accessibilityLabel={`${value} ${label}`}>
      <Ionicons name={icon} size={13} color={colors.textMuted} />
      <Text variant="caption" tone="muted">{value}</Text>
    </View>
  );
}

type Video = { uri: string; mime?: string; durationSeconds: number | null };

function ListingForm({
  seller,
  plan,
  editId,
  onCancel,
  onDone,
}: {
  seller: MySeller;
  plan: MyPlanStatus | null;
  editId: string | null;
  onCancel: () => void;
  onDone: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  const maxPhotos = plan?.plan.max_photos ?? 2;
  const videoAllowed = !!plan?.plan.video_allowed;
  const maxVideoSeconds = plan?.plan.max_video_seconds ?? 0;
  const [tags, setTags] = useState<Tag[]>([]);
  const [photos, setPhotos] = useState<{ uri: string; mime?: string; path?: string }[]>([]);
  const [video, setVideo] = useState<(Video & { path?: string }) | null>(null);
  const [loading, setLoading] = useState(!!editId);
  const [title, setTitle] = useState('');
  const [composition, setComposition] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [oldPrice, setOldPrice] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [condition, setCondition] = useState<'new' | 'excellent' | 'good'>('new');
  const [pickup, setPickup] = useState(true);
  const [delivery, setDelivery] = useState(false);
  const [anonymous, setAnonymous] = useState(false);
  const [deliveryPrice, setDeliveryPrice] = useState('300');
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!editId) return;
    fetchEditableListing(editId)
      .then((l) => {
        if (!l) return setError('Букет не найден');
        setTitle(l.title);
        setComposition(l.composition);
        setDescription(l.description);
        setPrice(String(l.price_minor / 100));
        setOldPrice(l.old_price_minor ? String(l.old_price_minor / 100) : '');
        setQuantity(String(l.quantity));
        setCondition(l.condition);
        setPickup(l.pickup);
        setDelivery(l.delivery);
        setDeliveryPrice(String(l.delivery_price_minor / 100));
        setAnonymous(l.anonymous);
        setSelected(l.tagIds);
        setPhotos(l.photos.map((path) => ({ uri: photoUrl(path), path })));
        setVideo(l.video ? { uri: videoUrl(l.video.path), path: l.video.path, durationSeconds: l.video.durationSeconds } : null);
      })
      .catch(() => setError('Не получилось загрузить букет'))
      .finally(() => setLoading(false));
  }, [editId]);

  useEffect(() => {
    fetchTaxonomy().then(setTags).catch(() => undefined);
  }, []);
  const groups = useMemo(
    () => [
      { title: 'Цветы', items: tags.filter((t) => t.kind === 'flower') },
      { title: 'Цвет', items: tags.filter((t) => t.kind === 'color') },
      { title: 'Формат', items: tags.filter((t) => t.kind === 'format') },
      { title: 'Стиль', items: tags.filter((t) => t.kind === 'style') },
    ],
    [tags],
  );
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  async function pick() {
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: maxPhotos - photos.length,
      quality: 0.8,
    });
    if (!r.canceled) setPhotos((p) => [...p, ...r.assets.map((a) => ({ uri: a.uri, mime: a.mimeType }))].slice(0, maxPhotos));
  }

  async function pickVideo() {
    if (!videoAllowed) return plansPurchasable ? router.push('/plans') : setError('Видео недоступно на вашем тарифе.');
    setError(null);
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos'],
      allowsMultipleSelection: false,
      videoMaxDuration: maxVideoSeconds,
      quality: 0.8,
    });
    if (r.canceled) return;
    const a = r.assets[0];
    const seconds = a.duration ? Math.round(a.duration / 1000) : null;
    if (seconds !== null && seconds > maxVideoSeconds) return setError(`Видео должно быть не длиннее ${maxVideoSeconds} секунд`);
    if (a.fileSize && a.fileSize > MAX_VIDEO_BYTES) return setError('Видео слишком большое: до 50 МБ');
    setVideo({ uri: a.uri, mime: a.mimeType, durationSeconds: seconds });
  }

  async function submit() {
    setError(null);
    const p = Number(price.replace(/\s/g, ''));
    const op = oldPrice ? Number(oldPrice.replace(/\s/g, '')) : null;
    if (!photos.length) return setError('Добавьте хотя бы одно фото');
    if (title.trim().length < 3) return setError('Добавьте название');
    if (!p || p < 100) return setError('Укажите цену в сомах');
    if (op !== null && op <= p) return setError('Старая цена должна быть больше новой');
    setBusy(true);
    try {
      const common = {
        title: title.trim(),
        composition: composition.trim(),
        description: description.trim(),
        priceMinor: toMinor(p),
        oldPriceMinor: op ? toMinor(op) : null,
        quantity: Math.max(1, Number(quantity) || 1),
        condition,
        pickup,
        delivery,
        deliveryPriceMinor: toMinor(Number(deliveryPrice) || 0),
        anonymous,
        tagIds: selected,
      };
      if (editId) {
        await updateListing({ ...common, id: editId, photos: photos.slice(0, maxPhotos), video: videoAllowed ? video : null });
        setDone(true);
        return;
      }
      await submitListing({
        sellerId: seller.id,
        title: title.trim(),
        composition: composition.trim(),
        description: description.trim(),
        priceMinor: toMinor(p),
        oldPriceMinor: op ? toMinor(op) : null,
        quantity: Math.max(1, Number(quantity) || 1),
        condition,
        pickup,
        delivery,
        deliveryPriceMinor: toMinor(Number(deliveryPrice) || 0),
        anonymous,
        tagIds: selected,
        photos: photos.slice(0, maxPhotos),
        video: videoAllowed ? video : null,
      });
      setDone(true);
    } catch (e) {
      setError(planErrorText(e) ?? 'Не получилось опубликовать. Проверьте интернет и попробуйте ещё раз.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <Screen>
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </Screen>
    );
  }

  if (done) {
    return (
      <Screen>
        <EmptyState icon="checkmark-circle" title={editId ? 'Изменения сохранены' : 'Отправлено на проверку'} text="Обычно проверка занимает до часа. После неё букет появится в ленте." />
        <Button title="К моим букетам" onPress={onDone} />
      </Screen>
    );
  }

  return (
    <Screen scroll>
      <View style={styles.topRow}>
        <Text variant="title">{editId ? 'Изменить букет' : 'Новый букет'}</Text>
        <Button title="Отмена" variant="ghost" onPress={onCancel} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos}>
        {photos.map((p, i) => (
          <Pressable key={p.uri} onPress={() => setPhotos((all) => all.filter((_, j) => j !== i))} accessibilityLabel="Удалить фото">
            <Image source={{ uri: p.uri }} style={styles.photo} contentFit="cover" />
            <View style={styles.remove}>
              <Ionicons name="close" size={14} color="#fff" />
            </View>
          </Pressable>
        ))}
        {photos.length < maxPhotos ? (
          <Pressable style={[styles.photo, styles.addPhoto]} onPress={pick} accessibilityLabel="Добавить фото">
            <Ionicons name="camera" size={28} color={colors.accent} />
            <Text variant="caption" tone="muted">Фото {photos.length}/{maxPhotos}</Text>
          </Pressable>
        ) : null}
        {video ? (
          <Pressable onPress={() => setVideo(null)} accessibilityLabel="Удалить видео">
            <View style={[styles.photo, styles.addPhoto, styles.videoTile]}>
              <Ionicons name="videocam" size={28} color={colors.accent} />
              <Text variant="caption" tone="muted">{video.durationSeconds ? `${video.durationSeconds} сек` : 'Видео'}</Text>
            </View>
            <View style={styles.remove}>
              <Ionicons name="close" size={14} color="#fff" />
            </View>
          </Pressable>
        ) : (
          <Pressable
            style={[styles.photo, styles.addPhoto, !videoAllowed && styles.locked]}
            onPress={pickVideo}
            accessibilityLabel={videoAllowed ? 'Добавить видео' : 'Видео доступно на тарифе Про'}>
            <Ionicons name={videoAllowed ? 'videocam' : 'lock-closed'} size={24} color={videoAllowed ? colors.accent : colors.textMuted} />
            <Text variant="caption" tone="muted" style={styles.tileText}>{videoAllowed ? `Видео до ${maxVideoSeconds} сек` : 'Видео в «Про»'}</Text>
          </Pressable>
        )}
      </ScrollView>
      <Text variant="caption" tone="muted" style={styles.photoHint}>
        Тариф «{plan?.plan.name ?? 'Старт'}»: до {maxPhotos} фото{videoAllowed ? ' и одно видео' : ''}.
      </Text>

      <View style={styles.form}>
        <Input label="Название" value={title} onChangeText={setTitle} placeholder="Например: 25 белых роз" maxLength={80} />
        <Input label="Состав" value={composition} onChangeText={setComposition} placeholder="Розы, эвкалипт, упаковка" maxLength={200} />
        <View style={styles.two}>
          <View style={styles.flex}>
            <Input label="Цена, сом" value={price} onChangeText={setPrice} keyboardType="number-pad" />
          </View>
          <View style={styles.flex}>
            <Input label="Старая цена" value={oldPrice} onChangeText={setOldPrice} keyboardType="number-pad" />
          </View>
          <View style={styles.qty}>
            <Input label="Кол-во" value={quantity} onChangeText={setQuantity} keyboardType="number-pad" />
          </View>
        </View>

        <Text variant="label" tone="muted">Состояние</Text>
        <View style={styles.chips}>
          <Chip label="Свежий" selected={condition === 'new'} onPress={() => setCondition('new')} />
          <Chip label="Отличное" selected={condition === 'excellent'} onPress={() => setCondition('excellent')} />
          <Chip label="Хорошее" selected={condition === 'good'} onPress={() => setCondition('good')} />
        </View>

        <Text variant="label" tone="muted">Получение</Text>
        <View style={styles.chips}>
          <Chip label="Самовывоз" selected={pickup} onPress={() => setPickup(!pickup)} />
          <Chip label="Доставка" selected={delivery} onPress={() => setDelivery(!delivery)} />
        </View>
        {delivery ? <Input label="Стоимость доставки, сом" value={deliveryPrice} onChangeText={setDeliveryPrice} keyboardType="number-pad" /> : null}
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: anonymous }}
          onPress={() => setAnonymous(!anonymous)}
          style={styles.anon}>
          <Ionicons name={anonymous ? 'eye-off' : 'eye'} size={22} color={anonymous ? colors.accent : colors.textMuted} />
          <View style={styles.anonText}>
            <Text variant="heading">Продать анонимно</Text>
            <Text variant="caption" tone="muted">
              {anonymous ? 'Покупатель увидит «Анонимный продавец» вместо вашего имени' : `В объявлении будет видно имя «${seller.name}»`}
            </Text>
          </View>
          <View style={[styles.toggle, anonymous && styles.toggleOn]}>
            <View style={[styles.knob, anonymous && styles.knobOn]} />
          </View>
        </Pressable>

        {groups.map((g) =>
          g.items.length ? (
            <View key={g.title} style={styles.group}>
              <Text variant="label" tone="muted">{g.title}</Text>
              <View style={styles.chips}>
                {g.items.map((t) => (
                  <Chip key={t.id} label={t.name} selected={selected.includes(t.id)} onPress={() => toggle(t.id)} />
                ))}
              </View>
            </View>
          ) : null,
        )}

        <Input label="Описание (необязательно)" value={description} onChangeText={setDescription} multiline maxLength={1000} />
        {error ? <Text tone="danger">{error}</Text> : null}
        <Button title={editId ? 'Сохранить и отправить на проверку' : 'Отправить на проверку'} onPress={submit} loading={busy} disabled={!pickup && !delivery} />
      </View>
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  anon: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg },
  anonText: { flex: 1, gap: 2 },
  toggle: { width: 46, height: 28, borderRadius: 14, backgroundColor: colors.border, padding: 3, justifyContent: 'center' },
  toggleOn: { backgroundColor: colors.accent },
  knob: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.text },
  knobOn: { alignSelf: 'flex-end', backgroundColor: colors.accentText },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  sellerRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.xs, marginBottom: space.lg },
  sellerName: { flexShrink: 1 },
  list: { marginTop: space.xl, gap: space.sm },
  item: { gap: space.xs },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface },
  rowText: { flex: 1, gap: 2 },
  thumb: { width: 56, height: 70, borderRadius: radius.md, backgroundColor: colors.surfaceRaised },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginTop: 4 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  badge: { borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2, backgroundColor: colors.surfaceRaised },
  badgeActive: { backgroundColor: colors.accent },
  form: { gap: space.md, marginTop: space.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  group: { gap: space.sm },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.md },
  photos: { gap: space.sm },
  photo: { width: 96, height: 120, borderRadius: radius.md, backgroundColor: colors.surface },
  addPhoto: { alignItems: 'center', justifyContent: 'center', gap: 4, borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed' },
  remove: { position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center' },
  two: { flexDirection: 'row', gap: space.sm },
  flex: { flex: 1 },
  qty: { width: 80 },
  plan: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, marginBottom: space.md },
  planText: { flex: 1, gap: 2 },
  limitNote: { marginTop: space.sm },
  videoTile: { borderStyle: 'solid', borderColor: colors.accent },
  locked: { opacity: 0.6 },
  tileText: { textAlign: 'center', paddingHorizontal: 4 },
  photoHint: { marginTop: space.sm },
}));
