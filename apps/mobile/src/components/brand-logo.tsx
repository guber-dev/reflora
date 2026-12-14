// Flava lockup: the heart (its mood changes, see lib/heart) + the «Flava» wordmark set in Onest 900,
// slanted like the kit's lockup (word skewX −7°, tracking −0.07em). The heart stays static.
import { Image, type ImageStyle, type StyleProp, Text, View } from 'react-native';

import { useHeart } from '@/lib/heart';
import { useColors } from '@/theme/theme';
import { fontFamilyFor } from '@/theme/tokens';

const HEART = {
  ok: require('@/assets/images/heart-ok.png'),
  down: require('@/assets/images/heart-down.png'),
  sad: require('@/assets/images/heart-sad.png'),
  verysad: require('@/assets/images/heart-verysad.png'),
};
const HEART_RATIO = 844 / 758;

export function BrandLogo({ height = 28, style }: { height?: number; style?: StyleProp<ImageStyle> }) {
  const colors = useColors();
  const { mood } = useHeart();
  const size = Math.round(height * 1.05);
  return (
    <View
      accessibilityRole="header"
      accessibilityLabel="Flava"
      style={{ flexDirection: 'row', alignItems: 'center', gap: Math.round(height * 0.16) }}>
      <Image source={HEART[mood]} style={[{ width: Math.round(height * HEART_RATIO), height }, style]} resizeMode="contain" />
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
