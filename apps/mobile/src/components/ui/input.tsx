import { StyleSheet, TextInput, type TextInputProps, View } from 'react-native';

import { colors, radius, space } from '@/theme/tokens';

import { Text } from './text';

export function Input({ label, hint, error, style, ...props }: TextInputProps & { label?: string; hint?: string; error?: string }) {
  return (
    <View style={styles.wrap}>
      {label ? (
        <Text variant="label" tone="muted">
          {label}
        </Text>
      ) : null}
      <TextInput
        placeholderTextColor={colors.textFaint}
        {...props}
        style={[styles.input, error ? styles.inputError : null, style]}
      />
      {error ? (
        <Text variant="caption" tone="danger">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption" tone="faint">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  input: {
    minHeight: 52,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space.lg,
    color: colors.text,
    fontSize: 16,
  },
  inputError: { borderColor: colors.danger },
});
