// Flava lockup: the gift mark (logo 08V «Сюрприз») + the «Flava» wordmark set in Onest 900,
// slanted like the kit's lockup (word skewX −7°, tracking −0.07em).
import { Image, type ImageStyle, type StyleProp, Text, View } from 'react-native';

import { useColors } from '@/theme/theme';
import { fontFamilyFor } from '@/theme/tokens';

const MARK = require('@/assets/images/mark.png');
const MARK_RATIO = 203 / 240;

export function BrandLogo({ height = 28, style }: { height?: number; style?: StyleProp<ImageStyle> }) {
  const colors = useColors();
  const size = Math.round(height * 1.05);
  return (
    <View
      accessibilityRole="header"
      accessibilityLabel="Flava"
      style={{ flexDirection: 'row', alignItems: 'center', gap: Math.round(height * 0.16) }}>
      <Image source={MARK} style={[{ width: Math.round(height * 1.15 * MARK_RATIO), height: Math.round(height * 1.15) }, style]} resizeMode="contain" />
      <Text
        allowFontScaling={false}
        style={{
          fontFamily: fontFamilyFor(900),
          fontSize: size,
          lineHeight: Math.round(size * 1.1),
          letterSpacing: -0.07 * size,
          color: colors.text,
          transform: [{ skewX: '-7deg' }],
        }}>
        Flava
      </Text>
    </View>
  );
}
