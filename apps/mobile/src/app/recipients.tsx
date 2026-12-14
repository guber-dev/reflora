import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { EmptyState } from '@/components/empty-state';
import { Button, backButtonStyle, Input, Screen, Text } from '@/components/ui';
import { deleteGiftContact, type GiftContact, myGiftContacts, saveGiftContact } from '@/lib/gifts';
import { radius, space } from '@/theme/tokens';
import { makeStyles } from '@/theme/theme';

/** People the user sends gifts to: mom, girlfriend. Their name, phone and address are offered at checkout. */
export default function RecipientsScreen() {
  const styles = useStyles();
  const [list, setList] = useState<GiftContact[] | null>(null);
  const [edit, setEdit] = useState<Partial<GiftContact> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    myGiftContacts().then(setList).catch(() => setList([]));
  }, []);
  useFocusEffect(load);

  async function save() {
    if (!edit?.name?.trim()) return setError('Укажите имя');
    try {
      await saveGiftContact({ id: edit.id, name: edit.name, phone: edit.phone, address_line: edit.address_line, comment: edit.comment });
      setEdit(null);
      setError(null);
      load();
    } catch {
      setError('Не получилось сохранить');
    }
  }

  return (
    <Screen scroll edges={['top', 'bottom']}>
      <Button title="Назад" variant="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={backButtonStyle} />
      <Text variant="title">Кому дарю</Text>
      <Text tone="muted" style={styles.sub}>Мама, девушка, друг. При оформлении подарка выберете человека одним нажатием.</Text>

      {edit ? (
        <View style={styles.card}>
          <Input label="Имя" value={edit.name ?? ''} onChangeText={(v) => setEdit({ ...edit, name: v })} placeholder="Мама" />
          <Input label="Телефон" value={edit.phone ?? ''} onChangeText={(v) => setEdit({ ...edit, phone: v })} keyboardType="phone-pad" />
          <Input label="Адрес" value={edit.address_line ?? ''} onChangeText={(v) => setEdit({ ...edit, address_line: v })} placeholder="ул. Киевская 95, кв. 12" />
          <Input label="Подсказка курьеру" value={edit.comment ?? ''} onChangeText={(v) => setEdit({ ...edit, comment: v })} placeholder="домофон, этаж" />
          {error ? <Text tone="danger">{error}</Text> : null}
          <Button title="Сохранить" onPress={save} />
          <Button title="Отмена" variant="secondary" onPress={() => setEdit(null)} />
        </View>
      ) : (
        <Button title="Добавить получателя" onPress={() => setEdit({})} style={styles.add} />
      )}

      {list && !list.length && !edit ? (
        <EmptyState icon="heart" title="Пока никого нет" text="Добавьте близких, чтобы дарить в пару нажатий." />
      ) : null}
      {(list ?? []).map((c) => (
        <View key={c.id} style={styles.card}>
          <Text variant="heading">{c.name}</Text>
          {c.phone ? <Text tone="muted">{c.phone}</Text> : null}
          {c.address_line ? <Text tone="muted">{c.address_line}</Text> : null}
          <View style={styles.actions}>
            <Button title="Изменить" variant="secondary" onPress={() => setEdit(c)} />
            <Button title="Удалить" variant="ghost" onPress={() => deleteGiftContact(c.id).then(load)} />
          </View>
        </View>
      ))}
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  sub: { marginTop: space.xs, marginBottom: space.lg },
  add: { marginBottom: space.lg },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.sm, marginBottom: space.md },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
}));
