import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { Button, Chip, Input, Screen, Text } from '@/components/ui';
import { track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { fetchTaxonomy, type Tag } from '@/lib/listings';
import {
  type DraftAddress,
  type Gender,
  myOnboardingTags,
  mySavedAddresses,
  parseBirthDate,
  saveOnboarding,
  type SavedAddress,
  syncAddresses,
} from '@/lib/onboarding';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';
import { t, useT } from '@/lib/i18n';

const ALL_STEPS = ['gender', 'flowers', 'birthday', 'addresses'] as const;
// First run is short: addresses are asked at the first delivery order (and can be edited in the profile).
const FIRST_RUN_STEPS = ALL_STEPS.slice(0, 3);
const PRESET_LABELS = ['Дом', 'Работа'];

let draftSeq = 0;
const newDraft = (label: string): DraftAddress => ({ key: `new-${++draftSeq}`, label, address_line: '', comment: '' });

export default function OnboardingScreen() {
  const t = useT();
  const styles = useStyles();
  const colors = useColors();
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  const editing = edit === '1';
  const { session, profile, refreshProfile } = useAuth();

  const STEPS: readonly (typeof ALL_STEPS)[number][] = editing ? ALL_STEPS : FIRST_RUN_STEPS;
  const [step, setStep] = useState(0);
  // Editing from the profile starts on a summary of what is saved; each row opens just that question.
  const [summary, setSummary] = useState(editing);
  const [ready, setReady] = useState(!editing);
  const [tags, setTags] = useState<Tag[]>([]);
  const [gender, setGender] = useState<Gender | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [day, setDay] = useState('');
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');
  const [saved, setSaved] = useState<SavedAddress[]>([]);
  const [drafts, setDrafts] = useState<DraftAddress[]>(() => [newDraft('Дом')]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchTaxonomy().then(setTags).catch(() => undefined);
  }, []);

  // Editing from the profile: start from the current answers.
  useEffect(() => {
    if (!editing || !session) return;
    (async () => {
      const [tagIds, addresses] = await Promise.all([myOnboardingTags(), mySavedAddresses()]);
      setSelected(tagIds);
      setSaved(addresses);
      if (addresses.length) {
        setDrafts(addresses.map((a) => ({ key: a.id, id: a.id, label: a.label, address_line: a.address_line, comment: a.comment ?? '' })));
      }
      setReady(true);
    })().catch(() => setReady(true));
  }, [editing, session]);

  useEffect(() => {
    if (!editing || !profile) return;
    setGender(profile.gender === 'other' ? null : profile.gender);
    if (profile.birth_date) {
      const [y, m, d] = profile.birth_date.split('-');
      setYear(y);
      setMonth(m);
      setDay(d);
    }
  }, [editing, profile]);

  const flowers = useMemo(() => tags.filter((t) => t.kind === 'flower'), [tags]);
  const palette = useMemo(() => tags.filter((t) => t.kind === 'color'), [tags]);
  const birthDate = parseBirthDate(day, month, year);
  const dateTyped = !!(day || month || year);
  const current = STEPS[step];
  const last = step === STEPS.length - 1;

  if (!session) {
    return (
      <Screen>
        <View style={styles.center}>
          <Text variant="title">{t('Сначала войдите')}</Text>
          <Button title={t('Войти')} onPress={() => router.replace('/auth')} style={styles.mt} />
        </View>
      </Screen>
    );
  }

  function toggle(id: string) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  function patchDraft(key: string, patch: Partial<DraftAddress>) {
    setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  }

  function leave() {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  async function finish(status: 'completed' | 'skipped') {
    setError(null);
    setBusy(true);
    try {
      await saveOnboarding({ gender, birthDate: dateTyped ? birthDate : null, tagIds: selected, status });
      if (status === 'completed') {
        await syncAddresses(saved, drafts.filter((d) => d.address_line.trim()));
      }
      track(status === 'completed' ? 'onboarding_completed' : 'onboarding_skipped', {
        flowers: selected.length,
        addresses: drafts.filter((d) => d.address_line.trim()).length,
        edit: editing,
      });
      await refreshProfile();
      leave();
    } catch {
      setError(t('Не получилось сохранить. Проверьте интернет и попробуйте ещё раз.'));
    } finally {
      setBusy(false);
    }
  }

  function next() {
    if (editing && current === 'birthday' && dateTyped && !birthDate) {
      setError(t('Проверьте дату: например, 14.02.1998'));
      return;
    }
    if (editing) {
      setError(null);
      setSummary(true);
      return;
    }
    if (current === 'birthday' && dateTyped && !birthDate) {
      setError(t('Проверьте дату: например, 14.02.1998'));
      return;
    }
    setError(null);
    if (last) finish('completed');
    else setStep(step + 1);
  }

  function skipStep() {
    setError(null);
    if (current === 'birthday') {
      setDay('');
      setMonth('');
      setYear('');
    }
    if (last) finish('completed');
    else setStep(step + 1);
  }

  if (!ready) {
    return (
      <Screen>
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </Screen>
    );
  }

  if (editing && summary) {
    const addr = drafts.filter((d) => d.address_line.trim());
    const flowerNames = tags.filter((t) => selected.includes(t.id)).map((t) => t.name);
    const rows: { step: number; icon: keyof typeof Ionicons.glyphMap; title: string; value: string }[] = [
      { step: 0, icon: 'person-outline', title: t('Пол'), value: gender === 'female' ? t('Женский') : gender === 'male' ? t('Мужской') : t('Не указан') },
      {
        step: 1,
        icon: 'flower-outline',
        title: t('Любимые цветы и оттенки'),
        value: flowerNames.length ? flowerNames.slice(0, 4).join(', ') + (flowerNames.length > 4 ? ` ${t('и ещё {n}', { n: flowerNames.length - 4 })}` : '') : t('Не выбраны'),
      },
      { step: 2, icon: 'gift-outline', title: t('День рождения'), value: birthDate ? `${day}.${month}.${year}` : t('Не указан') },
      {
        step: 3,
        icon: 'location-outline',
        title: t('Адреса'),
        value: addr.length ? addr.map((a) => a.label || a.address_line).join(', ') : t('Не добавлены'),
      },
    ];
    return (
      <Screen scroll edges={['top', 'bottom']}>
        <View style={styles.top}>
          <Pressable accessibilityRole="button" onPress={leave} hitSlop={12} style={styles.back}>
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </Pressable>
        </View>
        <View style={[styles.block, styles.summaryHead]}>
          <Text variant="title">{t('Мои предпочтения')}</Text>
          <Text tone="muted">{t('Выберите, что изменить. Остальное останется как есть.')}</Text>
        </View>
        <View style={styles.block}>
          {rows.map((r) => (
            <Pressable
              key={r.step}
              accessibilityRole="button"
              onPress={() => {
                setError(null);
                setStep(r.step);
                setSummary(false);
              }}
              style={styles.sumRow}>
              <Ionicons name={r.icon} size={20} color={colors.accent} />
              <View style={styles.sumText}>
                <Text variant="label" tone="muted">{r.title}</Text>
                <Text numberOfLines={2}>{r.value}</Text>
              </View>
              <Ionicons name="create-outline" size={18} color={colors.textMuted} />
            </Pressable>
          ))}
        </View>
        {error ? <Text tone="danger" style={styles.mt}>{error}</Text> : null}
        <View style={styles.actions}>
          <Button title={t('Сохранить')} onPress={() => finish('completed')} loading={busy} />
          <Button title={t('Отмена')} variant="ghost" onPress={leave} disabled={busy} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen scroll edges={['top', 'bottom']}>
      <View style={styles.top}>
        {editing ? (
          <Pressable accessibilityRole="button" onPress={() => setSummary(true)} hitSlop={12} style={styles.back}>
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </Pressable>
        ) : step > 0 ? (
          <Pressable accessibilityRole="button" onPress={() => setStep(step - 1)} hitSlop={12} style={styles.back}>
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </Pressable>
        ) : (
          <View style={styles.back} />
        )}
        {editing ? (
          <View style={styles.progress} />
        ) : (
          <View style={styles.progress}>
            {STEPS.map((s, i) => (
              <View key={s} style={[styles.bar, i <= step && styles.barOn]} />
            ))}
          </View>
        )}
        {editing ? null : (
          <Pressable accessibilityRole="button" hitSlop={12} disabled={busy} onPress={() => finish('skipped')}>
            <Text variant="label" tone="muted">{t('Позже')}</Text>
          </Pressable>
        )}
      </View>

      {editing ? (
        <View style={styles.counter} />
      ) : (
        <Text variant="caption" tone="faint" style={styles.counter}>
          {t('Шаг {a} из {b}', { a: step + 1, b: STEPS.length })}
        </Text>
      )}

      {current === 'gender' ? (
        <View style={styles.block}>
          <Text variant="display">{t('Расскажите о себе')}</Text>
          <Text tone="muted">{t('Так мы подберём букеты, которые подходят именно вам.')}</Text>
          <View style={styles.options}>
            <Option icon="woman" label={t('Женский')} selected={gender === 'female'} onPress={() => setGender('female')} />
            <Option icon="man" label={t('Мужской')} selected={gender === 'male'} onPress={() => setGender('male')} />
          </View>
        </View>
      ) : null}

      {current === 'flowers' ? (
        <View style={styles.block}>
          <Text variant="display">{t('Какие цветы вам нравятся?')}</Text>
          <Text tone="muted">{t('Выберите сколько угодно — лента начнёт с них.')}</Text>
          <View style={styles.chips}>
            {flowers.map((t) => (
              <Chip key={t.id} label={t.name} selected={selected.includes(t.id)} onPress={() => toggle(t.id)} />
            ))}
          </View>
          {palette.length ? (
            <>
              <Text variant="heading" style={styles.mt}>
                {t('Любимые оттенки')}
              </Text>
              <View style={styles.chips}>
                {palette.map((t) => (
                  <Chip key={t.id} label={t.name} selected={selected.includes(t.id)} onPress={() => toggle(t.id)} />
                ))}
              </View>
            </>
          ) : null}
        </View>
      ) : null}

      {current === 'birthday' ? (
        <View style={styles.block}>
          <Text variant="display">{t('Когда у вас день рождения?')}</Text>
          <Text tone="muted">{t('Чтобы поздравить вас в этот день.')}</Text>
          <View style={styles.dateRow}>
            <View style={styles.dateCell}>
              <Input label={t('День')} placeholder="14" value={day} onChangeText={(v) => setDay(v.replace(/\D/g, '').slice(0, 2))} keyboardType="number-pad" maxLength={2} />
            </View>
            <View style={styles.dateCell}>
              <Input label={t('Месяц')} placeholder="02" value={month} onChangeText={(v) => setMonth(v.replace(/\D/g, '').slice(0, 2))} keyboardType="number-pad" maxLength={2} />
            </View>
            <View style={styles.yearCell}>
              <Input label={t('Год')} placeholder="1998" value={year} onChangeText={(v) => setYear(v.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" maxLength={4} />
            </View>
          </View>
        </View>
      ) : null}

      {current === 'addresses' ? (
        <View style={styles.block}>
          <Text variant="display">{t('Где вам удобно получать цветы?')}</Text>
          <Text tone="muted">{t('Добавьте несколько адресов, например дом и работу, и выбирайте нужный при заказе доставки.')}</Text>
          {drafts.map((d, i) => {
            const custom = !PRESET_LABELS.includes(d.label);
            return (
              <View key={d.key} style={styles.addressCard}>
                <View style={styles.addressHead}>
                  <View style={styles.chips}>
                    {PRESET_LABELS.map((l) => (
                      <Chip key={l} label={t(l)} selected={d.label === l} onPress={() => patchDraft(d.key, { label: l })} />
                    ))}
                    <Chip label={t('Другое')} selected={custom} onPress={() => !custom && patchDraft(d.key, { label: '' })} />
                  </View>
                  {drafts.length > 1 ? (
                    <Pressable
                      accessibilityLabel={t('Удалить адрес')}
                      hitSlop={10}
                      onPress={() => setDrafts((ds) => ds.filter((x) => x.key !== d.key))}>
                      <Ionicons name="trash-outline" size={20} color={colors.textMuted} />
                    </Pressable>
                  ) : null}
                </View>
                {custom ? (
                  <Input placeholder={t('Название, например «Мама»')} value={d.label} onChangeText={(v) => patchDraft(d.key, { label: v })} maxLength={30} />
                ) : null}
                <Input
                  placeholder={i === 0 ? t('Улица, дом, квартира') : t('Адрес')}
                  value={d.address_line}
                  onChangeText={(v) => patchDraft(d.key, { address_line: v })}
                  maxLength={200}
                />
                <Input
                  placeholder={t('Подъезд, этаж, ориентир')}
                  value={d.comment}
                  onChangeText={(v) => patchDraft(d.key, { comment: v })}
                  maxLength={200}
                />
              </View>
            );
          })}
          <Button
            title={t('Добавить ещё адрес')}
            variant="secondary"
            icon={<Ionicons name="add" size={18} color={colors.text} />}
            onPress={() => {
              const used = drafts.map((d) => d.label);
              setDrafts((ds) => [...ds, newDraft(PRESET_LABELS.find((l) => !used.includes(l)) ?? '')]);
            }}
          />
        </View>
      ) : null}

      {error ? <Text tone="danger" style={styles.mt}>{error}</Text> : null}

      <View style={styles.actions}>
        <Button title={editing ? t('Готово') : last ? t('Готово') : t('Далее')} onPress={next} loading={busy} />
        {!editing ? <Button title={t('Пропустить шаг')} variant="ghost" onPress={skipStep} disabled={busy} /> : null}
      </View>
    </Screen>
  );
}

function Option({ icon, label, selected, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; selected: boolean; onPress: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.option, selected && styles.optionOn]}>
      <Ionicons name={icon} size={28} color={selected ? colors.accentText : colors.text} />
      <Text variant="heading" style={selected ? styles.optionTextOn : null}>
        {label}
      </Text>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  back: { width: 28 },
  progress: { flex: 1, flexDirection: 'row', gap: space.xs },
  bar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.border },
  barOn: { backgroundColor: colors.accent },
  counter: { marginTop: space.md, marginBottom: space.xl },
  block: { gap: space.md },
  options: { flexDirection: 'row', gap: space.md, marginTop: space.lg },
  option: {
    flex: 1,
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.xl,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  optionOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  optionTextOn: { color: colors.accentText },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, flexShrink: 1 },
  dateRow: { flexDirection: 'row', gap: space.md, marginTop: space.md },
  dateCell: { flex: 1 },
  yearCell: { flex: 1.4 },
  addressCard: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  addressHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: space.sm },
  actions: { marginTop: space.xxl, gap: space.sm },
  mt: { marginTop: space.lg },
  summaryHead: { marginTop: space.lg, marginBottom: space.lg },
  sumRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg },
  sumText: { flex: 1, gap: 2 },
}));
