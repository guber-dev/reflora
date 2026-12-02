import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { colors, space } from '@/theme/tokens';

import { Button, Text } from './ui';

type Action = { title: string } & ({ href: Parameters<typeof router.push>[0] } | { onPress: () => void });

function run(a: Action) {
  if ('onPress' in a) a.onPress();
  else router.push(a.href);
}

export function EmptyState({
  icon,
  title,
  text,
  action,
  secondary,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  text: string;
  action?: Action;
  secondary?: Action;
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
      {action ? <Button title={action.title} onPress={() => run(action)} style={styles.button} /> : null}
      {secondary ? <Button title={secondary.title} variant="ghost" onPress={() => run(secondary)} /> : null}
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
