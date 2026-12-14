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

// Design kit «options»: pale pill, the chosen one turns ink (white in the dark theme).
const useStyles = makeStyles((colors) => ({
  base: {
    paddingHorizontal: space.lg,
    paddingVertical: 11,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  selected: { backgroundColor: colors.text },
  text: { color: colors.text, fontWeight: '500', fontSize: 14, opacity: 0.85 },
  selectedText: { color: colors.bg, fontWeight: '500', fontSize: 14 },
}));
