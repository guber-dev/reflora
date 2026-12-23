// Design kit «Row»: a tinted square icon, title with a small line under it, a check or a chevron on the right.
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { Text } from '@/components/ui';
import { makeStyles, useColors } from '@/theme/theme';

type IconName = keyof typeof Ionicons.glyphMap;

export function ChoiceRow({
  icon,
  badge,
  title,
  sub,
  active,
  chevron,
  onPress,
}: {
  icon?: IconName;
  /** Short text in the square instead of the icon (language codes: KG, RU, EN). */
  badge?: string;
  title: string;
  sub?: string | null;
  /** Shows a filled check (radio-like choice). */
  active?: boolean;
  chevron?: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole={chevron ? 'button' : 'radio'}
      accessibilityState={chevron ? undefined : { checked: !!active }}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
      <View style={[styles.mark, active && styles.markActive]}>
        {badge ? (
          <Text variant="label" style={[styles.badge, { color: colors.brand }]}>{badge}</Text>
        ) : icon ? (
          <Ionicons name={icon} size={20} color={colors.brand} />
        ) : null}
      </View>
      <View style={styles.body}>
        <Text variant="label" style={styles.title} numberOfLines={1}>{title}</Text>
        {sub ? <Text variant="caption" tone="muted" numberOfLines={1}>{sub}</Text> : null}
      </View>
      {chevron ? (
        <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
      ) : (
        <View style={[styles.check, active && styles.checkOn]}>{active ? <Ionicons name="checkmark" size={15} color="#FFFFFF" /> : null}</View>
      )}
    </Pressable>
  );
}

/** Icon for a saved place by its name: Дом, Работа, anything else. */
export function placeIcon(label: string): IconName {
  const l = label.toLowerCase();
  if (l.includes('дом')) return 'home-outline';
  if (l.includes('работ') || l.includes('офис')) return 'briefcase-outline';
  return 'location-outline';
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  mark: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  markActive: { backgroundColor: colors.accentSoft },
  body: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: 15 },
  badge: { fontSize: 14, fontWeight: '700', letterSpacing: 0.5 },
  check: { width: 26, height: 26, borderRadius: 13, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.brand, borderColor: colors.brand },
}));
