// Catalog (design kit 03 · catalog): search, filters behind the round button, «Для тебя» row, then all bouquets in a 2-column grid.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, TextInput, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { ListingTile } from '@/components/listing-tile';
import { Chip, Screen, Text } from '@/components/ui';
import { fetchFeed, fetchTaxonomy, type ListingCard, searchListings, type SortKey, type Tag } from '@/lib/listings';
import { font } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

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
  const [q, setQ] = useState('');
  const [items, setItems] = useState<ListingCard[] | null>(null);
  const [forYou, setForYou] = useState<ListingCard[]>([]);

  useEffect(() => {
    fetchTaxonomy().then(setTags).catch(() => undefined);
    fetchFeed([], 4).then(setForYou).catch(() => undefined);
  }, []);

  useEffect(() => {
    setItems(null);
    searchListings({ tags: selected, sort }).then(setItems).catch(() => setItems([]));
  }, [selected, sort]);

  const groups = useMemo(
    () => [
      { title: 'Цветы', tags: tags.filter((t) => t.kind === 'flower') },
      { title: 'Формат', tags: tags.filter((t) => t.kind === 'format') },
      { title: 'Не только цветы', tags: tags.filter((t) => t.kind === 'extra') },
    ],
    [tags],
  );
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = items ? items.filter((c) => matches(c, words)) : null;
  const modified = selected.length > 0 || sort !== 'new';
  const fresh = !modified && !words.length;
  const reset = () => {
    setQ('');
    setSelected([]);
    setSort('new');
  };

  const header = (
    <View>
      {open ? (
        <View style={styles.panel}>
          <Text style={styles.groupTitle}>Сортировка</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
            {sorts.map((s) => (
              <Chip key={s.key} label={s.label} selected={sort === s.key} onPress={() => setSort(s.key)} />
            ))}
          </ScrollView>
          {groups.map((g) =>
            g.tags.length ? (
              <View key={g.title} style={styles.group}>
                <Text style={styles.groupTitle}>{g.title}</Text>
                <View style={styles.wrap}>
                  {g.tags.map((t) => (
                    <Chip key={t.id} label={t.name} selected={selected.includes(t.id)} onPress={() => toggle(t.id)} />
                  ))}
                </View>
              </View>
            ) : null,
          )}
        </View>
      ) : null}
      {fresh && forYou.length > 0 ? (
        <>
          <View style={styles.subtitle}>
            <Text variant="heading">Для тебя</Text>
            <Ionicons name="sparkles" size={18} color={colors.brand} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.forYou}>
            {forYou.map((c) => (
              <View key={c.id} style={styles.narrow}>
                <ListingTile card={c} source="catalog_for_you" compact />
              </View>
            ))}
          </ScrollView>
        </>
      ) : null}
      <View style={[styles.subtitle, styles.between]}>
        <Text variant="heading">{fresh ? 'Все товары' : `Найдено · ${found?.length ?? 0}`}</Text>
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
          accessibilityLabel="Фильтры"
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen((v) => !v)}
          style={[styles.round, (modified || open) && styles.roundTinted]}>
          <Ionicons name="options-outline" size={22} color={modified || open ? colors.brand : colors.text} />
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
          contentContainerStyle={styles.grid}
          renderItem={({ item }) => <ListingTile card={item} source="catalog" />}
        />
      )}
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
  panel: { paddingTop: 8, gap: 10 },
  group: { gap: 8, marginTop: 4 },
  groupTitle: { fontSize: 13, color: colors.textMuted },
  row: { flexDirection: 'row', gap: 7 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  subtitle: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 14, marginBottom: 13 },
  between: { justifyContent: 'space-between' },
  forYou: { gap: 12, paddingRight: 18 },
  narrow: { width: 133 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  grid: { paddingHorizontal: 18, paddingBottom: 32 },
  gridRow: { gap: 12, marginBottom: 21 },
}));
