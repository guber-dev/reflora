// Design kit «Близкие»: saved people to send gifts to. Their name, phone and address are offered at checkout.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { Button, Text } from '@/components/ui';
import { type GiftContact, myGiftContacts } from '@/lib/gifts';
import { makeStyles, useColors } from '@/theme/theme';
import { t, useT } from '@/lib/i18n';

export default function RecipientsScreen() {
  const t = useT();
  const styles = useStyles();
  const colors = useColors();
  const [list, setList] = useState<GiftContact[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      myGiftContacts().then(setList).catch(() => setList([]));
    }, []),
  );

  const back = () => (router.canGoBack() ? router.back() : router.replace('/profile'));
  const add = () => router.push('/recipient-edit');

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Назад')} onPress={back} style={styles.round} hitSlop={6}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text variant="heading" style={styles.headTitle}>{t('Близкие')}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Добавить контакт')} onPress={add} style={styles.round} hitSlop={6}>
          <Ionicons name="person-add-outline" size={20} color={colors.text} />
        </Pressable>
      </View>
      {list === null ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <Text tone="muted" style={styles.lead}>{t('Сохрани контакты, чтобы в следующий раз не вводить всё заново')}</Text>
          {list.map((c) => (
            <Pressable
              key={c.id}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/recipient-edit', params: { id: c.id } })}
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
              <Avatar name={c.name} size={44} />
              <View style={styles.rowText}>
                <Text variant="label" numberOfLines={1}>{c.name}</Text>
                {c.phone || c.address_line ? (
                  <Text variant="caption" tone="muted" numberOfLines={1}>{c.phone || c.address_line}</Text>
                ) : null}
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
            </Pressable>
          ))}
          {!list.length ? <Text tone="muted" style={styles.empty}>{t('Пока никого нет. Добавь маму, друга или вторую половинку')}</Text> : null}
          <Button title={t('Добавить контакт')} variant="secondary" icon={<Ionicons name="add" size={19} color={colors.text} />} onPress={add} style={styles.add} />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.bg },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 13, minHeight: 61 },
  headTitle: { flex: 1, textAlign: 'center', fontSize: 17.5 },
  round: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 18, paddingBottom: 24 },
  lead: { marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  rowText: { flex: 1, gap: 2 },
  empty: { marginVertical: 18, textAlign: 'center' },
  add: { marginTop: 16 },
}));
