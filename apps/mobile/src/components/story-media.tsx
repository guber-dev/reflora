import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';

import { BouquetPhoto } from '@/components/bouquet-photo';
import { VideoSlide } from '@/components/listing-gallery';
import { type ListingCard, videoUrl } from '@/lib/listings';

/**
 * Bouquet media in the style of Instagram stories: one photo (or the video) at a time,
 * tap the left part to go back, the right part to go forward. Segments on top show where you are.
 * `progress` (0 = card in the feed, 1 = details open) fades the segments in.
 */
export function StoryMedia({
  card,
  progress,
  onZoom,
}: {
  card: Pick<ListingCard, 'id' | 'photos' | 'tags' | 'video'>;
  progress: SharedValue<number>;
  onZoom?: (photoIndex: number) => void;
}) {
  const [i, setI] = useState(0);
  const photoSlides = card.photos.length || 1;
  const hasVideo = !!card.video;
  const total = photoSlides + (hasVideo ? 1 : 0);
  const isVideo = hasVideo && i === photoSlides;

  useEffect(() => setI(0), [card.id]);

  const barsStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, progress.value * 2 - 1) }));

  return (
    <View style={StyleSheet.absoluteFill}>
      {isVideo ? <VideoSlide uri={videoUrl(card.video!)} active controls={false} /> : <BouquetPhoto card={card} index={i} fade={false} />}
      {total > 1 ? (
        <>
          <Pressable
            accessibilityLabel="Предыдущее фото"
            onPress={() => setI((v) => Math.max(0, v - 1))}
            style={[styles.zone, styles.left]}
          />
          <Pressable
            accessibilityLabel="Следующее фото"
            onPress={() => setI((v) => Math.min(total - 1, v + 1))}
            style={[styles.zone, styles.right]}
          />
        </>
      ) : card.photos.length ? (
        <Pressable accessibilityLabel="Открыть фото" onPress={() => onZoom?.(0)} style={StyleSheet.absoluteFill} />
      ) : null}
      {total > 1 ? (
        <Animated.View style={[styles.bars, barsStyle]} pointerEvents="none">
          {Array.from({ length: total }, (_, k) => (
            <View key={k} style={[styles.bar, k <= i && styles.barOn]} />
          ))}
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  zone: { position: 'absolute', top: 64, bottom: 0 },
  left: { left: 0, width: '35%' },
  right: { right: 0, width: '65%' },
  bars: { position: 'absolute', top: 8, left: 12, right: 12, flexDirection: 'row', gap: 4 },
  bar: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.4)' },
  barOn: { backgroundColor: '#fff' },
});
