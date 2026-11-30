import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { type ImageStyle, Platform, StyleSheet, View, type ViewStyle } from 'react-native';

import { type ListingCard, photoUrl, placeholderColors } from '@/lib/listings';

/** First photo of a bouquet, or a tinted placeholder for test bouquets without photos. */
export function BouquetPhoto({ card, index = 0, style }: { card: Pick<ListingCard, 'photos' | 'tags'>; index?: number; style?: ViewStyle }) {
  const path = card.photos[index];
  if (path) {
    return <Image source={{ uri: photoUrl(path) }} style={[styles.fill as ImageStyle, style as ImageStyle]} contentFit="cover" transition={150} />;
  }
  const [a, b] = placeholderColors(card);
  return (
    <View
      style={[
        styles.fill,
        styles.center,
        gradient(`linear-gradient(160deg, ${a}, ${b})`, b),
        style,
      ]}>
      <Ionicons name="flower" size={96} color="rgba(255,255,255,0.55)" />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%' },
  center: { alignItems: 'center', justifyContent: 'center' },
});

/** CSS gradient on web, experimental_backgroundImage on native, solid colour as fallback. */
export function gradient(css: string, fallback: string): ViewStyle {
  return (Platform.OS === 'web'
    ? { backgroundColor: fallback, backgroundImage: css }
    : { backgroundColor: fallback, experimental_backgroundImage: css }) as ViewStyle;
}
