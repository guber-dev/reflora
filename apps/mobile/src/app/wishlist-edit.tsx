// New or edited wishlist (design kit 09 · collection, 10 · chooseAddress): name, delivery address hidden
// from the giver, which wishes go into the list. For the main list only the address is chosen.
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ChoiceRow, placeIcon } from '@/components/choice-row';
import { Button, Input, Text } from '@/components/ui';
import {
  addToWishlist, createWishlist, deleteWishlist, myWishlists, removeFromWishlist, updateWishlist, type Wishlist, wishlistListingIds,
} from '@/lib/gifts';
import { fetchFavorites, type ListingCard, photoUrl } from '@/lib/listings';
import { mySavedAddresses, type SavedAddress, syncAddresses } from '@/lib/onboarding';
import { showToast } from '@/lib/toast';
import { makeStyles, useColors } from '@/theme/theme';
import { t, useT } from '@/lib/i18n';

export default function WishlistEditScreen() {
  const t = useT();
  const styles = useStyles();
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [current, setCurrent] = useState<Wishlist | null | undefined>(undefined);
  const [favorites, setFavorites] = useState<ListingCard[]>([]);
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [name, setName] = useState('');
  const [addressId, setAddressId] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [before, setBefore] = useState<string[]>([]);
  const [newAddr, setNewAddr] = useState('');
  const [adding, setAdding] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const [lists, favs, addrs] = await Promise.all([myWishlists(), fetchFavorites().catch(() => []), mySavedAddresses()]);
      const w = lists.find((l) => l.id === id) ?? null;
      setFavorites(favs);
      setAddresses(addrs);
      setCurrent(w);
      setName(w?.name ?? '');
      setAddressId(w ? w.address_id : (addrs[0]?.id ?? null));
      if (w && !w.is_default) {
        const ids = await wishlistListingIds(w, []);
        setPicked(ids);
        setBefore(ids);
      }
    })().catch(() => setCurrent(null));
  }, [id]);

  const main = !!current?.is_default;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/likes'));

  async function addAddress() {
    if (newAddr.trim().length < 5) return showToast('Укажи адрес: улица, дом, квартира');
    const was = await mySavedAddresses();
    await syncAddresses(was, [
      ...was.map((b) => ({ key: b.id, id: b.id, label: b.label, address_line: b.address_line, comment: b.comment ?? '' })),
      { key: 'new', label: t('Адрес'), address_line: newAddr, comment: '' },
    ]);
    const now = await mySavedAddresses();
    const created = now.find((a) => !was.some((b) => b.id === a.id));
    setAddresses(now);
    if (created) setAddressId(created.id);
    setNewAddr('');
    setAdding(false);
  }

  async function save() {
    setBusy(true);
    try {
      let listId = current?.id;
      if (!listId) listId = await createWishlist(name);
      // The giver sees only the city: the address always stays hidden (design kit).
      await updateWishlist(listId, { ...(main ? {} : { name: name.trim() }), address_id: addressId, hide_address: true });
      if (!main) {
        for (const l of picked.filter((x) => !before.includes(x))) await addToWishlist(listId, l);
        for (const l of before.filter((x) => !picked.includes(x))) await removeFromWishlist(listId, l);
      }
      showToast(main ? t('Адрес сохранён') : t('Список сохранён'));
      back();
    } catch {
      showToast('Не получилось сохранить, попробуй ещё раз');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!current) return;
    if (!confirm) return setConfirm(true);
    await deleteWishlist(current.id).catch(() => undefined);
    showToast('Список удалён, желания сохранены');
    back();
  }

  const title = main ? t('Адрес вишлиста') : current ? t('Изменить список') : t('Новый список');
  const canSave = main || (name.trim().length > 0 && picked.length > 0);

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Назад')} onPress={back} style={styles.round} hitSlop={6}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text variant="heading" style={styles.headTitle} numberOfLines={1}>{title}</Text>
        <View style={styles.headSpacer} />
      </View>
      {current === undefined ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {!main ? <Input label={t('Название списка')} placeholder={t('Например, день рождения')} value={name} maxLength={24} onChangeText={setName} /> : null}

          <Text variant="heading" style={styles.step}>{t('Адрес для этого списка')}</Text>
          {addresses.map((a) => (
            <ChoiceRow key={a.id} icon={placeIcon(a.label)} title={a.label} sub={a.address_line} active={addressId === a.id} onPress={() => setAddressId(a.id)} />
          ))}
          <ChoiceRow icon="lock-closed-outline" title={t('Без адреса')} sub={t('Даритель укажет адрес сам')} active={!addressId} onPress={() => setAddressId(null)} />
          {adding ? (
            <View style={styles.addBox}>
              <Input placeholder={t('ул. Киевская 95, кв. 12')} value={newAddr} onChangeText={setNewAddr} autoFocus />
              <Button title={t('Добавить и выбрать')} variant="secondary" onPress={() => addAddress().catch(() => showToast('Не получилось сохранить адрес'))} />
            </View>
          ) : (
            <Pressable accessibilityRole="button" onPress={() => setAdding(true)} style={styles.link} hitSlop={6}>
              <Ionicons name="add" size={16} color={colors.accent} />
              <Text variant="label" tone="accent">{t('Добавить адрес')}</Text>
            </Pressable>
          )}
          <View style={styles.info}>
            <Ionicons name="lock-closed" size={16} color={colors.brand} />
            <Text variant="caption" style={styles.infoText}>
              {t('Дарителю будет виден только город, адрес получит магазин')}{current && !main ? t(' · после сохранения поделись новой ссылкой') : ''}
            </Text>
          </View>

          {!main ? (
            <>
              <View style={styles.stepRow}>
                <Text variant="heading">{t('Выбери подарки')}</Text>
                <Text variant="caption" tone="muted">{t('{a} из {b}', { a: picked.length, b: favorites.length })}</Text>
              </View>
              <Text tone="muted" style={styles.note}>{t('По ссылке на этот список будут видны только отмеченные подарки')}</Text>
              {favorites.map((c) => {
                const on = picked.includes(c.id);
                return (
                  <Pressable
                    key={c.id}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    onPress={() => setPicked(on ? picked.filter((x) => x !== c.id) : [...picked, c.id])}
                    style={styles.pick}>
                    <Image source={c.photos[0] ? photoUrl(c.photos[0]) : undefined} style={styles.tiny} contentFit="cover" />
                    <Text variant="label" style={styles.pickTitle} numberOfLines={1}>{c.title}</Text>
                    <View style={[styles.check, on && styles.checkOn]}>{on ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}</View>
                  </Pressable>
                );
              })}
              {!favorites.length ? <Text tone="muted">{t('В вишлисте пока пусто: смахни букет вправо в ленте')}</Text> : null}
              {current ? (
                <Pressable accessibilityRole="button" onPress={remove} style={styles.remove} hitSlop={6}>
                  <Ionicons name="trash-outline" size={17} color={colors.danger} />
                  <Text variant="label" tone="danger">{confirm ? t('Да, удалить список') : t('Удалить список')}</Text>
                </Pressable>
              ) : null}
            </>
          ) : null}
        </ScrollView>
      )}
      <View style={styles.footer}>
        <Button title={t('Сохранить')} onPress={save} disabled={!canSave || current === undefined} loading={busy} />
      </View>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.bg },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 13, minHeight: 61 },
  headTitle: { flex: 1, textAlign: 'center', fontSize: 17.5 },
  headSpacer: { width: 42, height: 42 },
  round: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 18, paddingBottom: 24, gap: 4 },
  step: { marginTop: 18, marginBottom: 4 },
  stepRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 22 },
  note: { marginBottom: 4 },
  addBox: { gap: 8, marginTop: 6 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 8 },
  info: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.accentSoft, borderRadius: 14, padding: 12, marginTop: 6 },
  infoText: { flex: 1 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  tiny: { width: 46, height: 46, borderRadius: 12, backgroundColor: colors.surface },
  pickTitle: { flex: 1 },
  check: { width: 26, height: 26, borderRadius: 13, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  remove: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 22, alignSelf: 'center' },
  footer: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 12 },
}));
