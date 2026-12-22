// «Намекай красиво»: a drawn map of Bishkek with a heart instead of a pin (design kit, LoveMap).
// An illustration only: no location is requested. Map colours are fixed, as on a paper map, in both themes.
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useEffect } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, G, Path, Pattern, Rect, Text as SvgText } from 'react-native-svg';

import { Text } from '@/components/ui';
import { fontFamilyFor } from '@/theme/tokens';
import { t } from '@/lib/i18n';

const HEART = require('@/assets/images/onboarding/heart.webp');
const TRACK = 'M-40 256H157Q175 256 175 236V212Q175 193 191 193H224Q233 193 233 180V155';

export function LoveMap({ label = t('Адрес скрыт'), style }: { label?: string; style?: ViewStyle }) {
  const reduced = useReducedMotion();
  const bob = useSharedValue(0);
  const ripple = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    bob.value = withRepeat(
      withSequence(withTiming(-6, { duration: 2000, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 2000, easing: Easing.inOut(Easing.sin) })),
      -1,
    );
    ripple.value = withRepeat(withTiming(1, { duration: 2400, easing: Easing.out(Easing.quad) }), -1);
  }, [reduced, bob, ripple]);
  const heartStyle = useAnimatedStyle(() => ({ transform: [{ translateY: bob.value }] }));
  const rippleStyle = useAnimatedStyle(() => ({ opacity: 0.5 * (1 - ripple.value), transform: [{ scale: 1 + ripple.value * 1.6 }] }));

  return (
    <View style={[styles.box, style]} accessibilityLabel={t('Иллюстрация карты Бишкека')}>
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 360 350" preserveAspectRatio="xMidYMid slice">
        <Defs>
          <Pattern id="blocks" x="0" y="0" width="80" height="64" patternUnits="userSpaceOnUse">
            <Rect width="80" height="64" fill="#f8ebe7" />
            <Rect x="2" y="2" width="45" height="35" rx="3" fill="#f0dcda" />
            <Rect x="51" y="2" width="27" height="35" rx="3" fill="#eddcda" />
            <Rect x="2" y="41" width="76" height="21" rx="3" fill="#f2e2df" />
            <Path d="M0 64V0H80" fill="none" stroke="#fff" strokeWidth="4" />
          </Pattern>
        </Defs>
        <G transform="rotate(-13 180 175)">
          <Path fill="url(#blocks)" d="M-60-60H430V430H-60Z" />
          <G fill="#c6dec2">
            <Rect x="4" y="5" width="72" height="54" rx="5" />
            <Rect x="244" y="69" width="72" height="56" rx="7" />
            <Rect x="4" y="198" width="72" height="53" rx="8" />
            <Rect x="246" y="264" width="70" height="113" rx="7" />
          </G>
          <Path d="M-40 88Q74 124 107 187T211 304Q240 316 252 406" fill="none" stroke="#aed9eb" strokeWidth="10" />
          <Path d="M-40 193H410M-45 65H449M-43 318H430M80-40V382M320-30V393M232-70V188M198 193V399" stroke="white" strokeWidth="10" fill="none" />
          <Path d={TRACK} stroke="#fffcf9" strokeWidth="8" fill="none" />
          <Path d={TRACK} stroke="#e43852" strokeLinecap="round" strokeWidth="4" strokeDasharray="1 10" fill="none" />
          <G fill="#897570" fontFamily={fontFamilyFor(500)} fontSize="9">
            <SvgText x="30" y="181">{t('проспект Чуй')}</SvgText>
            <SvgText x="254" y="308">{t('Боконбаева')}</SvgText>
            <SvgText x="93" y="57">{t('Фрунзе')}</SvgText>
            <SvgText x="10" y="366" transform="rotate(-90 14 278)">{t('Манаса')}</SvgText>
          </G>
        </G>
        <SvgText x="34" y="80" fontSize="22" fontFamily={fontFamilyFor(700)} fill="#695756" letterSpacing="-1">
          {t('Бишкек')}
        </SvgText>
      </Svg>
      <View style={styles.pin} pointerEvents="none">
        <Animated.View style={[styles.ripple, rippleStyle]} />
        <View style={styles.dot} />
        <Animated.View style={[styles.heart, heartStyle]}>
          <Image source={HEART} style={StyleSheet.absoluteFill} contentFit="contain" />
        </Animated.View>
      </View>
      <View style={styles.label}>
        <Ionicons name="lock-closed" size={16} color="#EC2744" />
        <Text style={styles.labelText}>{label}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: '100%', height: 300, borderRadius: 28, overflow: 'hidden', backgroundColor: '#FFE7E4', alignItems: 'center' },
  pin: { position: 'absolute', left: '63%', top: '41%', width: '25%', aspectRatio: 1, marginLeft: '-12.5%', marginTop: '-12.5%', alignItems: 'center', justifyContent: 'flex-end' },
  ripple: { position: 'absolute', bottom: '-8%', width: '36%', aspectRatio: 1, borderRadius: 999, backgroundColor: '#FD354840' },
  dot: { position: 'absolute', bottom: '-2%', width: '20%', aspectRatio: 1, borderRadius: 999, backgroundColor: '#FD35483B' },
  heart: { width: '100%', aspectRatio: 1, marginBottom: '6%' },
  label: {
    position: 'absolute',
    bottom: '12%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    paddingVertical: 12,
    paddingHorizontal: 17,
    transform: [{ rotate: '-5deg' }],
    boxShadow: '0 5px 20px rgba(87, 27, 34, 0.13)',
  },
  labelText: { color: '#322127', fontSize: 15, fontWeight: '600' },
});
