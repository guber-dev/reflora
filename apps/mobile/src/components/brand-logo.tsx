// Flava lockup (heart mark + wordmark); picks the light or dark artwork for the active theme.
import { Image, type ImageStyle, type StyleProp } from 'react-native';

import { useTheme } from '@/theme/theme';

const RATIO = 94 / 28;

export function BrandLogo({ height = 28, style }: { height?: number; style?: StyleProp<ImageStyle> }) {
  const { scheme } = useTheme();
  return (
    <Image
      source={scheme === 'dark' ? require('@/assets/images/logo-dark.png') : require('@/assets/images/logo-light.png')}
      style={[{ width: Math.round(height * RATIO), height }, style]}
      resizeMode="contain"
      accessibilityRole="header"
      accessibilityLabel="Flava"
    />
  );
}
