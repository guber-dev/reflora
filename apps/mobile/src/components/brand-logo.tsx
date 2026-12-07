// Flava lockup: the heart (its mood changes, see lib/heart) + «flava» wordmark for the active theme.
import { Image, type ImageStyle, type StyleProp, View } from 'react-native';

import { useHeart } from '@/lib/heart';
import { useTheme } from '@/theme/theme';

const HEART = {
  ok: require('@/assets/images/heart-ok.png'),
  down: require('@/assets/images/heart-down.png'),
  sad: require('@/assets/images/heart-sad.png'),
  verysad: require('@/assets/images/heart-verysad.png'),
};
const HEART_RATIO = 844 / 758;
const WORD_RATIO = 4780 / 1603;

export function BrandLogo({ height = 28, style }: { height?: number; style?: StyleProp<ImageStyle> }) {
  const { scheme } = useTheme();
  const { mood } = useHeart();
  const wordH = Math.round(height / 1.45);
  return (
    <View
      accessibilityRole="header"
      accessibilityLabel="Flava"
      style={{ flexDirection: 'row', alignItems: 'center', gap: Math.round(height * 0.12) }}>
      <Image source={HEART[mood]} style={[{ width: Math.round(height * HEART_RATIO), height }, style]} resizeMode="contain" />
      <Image
        source={scheme === 'dark' ? require('@/assets/images/wordmark-dark.png') : require('@/assets/images/wordmark-light.png')}
        style={{ width: Math.round(wordH * WORD_RATIO), height: wordH }}
        resizeMode="contain"
      />
    </View>
  );
}
