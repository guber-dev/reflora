// Design kit Toggle: accent track, white thumb on iOS, Android and web.
import { Switch } from 'react-native';

import { useColors } from '@/theme/theme';

export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  const colors = useColors();
  // react-native-web colours the "on" thumb with activeThumbColor, which RN types do not list
  const web = { activeThumbColor: '#FFFFFF', activeTrackColor: colors.accent } as object;
  return (
    <Switch
      accessibilityLabel={label}
      value={value}
      onValueChange={onChange}
      trackColor={{ true: colors.accent, false: colors.surfaceRaised }}
      thumbColor="#FFFFFF"
      ios_backgroundColor={colors.surfaceRaised}
      {...web}
    />
  );
}
