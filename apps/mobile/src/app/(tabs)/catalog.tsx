// Catalog (design kit 03 · catalog): search, filters behind the round button, «Для тебя» row, then all bouquets in a 2-column grid.
// The «Для тебя» row starts with one «Вишлисты близких» tile when someone's wishlist is saved: all people equal, no extra row.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, TextInput, View } from 'react-native';
import Animated, { SlideInDown, SlideOutDown } from 'react-native-reanimated';

import { Avatar } from '@/components/avatar';
import { EmptyState } from '@/components/empty-state';
import { ListingTile } from '@/components/listing-tile';
import { RangeSlider } from '@/components/range-slider';
import { Button, Chip, Screen, Text } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { myReceivedWishlists, type ReceivedPerson } from '@/lib/gifts';
import { useTabBar, useTabBarLift, useTabBarSpace } from '@/lib/tab-bar';
import { fetchFeed, fetchTaxonomy, type ListingCard, searchListings, type SortKey, type Tag } from '@/lib/listings';
import { font } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

type Draft = { tags: string[]; sort: SortKey; lo: number | null; hi: number | null };
const BUDGET_STEP = 50000; // 500 сом in minor units

const sorts: { key: SortKey; label: string }[] = [
  { key: 'new', label: 'Новые' },
  { key: 'cheap', label: 'Дешевле' },
  { key: 'expensive', label: 'Дороже' },
];

/** Every word of the query must be found in the title, shop or composition. */
function matches(card: ListingCard, words: string[]) {
  const hay = [card.title, card.seller_name, card.composition ?? '', ...card.tags.map((t) => t.name)].join(' ').toLowerCase();
  return words.every((w) => hay.includes(w));
}

