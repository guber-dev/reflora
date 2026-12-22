import Ionicons from '@expo/vector-icons/Ionicons';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, View } from 'react-native';

import { BouquetPhoto } from '@/components/bouquet-photo';
import { type ListingCard, videoUrl } from '@/lib/listings';
import { t } from '@/lib/i18n';

/**
 * Swipeable gallery of a listing: all photos, then the product video (if any).
 * Tapping a photo calls onOpen(photoIndex), e.g. to show a fullscreen zoom viewer.
 */
export function ListingGallery({
  card,
  width,
  height,
  onOpen,
}: {
  card: Pick<ListingCard, 'photos' | 'tags' | 'video'>;
  width: number;
  height: number;
  onOpen?: (photoIndex: number) => void;
}) {
  const [page, setPage] = useState(0);
  const scroller = useRef<ScrollViewInstance>(null);
  const photoSlides = card.photos.length ? card.photos.length : 1; // placeholder when no photos
  const hasVideo = !!card.video;
  const total = photoSlides + (hasVideo ? 1 : 0);

  function goTo(i: number) {
    scroller.current?.scrollTo({ x: i * width, animated: true });
    setPage(i);
  }

  return (
    <View style={{ width, height }}>
      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(e) => {
          const p = Math.round(e.nativeEvent.contentOffset.x / width);
          if (p !== page) setPage(p);
        }}>
        {Array.from({ length: photoSlides }, (_, i) => (
          <Pressable
            key={`p${i}`}
            accessibilityRole="imagebutton"
            accessibilityLabel={t('Фото {i} из {n}', { i: i + 1, n: card.photos.length || 1 })}
            disabled={!onOpen || !card.photos.length}
            onPress={() => onOpen?.(i)}
            style={{ width, height }}>
            <BouquetPhoto card={card} index={i} />
          </Pressable>
        ))}
        {hasVideo ? (
          <View style={{ width, height }}>
            <VideoSlide uri={videoUrl(card.video!)} active={page === photoSlides} />
          </View>
        ) : null}
      </ScrollView>
      {total > 1 && !(hasVideo && page === photoSlides) ? (
        <View style={styles.dots} pointerEvents="box-none">
          {Array.from({ length: total }, (_, i) =>
            hasVideo && i === photoSlides ? (
              <Pressable key={i} onPress={() => goTo(i)} accessibilityLabel={t('Видео')} hitSlop={8}>
                <Ionicons name="play" size={10} color={i === page ? '#fff' : 'rgba(255,255,255,0.6)'} />
              </Pressable>
            ) : (
              <Pressable key={i} onPress={() => goTo(i)} accessibilityLabel={t('Фото {i}', { i: i + 1 })} hitSlop={8}>
                <View style={[styles.dot, i === page && styles.dotActive]} />
              </Pressable>
            ),
          )}
        </View>
      ) : null}
      {hasVideo && page < photoSlides ? (
        <Pressable style={styles.videoChip} onPress={() => goTo(photoSlides)} accessibilityRole="button" accessibilityLabel={t('Смотреть видео')}>
          <Ionicons name="play-circle" size={16} color="#fff" />
        </Pressable>
      ) : null}
    </View>
  );
}

export function VideoSlide({ uri, active, controls = true }: { uri: string; active: boolean; controls?: boolean }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
  });
  useEffect(() => {
    if (active) player.play();
    else player.pause();
  }, [active, player]);
  return <VideoView player={player} style={styles.video} contentFit="cover" nativeControls={controls} fullscreenOptions={{ enable: true }} />;
}

const styles = StyleSheet.create({
  dots: { position: 'absolute', bottom: 40, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.5)' },
  dotActive: { backgroundColor: '#fff', width: 18 },
  video: { width: '100%', height: '100%', backgroundColor: '#000' },
  videoChip: {
    position: 'absolute',
    bottom: 36,
    right: 16,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
