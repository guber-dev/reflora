import { EmptyState } from '@/components/empty-state';
import { Screen, Text } from '@/components/ui';

export default function CatalogScreen() {
  return (
    <Screen>
      <Text variant="title">Каталог</Text>
      <EmptyState icon="grid" title="Каталог появится на шаге 3" text="Поиск и фильтры по цене, виду цветов и району." />
    </Screen>
  );
}
