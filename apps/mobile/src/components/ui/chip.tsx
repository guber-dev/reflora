import { Pressable, type PressableProps } from 'react-native';

import { radius, space } from '@/theme/tokens';
import { makeStyles } from '@/theme/theme';

import { Text } from './text';

export function Chip({ label, selected, style, ...props }: Omit<PressableProps, 'children'> & { label: string; selected?: boolean }) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      {...props}
      style={(state) => [styles.base, selected && styles.selected, typeof style === 'function' ? style(state) : style]}>
      <Text variant="label" style={selected ? styles.selectedText : styles.text}>
        {label}
      </Text>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  base: {
    paddingHorizontal: space.lg,
    paddingVertical: space.sm + 2,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  selected: { backgroundColor: colors.accent, borderColor: colors.accent },
  text: { color: colors.text },
  selectedText: { color: colors.accentText },
}));
