// Design kit «Новая дата» / «Важная дата»: occasion, day and month, who it is for, yearly, reminder lead.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ChoiceRow } from '@/components/choice-row';
import { Toggle } from '@/components/toggle';
import { Button, Chip, Input, Text } from '@/components/ui';
import { daysInMonth, deleteSpecialDate, HOLIDAYS, type HolidayRule, LEADS, MONTHS, MONTHS_SHORT, mySpecialDates, nextRuleDate, saveSpecialDate, type SpecialDate, todayIso } from '@/lib/dates';
import { type GiftContact, myGiftContacts } from '@/lib/gifts';
import { ensurePush } from '@/lib/push';
import { showToast } from '@/lib/toast';
import { makeStyles, useColors } from '@/theme/theme';
import { t, useT } from '@/lib/i18n';

const pad = (n: number) => String(n).padStart(2, '0');

export default function DateEditScreen() {
  const t = useT();
  const styles = useStyles();
  const colors = useColors();
  const { id, contact } = useLocalSearchParams<{ id?: string; contact?: string }>();
  const [ready, setReady] = useState(!id);
  const [old, setOld] = useState<SpecialDate | null>(null);
  const [contacts, setContacts] = useState<GiftContact[]>([]);
  const today = todayIso();
  const [name, setName] = useState('');
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [month, setMonth] = useState(Number(today.slice(5, 7)) - 1);
  const [day, setDay] = useState(Number(today.slice(8, 10)));
  const [yearly, setYearly] = useState(true);
  const [remind, setRemind] = useState(true);
  const [lead, setLead] = useState<SpecialDate['lead_days']>(3);
  const [contactId, setContactId] = useState<string | null>(contact ?? null);
  const [rule, setRule] = useState<HolidayRule | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    myGiftContacts().then(setContacts).catch(() => undefined);
    if (!id) return;
    mySpecialDates()
      .then((all) => {
        const d = all.find((x) => x.id === id) ?? null;
        setOld(d);
        if (d) {
          const [y, m, dd] = d.on_date.split('-').map(Number);
          setName(d.name);
          setYear(y);
          setMonth(m - 1);
          setDay(dd);
          setYearly(d.yearly);
          setRemind(d.remind);
          setLead(d.lead_days);
          setContactId(d.contact_id);
          setRule(d.rule ?? null);
        }
      })
      .catch(() => undefined)
      .finally(() => setReady(true));
  }, [id]);

  const thisYear = Number(today.slice(0, 4));
  const maxDay = daysInMonth(yearly ? 2024 : year, month); // a leap year lets a yearly date be 29 Feb
  const dd = Math.min(day, maxDay);
  // a moving holiday keeps its rule and stores the next occurrence (the server recounts it every year)
  const ruleNext = rule ? nextRuleDate(rule) : null;
  const ruleKnown = !!ruleNext;
  const onDate = ruleNext ? ruleNext : `${yearly ? 2000 : year}-${pad(month + 1)}-${pad(dd)}`;
  const invalid = !name.trim() || (!!rule && !ruleKnown) || (!rule && !yearly && onDate < today);

  function pickHoliday(h: (typeof HOLIDAYS)[number]) {
    setName(t(h.name));
    setYearly(true);
    setRule(h.rule ?? null);
    if (h.month !== undefined && h.day !== undefined) {
      setMonth(h.month);
      setDay(h.day);
    }
  }
  const back = () => (router.canGoBack() ? router.back() : router.replace('/dates'));

  async function save() {
    setBusy(true);
    try {
      // a yearly date is stored in 2000 (a leap year): only day and month matter
      await saveSpecialDate({ id: old?.id, name, on_date: onDate, yearly: rule ? true : yearly, remind, lead_days: lead, contact_id: contactId, rule });
      showToast('Дата сохранена');
      if (remind) ensurePush(true);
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
    await deleteSpecialDate(old.id).catch(() => undefined);
    showToast('Дата удалена');
    back();
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Назад')} onPress={back} style={styles.round} hitSlop={6}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text variant="heading" style={styles.headTitle}>{old ? t('Важная дата') : t('Новая дата')}</Text>
        <View style={styles.headSpacer} />
      </View>
      {!ready ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {!old ? (
            <>
              <Text variant="label" style={styles.step}>{t('Праздники')}</Text>
              <View style={styles.chipsWrap}>
                {HOLIDAYS.map((h) => (
                  <Chip key={h.name} label={t(h.name)} selected={name === t(h.name)} onPress={() => pickHoliday(h)} />
                ))}
              </View>
            </>
          ) : null}
          <Input label={t('Повод')} placeholder={t('Например, наша годовщина')} maxLength={42} value={name} onChangeText={setName} />

          {rule ? (
            <>
              <Text variant="label" style={styles.step}>
                {t('Дата')}
                {ruleKnown ? ` · ${Number(onDate.slice(8, 10))} ${MONTHS[Number(onDate.slice(5, 7)) - 1]} ${onDate.slice(0, 4)}` : ''}
              </Text>
              <Text variant="caption" tone="muted">
                {!ruleKnown
                  ? t('Дата пока неизвестна')
                  : rule === 'mothers_day_kg'
                    ? t('Третье воскресенье мая, дата меняется каждый год. Напомним вовремя')
                    : t('Дата меняется каждый год. Указана примерно, точный день объявляет муфтият')}
              </Text>
              <Pressable accessibilityRole="button" onPress={() => setRule(null)} hitSlop={6}>
                <Text variant="caption" tone="accent">{t('Указать дату вручную')}</Text>
              </Pressable>
            </>
          ) : (
          <>
          <Text variant="label" style={styles.step}>{t('Дата')} · {dd} {MONTHS[month]}{yearly ? '' : ` ${year}`}</Text>
          <View style={styles.months}>
            {MONTHS_SHORT.map((m, i) => (
              <Chip key={m} label={m} selected={i === month} onPress={() => setMonth(i)} style={styles.month} />
            ))}
          </View>
          <View style={styles.days}>
            {Array.from({ length: maxDay }, (_, i) => i + 1).map((n) => (
              <Pressable
                key={n}
                accessibilityRole="radio"
                accessibilityState={{ checked: n === dd }}
                onPress={() => setDay(n)}
                style={[styles.day, n === dd && styles.dayOn]}>
                <Text variant="label" style={n === dd ? styles.dayOnText : undefined}>{n}</Text>
              </Pressable>
            ))}
          </View>
          {!yearly ? (
            <View style={styles.chipsWrap}>
              {[thisYear, thisYear + 1].map((y) => (
                <Chip key={y} label={String(y)} selected={y === year} onPress={() => setYear(y)} />
              ))}
            </View>
          ) : null}
          {!yearly && onDate < today ? <Text variant="caption" tone="danger">{t('Эта дата уже прошла')}</Text> : null}
          </>
          )}

          <Text variant="label" style={styles.step}>{t('Для кого')}</Text>
          <ChoiceRow icon="person-outline" title={t('Без контакта')} active={!contactId} onPress={() => setContactId(null)} />
          {contacts.map((c) => (
            <ChoiceRow key={c.id} icon="heart-outline" title={c.name} sub={c.phone} active={contactId === c.id} onPress={() => setContactId(c.id)} />
          ))}

          {!rule ? (
            <View style={styles.toggleRow}>
              <Text variant="label">{t('Каждый год')}</Text>
              <Toggle label={t('Каждый год')} value={yearly} onChange={setYearly} />
            </View>
          ) : null}
          <View style={styles.toggleRow}>
            <Text variant="label">{t('Напомнить')}</Text>
            <Toggle label={t('Напомнить')} value={remind} onChange={setRemind} />
          </View>
          {remind ? (
            <View style={styles.chipsWrap}>
              {LEADS.map((l) => (
                <Chip key={l.days} label={l.label} selected={l.days === lead} onPress={() => setLead(l.days)} />
              ))}
            </View>
          ) : null}

          {old ? (
            <>
              <ChoiceRow icon="gift-outline" title={t('Выбрать подарок')} chevron onPress={() => router.push('/catalog')} />
              <Pressable accessibilityRole="button" onPress={remove} style={styles.remove} hitSlop={6}>
                <Ionicons name="trash-outline" size={17} color={colors.danger} />
                <Text variant="label" tone="danger">{confirm ? t('Да, удалить дату') : t('Удалить дату')}</Text>
              </Pressable>
            </>
          ) : null}
        </ScrollView>
      )}
      <View style={styles.footer}>
        <Button title={t('Сохранить')} onPress={save} disabled={invalid || !ready} loading={busy} />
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
  scroll: { paddingHorizontal: 18, paddingBottom: 24, gap: 6 },
  step: { marginTop: 16, marginBottom: 2 },
  months: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  month: { width: '22%', alignItems: 'center' },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  day: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  dayOn: { backgroundColor: colors.text },
  dayOnText: { color: colors.bg },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, marginTop: 6 },
  remove: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 22, alignSelf: 'center' },
  footer: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 12 },
}));
