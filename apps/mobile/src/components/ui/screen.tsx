import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { colors, layout, space } from '@/theme/tokens';

/** Full-height dark screen; on web the content keeps a phone-width column. */
export function Screen({
  children,
  scroll,
  edges = ['top'],
  padded = true,
  contentStyle,
}: {
  children: ReactNode;
  scroll?: boolean;
  edges?: Edge[];
  padded?: boolean;
  contentStyle?: ViewStyle;
}) {
  const inner = [styles.column, padded && styles.padded, contentStyle];
  return (
    <SafeAreaView edges={edges} style={styles.root}>
      {scroll ? (
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={inner}>{children}</View>
        </ScrollView>
      ) : (
        <View style={[styles.fill, inner]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, alignItems: 'center' },
  scroll: { flexGrow: 1, alignItems: 'center' },
  column: { width: '100%', maxWidth: layout.maxContentWidth },
  fill: { flex: 1 },
  padded: { paddingHorizontal: space.xl, paddingVertical: space.lg },
});
