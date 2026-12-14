import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { ListingTile } from '@/components/listing-tile';
import { Button, backButtonStyle, Chip, Input, Screen, Text } from '@/components/ui';
import { config } from '@/lib/config';
import {
  addToWishlist, createWishlist, deleteWishlist, fetchCardsByIds, myWishlists, removeFromWishlist, updateWishlist,
  type Wishlist, wishlistListingIds, wishlistUrl,
} from '@/lib/gifts';
import { fetchFavorites, type ListingCard } from '@/lib/listings';
import { mySavedAddresses, type SavedAddress, syncAddresses } from '@/lib/onboarding';
import { shareLink, shareUrl } from '@/lib/share';
import { showToast } from '@/lib/toast';
import { radius, space } from '@/theme/tokens';
import { makeStyles } from '@/theme/theme';

/** Several wishlists (for me, birthday, ...). Each can be linked to its own delivery address, hidden from the giver. */
export default function WishlistsScreen() {
  const styles = useStyles();
  const [lists, setLists] = useState<Wishlist[] | null>(null);
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [favorites, setFavorites] = useState<ListingCard[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [items, setItems] = useState<ListingCard[]>([]);
  const [picking, setPicking] = useState(false);
  const [newName, setNewName] = useState('');
  const [newAddr, setNewAddr] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [l, a, f] = await Promise.all([myWishlists(), mySavedAddresses(), fetchFavorites().catch(() => [])]);
    setLists(l);
    setAddresses(a);
    setFavorites(f);
  }, []);
  useFocusEffect(
    useCallback(() => {
      load().catch(() => setLists([]));
    }, [load]),
  );

  async function show(w: Wishlist, favs = favorites) {
    setOpen(w.id);
    setPicking(false);
    const ids = await wishlistListingIds(w, favs.map((f) => f.id));
    setItems(w.is_default ? favs : await fetchCardsByIds(ids));
  }

  async function create() {
    if (newName.trim().length < 2) return setError('Дайте списку название');
    setError(null);
    try {
      await createWishlist(newName);
      setNewName('');
      await load();
    } catch {
      setError('Не получилось создать список');
    }
  }

  async function patch(w: Wishlist, p: Partial<Pick<Wishlist, 'name' | 'address_id' | 'hide_address'>>) {
    await updateWishlist(w.id, p);
    await load();
  }

  async function addAddress(w: Wishlist) {
    if (newAddr.trim().length < 5) return setError('Укажите адрес: улица, дом, квартира');
    setError(null);
    const before = await mySavedAddresses();
    await syncAddresses(before, [...before.map((b) => ({ key: b.id, id: b.id, label: b.label, address_line: b.address_line, comment: b.comment ?? '' })), { key: 'new', label: 'Адрес', address_line: newAddr, comment: '' }]);
    const after = await mySavedAddresses();
    const created = after.find((a) => !before.some((b) => b.id === a.id));
    setNewAddr('');
    if (created) await updateWishlist(w.id, { address_id: created.id });
    await load();
  }

  async function share(w: Wishlist) {
    const text = `Мой вишлист «${w.name}» во Flava`;
    const r = w.is_default || !w.share_code ? await shareLink('favorites', null, text).catch(() => null) : await shareUrl(wishlistUrl(config.appUrl, w.share_code), text).catch(() => null);
    if (r === 'copied') showToast('Ссылка скопирована');
  }

  async function toggleItem(w: Wishlist, c: ListingCard) {
    const has = items.some((i) => i.id === c.id);
    if (has) await removeFromWishlist(w.id, c.id);
    else await addToWishlist(w.id, c.id);
    await show(w);
    setPicking(true);
  }

  return (
    <Screen scroll edges={['top', 'bottom']}>
      <Button title="Назад" variant="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={backButtonStyle} />
      <Text variant="title">Мои вишлисты</Text>
      <Text tone="muted" style={styles.sub}>Для каждого списка можно выбрать свой адрес доставки. Даритель его не увидит: букет привезут по адресу, который знает только магазин.</Text>

      {(lists ?? []).map((w) => {
        const isOpen = open === w.id;
        const addr = addresses.find((a) => a.id === w.address_id);
        return (
          <View key={w.id} style={styles.card}>
            <Text variant="heading" onPress={() => (isOpen ? setOpen(null) : show(w))}>{w.name} {isOpen ? '▲' : '▼'}</Text>
            <Text variant="caption" tone="muted">{addr ? `Адрес: ${addr.label} · ${addr.address_line}` : 'Адрес не выбран: даритель введёт адрес сам'}</Text>
            {isOpen ? (
              <View style={styles.block}>
                {!w.is_default ? <Input label="Название" defaultValue={w.name} onEndEditing={(e) => e.nativeEvent.text.trim() && patch(w, { name: e.nativeEvent.text.trim() })} /> : null}
                <Text variant="label" tone="muted">Адрес доставки подарков из этого списка</Text>
                <View style={styles.row}>
                  <Chip label="Без адреса" selected={!w.address_id} onPress={() => patch(w, { address_id: null })} />
                  {addresses.map((a) => (
                    <Chip key={a.id} label={`${a.label} · ${a.address_line}`} selected={w.address_id === a.id} onPress={() => patch(w, { address_id: a.id })} />
                  ))}
                </View>
                <Input label="Новый адрес" value={newAddr} onChangeText={setNewAddr} placeholder="ул. Киевская 95, кв. 12" />
                <Button title="Добавить адрес и выбрать" variant="secondary" onPress={() => addAddress(w).catch(() => setError('Не получилось сохранить адрес'))} />
                <Chip label={w.hide_address ? '✓ Скрывать адрес от дарителя' : 'Скрывать адрес от дарителя'} selected={w.hide_address} onPress={() => patch(w, { hide_address: !w.hide_address })} />
                {!w.hide_address ? <Text variant="caption" tone="faint">Адрес увидят авторизованные, кому вы отправите ссылку.</Text> : null}

                <View style={styles.grid}>
                  {items.map((c) => (
                    <View key={c.id} style={styles.cell}><ListingTile card={c} source="favorites" /></View>
                  ))}
                </View>
                {!items.length ? <Text tone="muted">Список пуст.</Text> : null}
                {!w.is_default ? (
                  <>
                    <Button title={picking ? 'Готово' : 'Добавить из избранного'} variant="secondary" onPress={() => setPicking((v) => !v)} />
                    {picking ? (
                      <View style={styles.row}>
                        {favorites.map((c) => (
                          <Chip key={c.id} label={`${items.some((i) => i.id === c.id) ? '✓ ' : ''}${c.title}`} selected={items.some((i) => i.id === c.id)} onPress={() => toggleItem(w, c)} />
                        ))}
                        {!favorites.length ? <Text tone="muted">В избранном пусто: смахните букет вправо в ленте.</Text> : null}
                      </View>
                    ) : null}
                  </>
                ) : (
                  <Text variant="caption" tone="faint">Основной список состоит из букетов, которые вы смахнули вправо.</Text>
                )}
                <Button title="Поделиться списком" onPress={() => share(w)} />
                {!w.is_default ? (
                  <Button title="Удалить список" variant="ghost" onPress={() => deleteWishlist(w.id).then(() => { setOpen(null); return load(); })} />
                ) : null}
              </View>
            ) : null}
          </View>
        );
      })}

      <View style={styles.card}>
        <Input label="Новый список" value={newName} onChangeText={setNewName} placeholder="На день рождения" />
        {error ? <Text tone="danger">{error}</Text> : null}
        <Button title="Создать список" onPress={create} />
      </View>
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  sub: { marginTop: space.xs, marginBottom: space.lg },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.sm, marginBottom: space.md },
  block: { gap: space.md, marginTop: space.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  cell: { width: '47%' },
}));
