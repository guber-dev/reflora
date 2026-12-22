import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import { BouquetPhoto } from '@/components/bouquet-photo';
import { VideoSlide } from '@/components/listing-gallery';
import { type ListingCard, videoUrl } from '@/lib/listings';
import { t } from '@/lib/i18n';

/**
 * Bouquet media in the style of Instagram stories: one photo (or the video) at a time,
 * tap the left part to go back, the right part to go forward. Segments on top show where you are.
 */
export function StoryMedia({
  card,
  progress,
  onZoom,
  initial = 0,
  onIndex,
}: {
  card: Pick<ListingCard, 'id' | 'photos' | 'tags' | 'video'>;
  progress: SharedValue<number>;
  onZoom?: (photoIndex: number) => void;
  initial?: number;
  onIndex?: (i: number) => void;
}) {
  const [i, setI] = useState(initial);
  const photoSlides = card.photos.length || 1;
  const hasVideo = !!card.video;
  const total = photoSlides + (hasVideo ? 1 : 0);
  const isVideo = hasVideo && i === photoSlides;

  useEffect(() => onIndex?.(i), [i]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View style={StyleSheet.absoluteFill}>
      {/* All photos stay mounted (hidden) so switching is instant and nothing reloads. */}
      {Array.from({ length: photoSlides }, (_, k) => (
        <View key={k} style={[StyleSheet.absoluteFill, { opacity: !isVideo && k === i ? 1 : 0 }]}>
          <BouquetPhoto card={card} index={k} fade={false} />
        </View>
      ))}
      {isVideo ? <VideoSlide uri={videoUrl(card.video!)} active controls={false} /> : null}
      {total > 1 ? (
        <>
          <Pressable
            accessibilityLabel={t('Предыдущее фото')}
            onPress={() => setI((v) => Math.max(0, v - 1))}
            style={[styles.zone, styles.left]}
          />
          <Pressable
            accessibilityLabel={t('Следующее фото')}
            onPress={() => setI((v) => Math.min(total - 1, v + 1))}
            style={[styles.zone, styles.right]}
          />
        </>
      ) : card.photos.length ? (
        <Pressable accessibilityLabel={t('Открыть фото')} onPress={() => onZoom?.(0)} style={StyleSheet.absoluteFill} />
      ) : null}
      <StoryBars total={total} index={i} />
    </View>
  );
}

/** Segments on top of the media: how many photos/videos there are and which one is shown. Same place in the feed card and the opened bouquet. */
export function StoryBars({ total, index }: { total: number; index: number }) {
  if (total < 2) return null;
  return (
    <View style={styles.bars} pointerEvents="none">
      {Array.from({ length: total }, (_, k) => (
        <View key={k} style={[styles.bar, k <= index && styles.barOn]} />
      ))}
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
