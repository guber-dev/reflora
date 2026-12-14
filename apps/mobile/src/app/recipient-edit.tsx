// Design kit «Контакт» / «Новый контакт»: name, phone, address in Bishkek; shortcuts to a gift and an important date.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { ChoiceRow } from '@/components/choice-row';
import { Button, Input, Text } from '@/components/ui';
import { deleteGiftContact, type GiftContact, myGiftContacts, saveGiftContact } from '@/lib/gifts';
import { showToast } from '@/lib/toast';
import { makeStyles, useColors } from '@/theme/theme';

export default function RecipientEditScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [old, setOld] = useState<GiftContact | null>(null);
  const [ready, setReady] = useState(!id);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+996 ');
  const [address, setAddress] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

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
  }, [id]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/recipients'));
  const digits = phone.replace(/\D/g, '').length;
  const phoneOk = digits <= 3 || (/^\+?[\d() -]+$/.test(phone.trim()) && digits >= 9);
  const valid = !!name.trim() && phoneOk;

  async function save() {
    setBusy(true);
    try {
      await saveGiftContact({ id: old?.id, name, phone: digits > 3 ? phone : null, address_line: address, comment });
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
        <Pressable accessibilityRole="button" accessibilityLabel="Назад" onPress={back} style={styles.round} hitSlop={6}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text variant="heading" style={styles.headTitle}>{old ? 'Контакт' : 'Новый контакт'}</Text>
        <View style={styles.headSpacer} />
      </View>
      {!ready ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.avatar}>
            <Avatar name={name || '?'} size={72} />
          </View>
          {old ? (
            <Button
              title="Выбрать подарок"
              variant="secondary"
              icon={<Ionicons name="gift-outline" size={19} color={colors.text} />}
              onPress={() => router.push('/catalog')}
            />
          ) : null}
          <Input label="Имя" placeholder="Как зовут близкого?" maxLength={30} value={name} onChangeText={setName} />
          <Input label="Номер телефона" placeholder="+996 000 00 00 00" maxLength={22} keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
          {!phoneOk ? <Text variant="caption" tone="danger">Проверь номер: нужно не меньше 9 цифр</Text> : null}
          <Input label="Адрес в Бишкеке" placeholder="Улица, дом, квартира" maxLength={120} value={address} onChangeText={setAddress} />
          <Input label="Подсказка курьеру" placeholder="Домофон, этаж" maxLength={120} value={comment} onChangeText={setComment} />
          {old ? (
            <>
              <ChoiceRow icon="calendar-outline" title="Добавить важную дату" chevron onPress={() => router.push({ pathname: '/date-edit', params: { contact: old.id } })} />
              <Pressable accessibilityRole="button" onPress={remove} style={styles.remove} hitSlop={6}>
                <Ionicons name="trash-outline" size={17} color={colors.danger} />
                <Text variant="label" tone="danger">{confirm ? 'Да, удалить контакт' : 'Удалить контакт'}</Text>
              </Pressable>
            </>
          ) : null}
        </ScrollView>
      )}
      <View style={styles.footer}>
        <Button title="Сохранить" onPress={save} disabled={!valid || !ready} loading={busy} />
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
  scroll: { paddingHorizontal: 18, paddingBottom: 24, gap: 10 },
  avatar: { alignItems: 'center', marginVertical: 8 },
  remove: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 22, alignSelf: 'center' },
  footer: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 12 },
}));
