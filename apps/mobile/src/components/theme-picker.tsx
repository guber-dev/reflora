import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { Text } from '@/components/ui';
import { makeStyles, type ThemePreference, useTheme } from '@/theme/theme';
import { radius, space } from '@/theme/tokens';
import { useT } from '@/lib/i18n';

const options: { key: ThemePreference; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'system', label: 'Как в системе', icon: 'phone-portrait-outline' },
  { key: 'light', label: 'Светлая', icon: 'sunny-outline' },
  { key: 'dark', label: 'Тёмная', icon: 'moon-outline' },
];

/** Light / dark / system theme switch for the profile settings. */
export function ThemePicker() {
  const styles = useStyles();
  const { colors, preference, setPreference } = useTheme();
  const t = useT();
  return (
    <View style={styles.card}>
      <Text variant="heading">{t('Тема оформления')}</Text>
      <View style={styles.row}>
        {options.map((o) => {
          const selected = preference === o.key;
          return (
            <Pressable
              key={o.key}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => setPreference(o.key)}
              style={[styles.option, selected && styles.selected]}>
              <Ionicons name={o.icon} size={20} color={selected ? colors.accentText : colors.textMuted} />
              <Text variant="caption" style={selected ? styles.selectedText : styles.text} numberOfLines={1}>
                {t(o.label)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.md, marginTop: space.xl },
  row: { flexDirection: 'row', gap: space.sm },
  option: {
    flex: 1,
    alignItems: 'center',
    gap: space.xs,
    paddingVertical: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
  },
  selected: { backgroundColor: colors.accent, borderColor: colors.accent },
  text: { color: colors.textMuted },
  selectedText: { color: colors.accentText },
}));
