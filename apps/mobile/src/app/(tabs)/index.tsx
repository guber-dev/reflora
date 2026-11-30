import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { Screen, Text } from '@/components/ui';
import { colors, space } from '@/theme/tokens';

// The swipe feed arrives in step 3; this screen holds the header and layout.
export default function FeedScreen() {
  return (
    <Screen>
      <View style={styles.header}>
        <Text variant="title">Reflora</Text>
        <View style={styles.city}>
          <Ionicons name="location" size={14} color={colors.text} />
          <Text variant="label">Бишкек</Text>
        </View>
      </View>
      <EmptyState
        icon="flower"
        title="Скоро здесь будут букеты"
        text="Листайте влево, чтобы пропустить, вверх — чтобы сохранить, вправо — чтобы купить."
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.lg },
  city: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    backgroundColor: colors.surface,
    paddingHorizontal: space.md,
    paddingVertical: space.xs + 2,
    borderRadius: 999,
  },
});
