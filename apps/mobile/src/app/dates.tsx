// Design kit «Важные даты»: upcoming occasions of close people with a reminder switch on each.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Toggle } from '@/components/toggle';
import { Button, Text } from '@/components/ui';
import { countdown, LEADS, MONTHS_SHORT, mySpecialDates, setDateReminder, type SpecialDate, sortUpcoming } from '@/lib/dates';
import { ensurePush } from '@/lib/push';
import { showToast } from '@/lib/toast';
import { makeStyles, useColors } from '@/theme/theme';
import { t, useT } from '@/lib/i18n';

export default function DatesScreen() {
  const t = useT();
  const styles = useStyles();
  const colors = useColors();
  const [list, setList] = useState<SpecialDate[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      mySpecialDates().then(setList).catch(() => setList([]));
    }, []),
  );

  async function toggle(d: SpecialDate) {
    const remind = !d.remind;
    if (remind) ensurePush(true);
    setList((l) => l?.map((x) => (x.id === d.id ? { ...x, remind } : x)) ?? l);
    await setDateReminder(d.id, remind).catch(() => {
      setList((l) => l?.map((x) => (x.id === d.id ? { ...x, remind: !remind } : x)) ?? l);
      showToast('Не получилось сохранить');
    });
  }

  const back = () => (router.canGoBack() ? router.back() : router.replace('/profile'));

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Назад')} onPress={back} style={styles.round} hitSlop={6}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text variant="heading" style={styles.headTitle}>{t('Важные даты')}</Text>
        <View style={styles.headSpacer} />
      </View>
      {list === null ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <Text tone="muted" style={styles.lead}>{t('Праздники, годовщины и любые другие поводы напомнить о себе')}</Text>
          {sortUpcoming(list).map((d) => {
            const [, mm, dd] = d.next.split('-').map(Number);
            const lead = LEADS.find((l) => l.days === d.lead_days)?.label ?? '';
            return (
              <View key={d.id} style={styles.line}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push({ pathname: '/date-edit', params: { id: d.id } })}
                  style={styles.lineMain}>
                  <View style={styles.dateCard}>
                    <Text style={styles.dateDay}>{dd}</Text>
                    <Text variant="caption" tone="accent" style={styles.dateMonth}>{MONTHS_SHORT[mm - 1]}</Text>
                  </View>
                  <View style={styles.lineText}>
                    <Text variant="label" numberOfLines={1}>{d.name}</Text>
                    <Text variant="caption" tone="muted">
                      {d.remind && d.days >= 0 ? `${t('Напомнить')} · ${lead.toLowerCase()}` : countdown(d.days)}
                    </Text>
                  </View>
                </Pressable>
                <Toggle label={`${t('Напоминание')}: ${d.name}`} value={d.remind} onChange={() => toggle(d)} />
              </View>
            );
          })}
          {!list.length ? <Text tone="muted" style={styles.empty}>{t('Пока ни одной даты. Добавь день рождения мамы или вашу годовщину')}</Text> : null}
          <View style={styles.info}>
            <Ionicons name="notifications" size={16} color={colors.brand} />
            <Text variant="caption" style={styles.infoText}>{t('Напомним пуш-уведомлением, чтобы ты успел выбрать букет')}</Text>
          </View>
        </ScrollView>
      )}
      <View style={styles.footer}>
        <Button title={t('Добавить дату')} icon={<Ionicons name="add" size={21} color="#FFFFFF" />} onPress={() => router.push('/date-edit')} />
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
  scroll: { paddingHorizontal: 18, paddingBottom: 24 },
  lead: { marginBottom: 10 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  lineMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  dateCard: { width: 48, height: 52, borderRadius: 14, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  dateDay: { fontSize: 19, lineHeight: 22, fontWeight: '700' },
  dateMonth: { lineHeight: 14 },
  lineText: { flex: 1, gap: 2 },
  empty: { marginVertical: 18, textAlign: 'center' },
  info: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.accentSoft, borderRadius: 14, padding: 12, marginTop: 14 },
  infoText: { flex: 1 },
  footer: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 12 },
}));
