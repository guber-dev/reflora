// Feed filters (design kit 04 · filters, opened from the feed): cross on the left, «Сбросить» on the right,
// budget slider, shops and tags; «Показать N» counts matching bouquets before applying.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RangeSlider } from '@/components/range-slider';
import { Button, Chip, Text } from '@/components/ui';
import { type FeedFilters, NO_FILTERS, activePool, matchesFilters, setFeedFilters, useFeedFilters } from '@/lib/feed-filters';
import { formatMoney } from '@/lib/format';
import { fetchTaxonomy, type ListingCard, type Tag } from '@/lib/listings';
import { makeStyles, useColors } from '@/theme/theme';

const STEP = 50000; // 500 сом in minor units

export default function FeedFiltersScreen() {
  const styles = useStyles();
  const colors = useColors();
  const applied = useFeedFilters();
  const [f, setF] = useState<FeedFilters>(applied);
  const [pool, setPool] = useState<ListingCard[] | null>(null);
  const [tags, setTags] = useState<Tag[]>([]);

  useEffect(() => {
    activePool().then(setPool).catch(() => setPool([]));
    fetchTaxonomy().then(setTags).catch(() => undefined);
  }, []);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const bounds = useMemo(() => {
    if (!pool?.length) return null;
    const prices = pool.map((c) => c.price_minor);
    const lo = Math.floor(Math.min(...prices) / STEP) * STEP;
    const hi = Math.ceil(Math.max(...prices) / STEP) * STEP;
    return hi > lo ? { lo, hi } : null;
  }, [pool]);

  // Shops that have bouquets now (anonymous sellers are not shops and are left out).
  const shops = useMemo(() => {
    const by = new Map<string, string>();
    for (const c of pool ?? []) if (!c.is_anonymous) by.set(c.seller_id, c.seller_name);
    return [...by.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }, [pool]);

  const groups = [
    { title: 'Цветы', tags: tags.filter((t) => t.kind === 'flower') },
    { title: 'Формат', tags: tags.filter((t) => t.kind === 'format') },
    { title: 'Не только цветы', tags: tags.filter((t) => t.kind === 'extra') },
  ];

  // A bound at the slider's edge means «no bound».
  const clean: FeedFilters = {
    ...f,
    lo: bounds && f.lo !== null && f.lo > bounds.lo ? f.lo : null,
    hi: bounds && f.hi !== null && f.hi < bounds.hi ? f.hi : null,
  };
  const count = pool ? pool.filter((c) => matchesFilters(c, clean)).length : null;
  const toggle = (key: 'sellers' | 'tags', id: string) =>
    setF((x) => ({ ...x, [key]: x[key].includes(id) ? x[key].filter((v) => v !== id) : [...x[key], id] }));

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={close} style={styles.round} hitSlop={6}>
          <Ionicons name="close" size={22} color={colors.text} />
        </Pressable>
        <Text variant="heading">Фильтры</Text>
        <Pressable accessibilityRole="button" onPress={() => setF(NO_FILTERS)} hitSlop={8} style={styles.resetBtn}>
          <Text variant="label" tone="accent">Сбросить</Text>
        </Pressable>
      </View>

      {pool === null ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          {bounds ? (
            <View style={styles.group}>
              <View style={styles.between}>
                <Text style={styles.groupTitle}>Бюджет</Text>
                <Text variant="label">
                  {formatMoney(f.lo ?? bounds.lo)} – {formatMoney(f.hi ?? bounds.hi)}
                </Text>
              </View>
              <RangeSlider
                min={bounds.lo}
                max={bounds.hi}
                step={STEP}
                low={Math.max(bounds.lo, f.lo ?? bounds.lo)}
                high={Math.min(bounds.hi, f.hi ?? bounds.hi)}
                onChange={(lo, hi) => setF((x) => (x.lo === lo && x.hi === hi ? x : { ...x, lo, hi }))}
              />
            </View>
          ) : null}
          {shops.length ? (
            <View style={styles.group}>
              <Text style={styles.groupTitle}>Магазины</Text>
              <View style={styles.wrap}>
                {shops.map((s) => (
                  <Chip key={s.id} label={s.name} selected={f.sellers.includes(s.id)} onPress={() => toggle('sellers', s.id)} />
                ))}
              </View>
            </View>
          ) : null}
          {groups.map((g) =>
            g.tags.length ? (
              <View key={g.title} style={styles.group}>
                <Text style={styles.groupTitle}>{g.title}</Text>
                <View style={styles.wrap}>
                  {g.tags.map((t) => (
                    <Chip key={t.id} label={t.name} selected={f.tags.includes(t.id)} onPress={() => toggle('tags', t.id)} />
                  ))}
                </View>
              </View>
            ) : null,
          )}
        </ScrollView>
      )}

      <View style={styles.footer}>
        <Button
          title={count === null ? 'Показать' : count ? `Показать ${count} ${plural(count, 'букет', 'букета', 'букетов')}` : 'Нет подходящих букетов'}
          disabled={count === 0}
          onPress={() => {
            setFeedFilters(clean);
            close();
          }}
        />
      </View>
    </SafeAreaView>
  );
}

function plural(n: number, one: string, few: string, many: string) {
  const m = n % 100;
  if (m % 10 === 1 && m !== 11) return one;
  if ([2, 3, 4].includes(m % 10) && (m < 12 || m > 14)) return few;
  return many;
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.bg },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, height: 56 },
  round: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  resetBtn: { minWidth: 42, alignItems: 'flex-end' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 24, gap: 18 },
  group: { gap: 10 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  groupTitle: { fontSize: 13, color: colors.textMuted },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  footer: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 8, borderTopWidth: 1, borderTopColor: colors.border },
}));
