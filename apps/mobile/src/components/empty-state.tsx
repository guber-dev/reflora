import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { colors, space } from '@/theme/tokens';

import { Button, Text } from './ui';

export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  text: string;
  action?: { title: string; href: Parameters<typeof router.push>[0] };
}) {
  return (
    <View style={styles.wrap}>
      <View style={styles.badge}>
        <Ionicons name={icon} size={28} color={colors.accent} />
      </View>
      <Text variant="heading" style={styles.center}>
        {title}
      </Text>
      <Text tone="muted" style={styles.center}>
        {text}
      </Text>
      {action ? <Button title={action.title} onPress={() => router.push(action.href)} style={styles.button} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, paddingHorizontal: space.xl },
  badge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.sm,
  },
  center: { textAlign: 'center' },
  button: { marginTop: space.md, alignSelf: 'stretch' },
});
