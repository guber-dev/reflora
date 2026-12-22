// Phone number with a fixed country code: «+996» is always there and cannot be erased; tap it to pick another country.
// The value is kept as one string («+996 555 123 456»); an empty local part means «no phone».
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { Text } from '@/components/ui';
import { font, radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';
import { t } from '@/lib/i18n';

type Country = { code: string; name: string; flag: string; digits: number };

export const COUNTRIES: Country[] = [
  { code: '+996', name: 'Кыргызстан', flag: '🇰🇬', digits: 9 },
  { code: '+7', name: 'Казахстан, Россия', flag: '🇰🇿', digits: 10 },
  { code: '+998', name: 'Узбекистан', flag: '🇺🇿', digits: 9 },
  { code: '+992', name: 'Таджикистан', flag: '🇹🇯', digits: 9 },
  { code: '+90', name: 'Турция', flag: '🇹🇷', digits: 10 },
  { code: '+1', name: 'США, Канада', flag: '🇺🇸', digits: 10 },
];

/** Splits a stored phone into its country and local digits (unknown formats fall back to Kyrgyzstan). */
export function splitPhone(value: string | null | undefined): { country: Country; local: string } {
  const raw = (value ?? '').trim();
  const digits = raw.replace(/\D/g, '');
  if (raw.startsWith('+')) {
    // longest code first, so +996 is not taken for +9…
    const c = [...COUNTRIES].sort((a, b) => b.code.length - a.code.length).find((x) => digits.startsWith(x.code.slice(1)));
    if (c) return { country: c, local: digits.slice(c.code.length - 1) };
  }
  // «0555 123 456» or «555123456» typed the local way
  return { country: COUNTRIES[0], local: digits.replace(/^0/, '').slice(0, COUNTRIES[0].digits) };
}

/** Empty is fine (phone is optional); otherwise the local part must have exactly the country's number of digits. */
export function phoneValid(value: string | null | undefined) {
  const { country, local } = splitPhone(value);
  return local.length === 0 || local.length === country.digits;
}

/** Stored form, or null when no digits were typed. */
export function phoneValue(value: string | null | undefined): string | null {
  const { country, local } = splitPhone(value);
  return local ? `${country.code} ${groupDigits(local)}` : null;
}

function groupDigits(d: string) {
  return d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 8)} ${d.slice(8)}` : d.replace(/(\d{3})(?=\d)/g, '$1 ');
}

export function PhoneInput({
  label,
  value,
  onChange,
  placeholder,
}: {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const styles = useStyles();
  const colors = useColors();
  const { country, local } = splitPhone(value);
  const [open, setOpen] = useState(false);
  const bad = local.length > 0 && local.length < country.digits;

  const set = (c: Country, digits: string) => {
    const d = digits.replace(/\D/g, '').slice(0, c.digits);
    onChange(d ? `${c.code} ${groupDigits(d)}` : c.code);
  };

  return (
    <View style={styles.wrap}>
      {label ? <Text variant="label" tone="muted">{label}</Text> : null}
      <View style={[styles.box, bad && styles.boxBad]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Код страны {code}, изменить', { code: country.code })}
          onPress={() => setOpen((o) => !o)}
          style={styles.code}
          hitSlop={6}>
          <Text style={styles.flag}>{country.flag}</Text>
          <Text variant="label">{country.code}</Text>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={14} color={colors.textMuted} />
        </Pressable>
        <View style={styles.divider} />
        <TextInput
          value={groupDigits(local)}
          onChangeText={(t) => set(country, t)}
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          placeholder={placeholder ?? (country.digits === 9 ? '555 123 456' : '700 123 45 67')}
          placeholderTextColor={colors.textFaint}
          maxLength={country.digits + 4}
          style={styles.input}
        />
      </View>
      {open ? (
        <View style={styles.list}>
          {COUNTRIES.map((c) => (
            <Pressable
              key={c.code}
              accessibilityRole="button"
              onPress={() => {
                setOpen(false);
                set(c, local);
              }}
              style={({ pressed }) => [styles.item, pressed && { opacity: 0.7 }]}>
              <Text style={styles.flag}>{c.flag}</Text>
              <Text style={styles.itemName}>{t(c.name)}</Text>
              <Text tone="muted">{c.code}</Text>
              {c.code === country.code ? <Ionicons name="checkmark" size={18} color={colors.brand} /> : null}
            </Pressable>
          ))}
        </View>
      ) : null}
      {bad ? <Text variant="caption" tone="danger">{t('Нужно {n} цифр после {code}', { n: country.digits, code: country.code })}</Text> : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  wrap: { gap: space.sm },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  boxBad: { borderColor: colors.danger },
  code: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: space.lg, paddingRight: space.md, height: 52 },
  flag: { fontSize: 18 },
  divider: { width: 1, height: 24, backgroundColor: colors.border },
  input: { flex: 1, height: 52, paddingHorizontal: space.md, color: colors.text, fontSize: 16, fontFamily: font.family },
  list: { borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, paddingVertical: 4 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: space.lg, paddingVertical: 11 },
  itemName: { flex: 1 },
}));