export default function CatalogScreen() {
  const styles = useStyles();
  const colors = useColors();
  const [tags, setTags] = useState<Tag[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [sort, setSort] = useState<SortKey>('new');
  const [open, setOpen] = useState(false);
  /** Choices inside the open filter sheet; they apply only on «Показать». */
  const [draft, setDraft] = useState<Draft>({ tags: [], sort: 'new', lo: null, hi: null });
  /** Applied budget in minor units; null = no bound. */
  const [price, setPrice] = useState<{ lo: number | null; hi: number | null }>({ lo: null, hi: null });
  /** All active bouquets (up to 300), loaded when the filters open: budget bounds and the live «Показать N» count. */
  const [pool, setPool] = useState<ListingCard[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [items, setItems] = useState<ListingCard[] | null>(null);
  const [forYou, setForYou] = useState<ListingCard[]>([]);
  const { session } = useAuth();
  const [people, setPeople] = useState<ReceivedPerson[]>([]);
  useFocusEffect(
    useCallback(() => {
      if (!session) return setPeople([]);
      myReceivedWishlists().then(setPeople).catch(() => undefined);
    }, [session]),
  );
  const { setHidden } = useTabBar();
  const barSpace = useTabBarSpace();
  const lift = useTabBarLift();

  // Open filters take the screen to the bottom edge: the tab bar slides down and comes back on close.
  useEffect(() => {
    setHidden(open);
  }, [open, setHidden]);
  useEffect(() => () => setHidden(false), [setHidden]);

  useEffect(() => {
    fetchTaxonomy().then(setTags).catch(() => undefined);
    fetchFeed([], 4).then(setForYou).catch(() => undefined);
  }, []);

  // Keep the current grid on screen while the next one loads, so nothing jumps.
  useEffect(() => {
    setBusy(true);
    searchListings({ tags: selected, sort, min: price.lo, max: price.hi, limit: 100 })
      .then(setItems)
      .catch(() => setItems([]))
      .finally(() => setBusy(false));
  }, [selected, sort, price]);

  useEffect(() => {
    if (!open || pool) return;
    (async () => {
      const all: ListingCard[] = [];
      for (let offset = 0; offset < 300; offset += 100) {
        const page = await searchListings({ sort: 'cheap', limit: 100, offset });
        all.push(...page);
        if (page.length < 100) break;
      }
      setPool(all);
    })().catch(() => setPool([]));
  }, [open, pool]);

  // Slider bounds: cheapest and dearest bouquet, rounded out to 500 сом.
  const bounds = useMemo(() => {
    if (!pool?.length) return null;
    const prices = pool.map((c) => c.price_minor);
    const lo = Math.floor(Math.min(...prices) / BUDGET_STEP) * BUDGET_STEP;
    const hi = Math.ceil(Math.max(...prices) / BUDGET_STEP) * BUDGET_STEP;
    return hi > lo ? { lo, hi } : null;
  }, [pool]);

  const groups = useMemo(
    () => [
      { title: 'Цветы', tags: tags.filter((t) => t.kind === 'flower') },
      { title: 'Формат', tags: tags.filter((t) => t.kind === 'format') },
      { title: 'Не только цветы', tags: tags.filter((t) => t.kind === 'extra') },
    ],
    [tags],
  );
  const toggle = (id: string) => setDraft((d) => ({ ...d, tags: d.tags.includes(id) ? d.tags.filter((x) => x !== id) : [...d.tags, id] }));
  const openFilters = () => {
    setDraft({ tags: selected, sort, ...price });
    setOpen(true);
  };
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  // A bound at the slider's edge means «no bound», so new bouquets outside today's range still show.
  const draftLo = bounds && draft.lo !== null && draft.lo > bounds.lo ? draft.lo : null;
  const draftHi = bounds && draft.hi !== null && draft.hi < bounds.hi ? draft.hi : null;
  const apply = () => {
    setSelected(draft.tags);
    setSort(draft.sort);
    setPrice({ lo: draftLo, hi: draftHi });
    setOpen(false);
  };
  const count = pool
    ? pool.filter(
        (c) =>
          (!draft.tags.length || c.tags.some((t) => draft.tags.includes(t.id))) &&
          (draftLo === null || c.price_minor >= draftLo) &&
          (draftHi === null || c.price_minor <= draftHi) &&
          matches(c, words),
      ).length
    : null;
  const found = items ? items.filter((c) => matches(c, words)) : null;
  const modified = selected.length > 0 || sort !== 'new' || price.lo !== null || price.hi !== null;
  const fresh = !modified && !words.length;
  const reset = () => {
    setQ('');
    setSelected([]);
    setSort('new');
    setPrice({ lo: null, hi: null });
  };

  const header = (
    <View>
      {fresh && forYou.length > 0 ? (
        <>
          <View style={styles.subtitle}>
            <Text variant="heading">Для тебя</Text>
            <Ionicons name="sparkles" size={18} color={colors.brand} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.forYou}>
            {people.length ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Вишлисты близких"
                onPress={() => router.push({ pathname: '/likes', params: { tab: 'theirs' } })}
                style={({ pressed }) => [styles.narrow, pressed && { opacity: 0.85 }]}>
                <View style={styles.wishTile}>
                  <View style={styles.stack}>
                    {people.slice(0, 3).map((p, i) => (
                      <View key={p.contact_id} style={[styles.stackItem, i > 0 && styles.stackShift]}>
                        <Avatar path={p.avatar_path} name={p.name} size={38} />
                      </View>
                    ))}
                  </View>
                  <Text variant="label" style={styles.wishTitle}>Вишлисты{'\n'}близких · {people.length}</Text>
                </View>
                <View style={styles.wishLink}>
                  <Text variant="label" tone="accent">Открыть</Text>
                  <Ionicons name="arrow-forward" size={14} color={colors.accent} />
                </View>
              </Pressable>
            ) : null}
            {forYou.map((c) => (
              <View key={c.id} style={styles.narrow}>
                <ListingTile card={c} source="catalog_for_you" compact />
              </View>
            ))}
          </ScrollView>
        </>
      ) : null}
      <View style={[styles.subtitle, styles.between]}>
        <View style={styles.between2}>
          <Text variant="heading">{fresh ? 'Все товары' : `Найдено · ${found?.length ?? 0}`}</Text>
          {busy && found ? <ActivityIndicator size="small" color={colors.accent} /> : null}
        </View>
        {!fresh ? (
          <Pressable accessibilityRole="button" onPress={reset} hitSlop={8}>
            <Text variant="label" tone="accent">Сбросить</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );

  return (
    <Screen padded={false}>
      <View style={styles.top}>
        <Text variant="title" style={styles.topTitle}>Каталог</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={open ? 'Закрыть фильтры' : 'Фильтры'}
          accessibilityState={{ expanded: open }}
          onPress={() => (open ? setOpen(false) : openFilters())}
          style={[styles.round, (modified || open) && styles.roundTinted]}>
          <Ionicons name={open ? 'close' : 'options-outline'} size={22} color={modified || open ? colors.brand : colors.text} />
          {modified && !open ? <View style={styles.dot} /> : null}
        </Pressable>
      </View>
      <View style={styles.search}>
        <Ionicons name="search" size={20} color={colors.textMuted} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Букет, подарок или магазин"
          placeholderTextColor={colors.textMuted}
          accessibilityLabel="Поиск"
          returnKeyType="search"
          style={styles.searchInput}
        />
        {q ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Очистить" onPress={() => setQ('')} hitSlop={8}>
            <Ionicons name="close" size={18} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      <View style={styles.body}>
      {open ? (
        // Filters cover the catalog instead of opening at the top of a scrolled list.
        <Animated.View style={styles.sheet} entering={SlideInDown.duration(300)} exiting={SlideOutDown.duration(240)}>
          <ScrollView contentContainerStyle={styles.sheetScroll}>
            <Text style={styles.groupTitle}>Сортировка</Text>
            <View style={styles.wrap}>
              {sorts.map((s) => (
                <Chip key={s.key} label={s.label} selected={draft.sort === s.key} onPress={() => setDraft((d) => ({ ...d, sort: s.key }))} />
              ))}
            </View>
            {bounds ? (
              <View style={styles.group}>
                <View style={styles.budgetHead}>
                  <Text style={styles.groupTitle}>Бюджет</Text>
                  <Text variant="label">
                    {formatMoney(draft.lo ?? bounds.lo)} – {formatMoney(draft.hi ?? bounds.hi)}
                  </Text>
                </View>
                <RangeSlider
                  min={bounds.lo}
                  max={bounds.hi}
                  step={BUDGET_STEP}
                  low={Math.max(bounds.lo, draft.lo ?? bounds.lo)}
                  high={Math.min(bounds.hi, draft.hi ?? bounds.hi)}
                  onChange={(lo, hi) => setDraft((d) => (d.lo === lo && d.hi === hi ? d : { ...d, lo, hi }))}
                />
              </View>
            ) : null}
            {groups.map((g) =>
              g.tags.length ? (
                <View key={g.title} style={styles.group}>
                  <Text style={styles.groupTitle}>{g.title}</Text>
                  <View style={styles.wrap}>
                    {g.tags.map((t) => (
                      <Chip key={t.id} label={t.name} selected={draft.tags.includes(t.id)} onPress={() => toggle(t.id)} />
                    ))}
                  </View>
                </View>
              ) : null,
            )}
          </ScrollView>
          <View style={[styles.sheetFooter, { paddingBottom: lift + 8 }]}>
            <Button title="Сбросить" variant="secondary" onPress={() => setDraft({ tags: [], sort: 'new', lo: null, hi: null })} style={styles.sheetReset} />
            <Button
              title={count === null ? 'Применить' : count ? `Показать ${count}` : 'Ничего не найдено'}
              disabled={count === 0}
              onPress={apply}
              style={styles.sheetApply}
            />
          </View>
        </Animated.View>
      ) : null}
      {found === null ? (
        <>
          {header}
          <View style={styles.center}>
            <ActivityIndicator color={colors.accent} />
          </View>
        </>
      ) : (
        <FlatList
          data={found}
          keyExtractor={(i) => i.id}
          numColumns={2}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={header}
          ListEmptyComponent={<EmptyState icon="search" title="Ничего не нашлось" text="Попробуй другой запрос или убери часть фильтров" />}
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={[styles.grid, { paddingBottom: barSpace + 16 }]}
          renderItem={({ item }) => <ListingTile card={item} source="catalog" />}
        />
      )}
      </View>
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 10, minHeight: 65 },
  topTitle: { fontSize: 30, lineHeight: 36 },
  round: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  roundTinted: { backgroundColor: colors.accentSoft },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginHorizontal: 18,
    marginTop: 4,
    marginBottom: 6,
    minHeight: 49,
    paddingHorizontal: 14,
    borderRadius: 15,
    backgroundColor: colors.surface,
  },
  searchInput: { flex: 1, minWidth: 0, fontSize: 15, fontFamily: font.family, color: colors.text, paddingVertical: 10 },
  dot: { position: 'absolute', top: 8, right: 8, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brand },
  body: { flex: 1 },
  sheet: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 5, backgroundColor: colors.bg },
  sheetScroll: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 20, gap: 10 },
  sheetFooter: { flexDirection: 'row', gap: 10, paddingHorizontal: 18, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.border },
  sheetReset: { flex: 1 },
  sheetApply: { flex: 2 },
  between2: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  group: { gap: 8, marginTop: 4 },
  budgetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  groupTitle: { fontSize: 13, color: colors.textMuted },
  row: { flexDirection: 'row', gap: 7 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  subtitle: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 14, marginBottom: 13 },
  between: { justifyContent: 'space-between' },
  forYou: { gap: 12, paddingRight: 18 },
  narrow: { width: 133 },
  wishTile: { width: '100%', aspectRatio: 0.89, borderRadius: 19, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', gap: 10, marginBottom: 5 },
  stack: { flexDirection: 'row' },
  stackItem: { borderRadius: 21, borderWidth: 2, borderColor: colors.accentSoft },
  stackShift: { marginLeft: -12 },
  wishTitle: { textAlign: 'center' },
  wishLink: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  grid: { paddingHorizontal: 18 },
  gridRow: { gap: 12, marginBottom: 21 },
}));
