import type { ReactNode } from 'react';
import { Platform, ScrollView, View, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { layout, space } from '@/theme/tokens';
import { makeStyles } from '@/theme/theme';

/**
 * Full-height dark screen. The content column is always exactly the screen width
 * (capped at a phone-like width on desktop web) and never grows with its content,
 * so long words, e-mails or links wrap instead of pushing the page sideways.
 */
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
  const styles = useStyles();
  const inner = [styles.column, padded && styles.padded, contentStyle];
  return (
    <SafeAreaView edges={edges} style={styles.root}>
      {scroll ? (
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          alwaysBounceHorizontal={false}
          showsHorizontalScrollIndicator={false}
          directionalLockEnabled>
          <View style={inner}>{children}</View>
        </ScrollView>
      ) : (
        <View style={[styles.fill, inner]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => ({
  // No alignItems: 'center' here: it would size the ScrollView by its widest line
  // (an e-mail, an address chip) instead of by the screen, which is what let pages
  // scroll sideways. The column centres itself with alignSelf instead.
  root: { flex: 1, width: '100%', backgroundColor: colors.bg, overflow: 'hidden' },
  scrollView: { flex: 1, width: '100%', ...(Platform.OS === 'web' ? ({ overflowX: 'hidden' } as object) : null) },
  scroll: { flexGrow: 1 },
  column: { width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center', minWidth: 0 },
  fill: { flex: 1 },
  padded: { paddingHorizontal: space.xl, paddingVertical: space.lg },
}));
