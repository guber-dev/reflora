import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { ListingTile } from '@/components/listing-tile';
import { Chip, Screen, Text } from '@/components/ui';
import { fetchTaxonomy, type ListingCard, searchListings, type SortKey, type Tag } from '@/lib/listings';
import { space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

const sorts: { key: SortKey; label: string }[] = [
  { key: 'new', label: 'Новые' },
  { key: 'cheap', label: 'Дешевле' },
  { key: 'expensive', label: 'Дороже' },
];

export default function CatalogScreen() {
  const styles = useStyles();
  const colors = useColors();
  const [tags, setTags] = useState<Tag[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [sort, setSort] = useState<SortKey>('new');
  const [items, setItems] = useState<ListingCard[] | null>(null);

  useEffect(() => {
    fetchTaxonomy().then(setTags).catch(() => undefined);
  }, []);

  useEffect(() => {
    setItems(null);
    searchListings({ tags: selected, sort }).then(setItems).catch(() => setItems([]));
  }, [selected, sort]);

  const filterTags = useMemo(() => tags.filter((t) => t.kind === 'flower' || t.kind === 'format'), [tags]);
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <Screen padded={false}>
      <View style={styles.head}>
        <Text variant="title">Каталог</Text>
      </View>
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {sorts.map((s) => (
            <Chip key={s.key} label={s.label} selected={sort === s.key} onPress={() => setSort(s.key)} />
          ))}
          <View style={styles.sep} />
          {filterTags.map((t) => (
            <Chip key={t.id} label={t.name} selected={selected.includes(t.id)} onPress={() => toggle(t.id)} />
          ))}
        </ScrollView>
      </View>
      {items === null ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : items.length === 0 ? (
        <EmptyState icon="search" title="Ничего не нашлось" text="Попробуйте убрать часть фильтров." />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(i) => i.id}
          numColumns={2}
          columnWrapperStyle={styles.row}
          contentContainerStyle={styles.grid}
          renderItem={({ item }) => <ListingTile card={item} source="catalog" />}
        />
      )}
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  head: { paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: space.md },
  chips: { paddingHorizontal: space.xl, gap: space.sm, paddingBottom: space.md },
  sep: { width: 1, backgroundColor: colors.border, marginHorizontal: space.xs },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  grid: { paddingHorizontal: space.xl, paddingBottom: space.xxl, gap: space.lg },
  row: { gap: space.md },
}));
