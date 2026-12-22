// Design kit «Контакт» / «Новый контакт»: name, phone, address in Bishkek; shortcuts to a gift and an important date.
// A contact saved from a wishlist link: the name is only my label for them (they never see it), their Flava name
// and photo are shown under it, and their wishlist opens from here.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { ChoiceRow } from '@/components/choice-row';
import { PhoneInput, phoneValid, phoneValue } from '@/components/phone-input';
import { Button, Input, Text } from '@/components/ui';
import { deleteGiftContact, type GiftContact, myGiftContacts, myReceivedWishlists, type ReceivedPerson, saveGiftContact } from '@/lib/gifts';
import { showToast } from '@/lib/toast';
import { makeStyles, useColors } from '@/theme/theme';
import { t, useT } from '@/lib/i18n';

export default function RecipientEditScreen() {
  const t = useT();
  const styles = useStyles();
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [old, setOld] = useState<GiftContact | null>(null);
  const [ready, setReady] = useState(!id);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [person, setPerson] = useState<ReceivedPerson | null>(null);

  useEffect(() => {
    if (!id) return;
    myGiftContacts()
      .then((all) => {
        const c = all.find((x) => x.id === id) ?? null;
        setOld(c);
        if (c) {
          setName(c.name);
          setPhone(c.phone ?? '');
          setAddress(c.address_line ?? '');
          setComment(c.comment ?? '');
        }
      })
      .catch(() => undefined)
      .finally(() => setReady(true));
    myReceivedWishlists()
      .then((all) => setPerson(all.find((p) => p.contact_id === id) ?? null))
      .catch(() => undefined);
  }, [id]);
  const wishlist = person?.lists[0] ?? null;
  const openWishlist = () => wishlist && router.push({ pathname: '/wishlist/[code]', params: { code: wishlist.code } });

  const back = () => (router.canGoBack() ? router.back() : router.replace('/recipients'));
  const phoneOk = phoneValid(phone);
  const valid = !!name.trim() && phoneOk;

  async function save() {
    setBusy(true);
    try {
      await saveGiftContact({ id: old?.id, name, phone: phoneValue(phone), address_line: address, comment });
      showToast('Контакт сохранён');
      back();
    } catch {
      showToast('Не получилось сохранить, попробуй ещё раз');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!old) return;
    if (!confirm) return setConfirm(true);
    await deleteGiftContact(old.id).catch(() => undefined);
    showToast('Контакт удалён');
    back();
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Назад')} onPress={back} style={styles.round} hitSlop={6}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text variant="heading" style={styles.headTitle}>{old ? t('Контакт') : t('Новый контакт')}</Text>
        <View style={styles.headSpacer} />
      </View>
      {!ready ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.avatar}>
            <Avatar path={person?.avatar_path} name={name || '?'} size={72} />
          </View>
          {old ? (
            <Button
              title={t('Выбрать подарок')}
              variant="secondary"
              icon={<Ionicons name="gift-outline" size={19} color={colors.text} />}
              onPress={() => (wishlist ? openWishlist() : router.push('/catalog'))}
            />
          ) : null}
          <Input label={person ? t('Как ты его зовёшь') : t('Имя')} placeholder={t('Как зовут близкого?')} maxLength={30} value={name} onChangeText={setName} />
          {person?.owner_name ? (
            <Text variant="caption" tone="muted" style={styles.flavaName}>{t('Во Flava: {name}. Твою подпись видишь только ты', { name: person.owner_name })}</Text>
          ) : null}
          <PhoneInput label={t('Номер телефона')} value={phone} onChange={setPhone} />
          <Input label={t('Адрес в Бишкеке')} placeholder={t('Улица, дом, квартира')} maxLength={120} value={address} onChangeText={setAddress} />
          <Input label={t('Подсказка курьеру')} placeholder={t('Домофон, этаж')} maxLength={120} value={comment} onChangeText={setComment} />
          {!person && (!phoneValid(phone) || address.trim().length < 5) ? (
            <Text variant="caption" tone="muted">{t('Телефон и адрес нужны для доставки. Можно оставить пустыми и указать при заказе')}</Text>
          ) : null}
          {old ? (
            <>
              {wishlist && person ? (
                <ChoiceRow
                  icon="heart-outline"
                  title={`${t('Вишлист')} · ${person.items}`}
                  sub={person.lists.map((l) => l.list_name).join(', ')}
                  chevron
                  onPress={openWishlist}
                />
              ) : null}
              <ChoiceRow icon="calendar-outline" title={t('Добавить важную дату')} chevron onPress={() => router.push({ pathname: '/date-edit', params: { contact: old.id } })} />
              <Pressable accessibilityRole="button" onPress={remove} style={styles.remove} hitSlop={6}>
                <Ionicons name="trash-outline" size={17} color={colors.danger} />
                <Text variant="label" tone="danger">{confirm ? t('Да, удалить контакт') : t('Удалить контакт')}</Text>
              </Pressable>
            </>
          ) : null}
        </ScrollView>
      )}
      <View style={styles.footer}>
        <Button title={t('Сохранить')} onPress={save} disabled={!valid || !ready} loading={busy} />
      </View>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => ({
  flavaName: { marginTop: -6, marginBottom: 10, marginLeft: 4 },
  root: { flex: 1, backgroundColor: colors.bg },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 13, minHeight: 61 },
  headTitle: { flex: 1, textAlign: 'center', fontSize: 17.5 },
  headSpacer: { width: 42, height: 42 },
  round: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 18, paddingBottom: 24, gap: 10 },
  avatar: { alignItems: 'center', marginVertical: 8 },
  remove: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 22, alignSelf: 'center' },
  footer: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 12 },
}));
