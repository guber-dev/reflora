import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, interpolate, type SharedValue, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';

import { ListingGallery } from '@/components/listing-gallery';
import { EmptyState } from '@/components/empty-state';
import { PhotoViewer } from '@/components/photo-viewer';
import { ListingTile } from '@/components/listing-tile';
import { StoryMedia } from '@/components/story-media';
import { CardInfo } from '@/components/swipe-deck';
import { ShopLocation } from '@/components/shop-location';
import { Button, Screen, Text } from '@/components/ui';
import { VerifiedBadge } from '@/components/verified-badge';
import { track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { fetchListing, fetchTaxonomy, type ListingCard, photoUrl, searchListings, toggleFavorite } from '@/lib/listings';
import { hasReportedListing, reportListing, reportReasons } from '@/lib/account';
import { shareLink } from '@/lib/share';
import { supabase } from '@/lib/supabase';
import { layout, radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

const conditionLabel = { new: 'Свежий', excellent: 'Отличное', good: 'Хорошее' } as const;

/**
 * Bouquet details. Shown as a full page (/listing/[id], e.g. from a shared link) and
 * as a sheet that opens in place over the feed (Tinder-style), so it takes the
 * already loaded card as `initial` and calls `onClose` instead of navigating back.
 */
export function ListingDetail({
  id: firstId,
  initial,
  onClose,
  inline,
  photoIndex,
  onPhotoIndex,
}: {
  id: string;
  initial?: ListingCard | null;
  onClose?: () => void;
  /**
   * Opens the details inside the feed, in place of the card: the media shrinks to the top and the
   * details slide up under it. `progress` is 0 for the feed card and 1 for open; width/height are
   * the feed card's size. Must be rendered as a child of the (clipping) feed body.
   */
  inline?: { progress: SharedValue<number>; width: number; height: number };
  /** Inline only: photo the media starts on, and a callback when it changes (the feed card follows). */
  photoIndex?: number;
  onPhotoIndex?: (i: number) => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  const { session } = useAuth();
  const [id, setId] = useState(firstId);
  const scroller = useRef<ScrollViewInstance>(null);
  const { width } = useWindowDimensions();
  const [card, setCard] = useState<ListingCard | null>(initial ?? null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>(initial ? 'ready' : 'loading');
  const [fav, setFav] = useState(!!initial?.is_favorite);
  const [note, setNote] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reported, setReported] = useState(false);
  const [viewerAt, setViewerAt] = useState<number | null>(null);
  const [shop, setShop] = useState<{ address: string | null; map_url: string | null } | null>(null);
  const photoW = inline ? inline.width : Math.min(width, layout.maxContentWidth);

  // In-place opening (inline): the media goes from the full card to ~half the height.
  const idle = useSharedValue(0);
  const p = inline?.progress ?? idle;
  const H = inline?.height ?? 0;
  const mediaOpen = Math.round(H * 0.5);
  // The first frames fade in over the identical feed card, so a not yet painted image never shows as a flash.
  const mediaStyle = useAnimatedStyle(() => ({ height: interpolate(p.value, [0, 1], [H, mediaOpen]), opacity: Math.min(1, 0.4 + p.value * 30) }));
  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(p.value, [0, 1], [H - (mediaOpen - radius.xl), 0]) }],
  }));
  const infoStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - p.value * 4) }));
  const topStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, p.value * 2 - 1) }));
  useEffect(() => {
    if (inline) p.value = withTiming(1, { duration: 340, easing: Easing.out(Easing.cubic) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const closeInline = () => onClose?.();
  // Pull the top of the sheet down to close: the media grows back to the full card as you drag.
  const pull = usePanGesture({
    onUpdate: (e) => {
      'worklet';
      p.value = Math.max(0, Math.min(1, 1 - Math.max(0, e.translationY) / Math.max(1, H - mediaOpen)));
    },
    onDeactivate: (e) => {
      'worklet';
      if (e.translationY > 70 || e.velocityY > 700) {
        p.value = withTiming(0, { duration: 220, easing: Easing.out(Easing.cubic) }, (done) => {
          'worklet';
          if (done) scheduleOnRN(closeInline);
        });
      } else {
        p.value = withSpring(1);
      }
    },
  });
  function closeAnimated() {
    p.value = withTiming(0, { duration: 280, easing: Easing.out(Easing.cubic) }, (done) => {
      'worklet';
      if (done) scheduleOnRN(closeInline);
    });
  }

  useEffect(() => {
    if (!id) return;
    setReported(false);
    setReportOpen(false);
    setNote(null);
    fetchListing(id)
      .then((c) => {
        setCard(c);
        setFav(!!c?.is_favorite);
        setState(c ? 'ready' : 'missing');
      })
      .catch(() => setState('missing'));
    if (session) hasReportedListing(id).then(setReported).catch(() => undefined);
  }, [id, session?.user.id]);

  /** Opens another bouquet inside the same sheet. */
  function openOther(c: ListingCard) {
    setCard(c);
    setFav(!!c.is_favorite);
    setId(c.id);
    scroller.current?.scrollTo({ y: 0, animated: false });
  }

  /** Leaves the sheet before navigating elsewhere, so it does not stay on top of the next screen. */
  function go(action: () => void) {
    onClose?.();
    action();
  }

  // Shops show their exact address with a 2GIS link (never for anonymous listings).
  const shopSellerId = card && card.seller_type === 'shop' && !card.is_anonymous ? card.seller_id : null;
  useEffect(() => {
    setShop(null);
    if (!shopSellerId) return;
    supabase
      .from('sellers')
      .select('address, map_url')
      .eq('id', shopSellerId)
      .maybeSingle()
      .then(({ data }) => setShop((data as { address: string | null; map_url: string | null } | null) ?? null));
  }, [shopSellerId]);

  const back = () => (inline ? closeAnimated() : onClose ? onClose() : router.canGoBack() ? router.back() : router.replace('/'));

  if (state === 'loading') {
    return (
      <Screen>
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </Screen>
    );
  }
  if (!card) {
    return (
      <Screen>
        <EmptyState icon="flower" title="Букет не найден" text="Возможно, его уже купили." action={onClose ? { title: 'Закрыть', onPress: onClose } : { title: 'К букетам', href: '/' }} />
      </Screen>
    );
  }

  const soldOut = card.status !== 'active' || card.available_qty < 1;
  const blocked = soldOut || reported;
  const tagNames = card.tags.filter((t) => t.kind !== 'color').map((t) => t.name);

  async function onFavorite() {
    if (!session) return go(() => router.push('/auth'));
    if (reported) return;
    const next = await toggleFavorite(card!.id).catch(() => fav);
    setFav(next);
    if (next) track('favorite_added', { listing_id: card!.id, source: 'listing' });
  }

  async function onShare() {
    if (!session) return go(() => router.push('/auth'));
    try {
      const r = await shareLink('listing', card!.id, `${card!.title} — ${formatMoney(card!.price_minor)}`);
      if (r === 'copied') setNote('Ссылка скопирована');
    } catch {
      setNote('Не получилось создать ссылку');
    }
  }

  async function onReport(reason: string) {
    if (!session) return go(() => router.push('/auth'));
    try {
      await reportListing(card!.id, reason);
      setReported(true);
      setReportOpen(false);
    } catch {
      setNote('Не получилось отправить жалобу, попробуйте ещё раз');
    }
  }

  function onBuy() {
    if (!session) return go(() => router.push('/auth'));
    if (reported) return;
    track('checkout_started', { listing_id: card!.id });
    go(() => router.push({ pathname: '/checkout/[id]', params: { id: card!.id } }));
  }

  const content = (
          <View style={[styles.sheet, inline && styles.sheetInline]}>
            {reported ? (
              <View style={styles.reportedBanner}>
                <Ionicons name="flag" size={18} color={colors.danger} />
                <View style={styles.reportedText}>
                  <Text variant="label" tone="dark">Вы пожаловались на этот букет</Text>
                  <Text variant="caption" tone="darkMuted">Мы проверим его в течение суток. Пока идёт проверка, купить его или добавить в избранное нельзя.</Text>
                </View>
              </View>
            ) : null}
            {card.seller_is_demo ? (
              <View style={styles.demo}>
                <Text variant="caption" tone="dark">Тестовый букет: заказ не будет выполнен</Text>
              </View>
            ) : null}
            <View style={styles.priceRow}>
              <Text variant="title" tone="dark">{formatMoney(card.price_minor)}</Text>
              {card.old_price_minor ? (
                <Text tone="darkMuted" style={styles.old}>{formatMoney(card.old_price_minor)}</Text>
              ) : null}
            </View>
            <Text variant="heading" tone="dark">{card.title}</Text>
            {card.composition ? <Text tone="darkMuted">{card.composition}</Text> : null}

            {tagNames.length ? (
              <View style={styles.tags}>
                {tagNames.map((n) => (
                  <View key={n} style={styles.tag}>
                    <Text variant="caption" tone="dark">{n}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            <View style={styles.facts}>
              {card.is_anonymous ? (
                <Fact icon="storefront-outline" text={card.seller_name} />
              ) : (
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={`Продавец ${card.seller_name}`}
                  onPress={() => go(() => router.push({ pathname: '/seller/[id]', params: { id: card.seller_id } }))}
                  style={styles.fact}>
                  <Ionicons name="storefront-outline" size={16} color={colors.paperMuted} />
                  <View style={styles.sellerName}>
                    <Text tone="dark" style={styles.sellerText} numberOfLines={1}>{card.seller_name}</Text>
                    {card.seller_verified ? <VerifiedBadge size={16} /> : null}
                    <Text tone="darkMuted">{card.seller_type === 'shop' ? '· магазин' : ''}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.paperMuted} />
                </Pressable>
              )}
              {shop && (shop.address || shop.map_url) ? (
                <ShopLocation address={shop.address} mapUrl={shop.map_url} source="listing" onPaper />
              ) : null}
              {card.condition && card.seller_type !== 'shop' && card.condition !== 'new' ? <Fact icon="sparkles-outline" text={`Состояние: ${conditionLabel[card.condition]}`} /> : null}
              <Fact
                icon="bicycle-outline"
                text={[
                  card.pickup_available ? 'Самовывоз' : null,
                  card.delivery_available ? `Доставка ${card.delivery_price_minor ? formatMoney(card.delivery_price_minor) : 'бесплатно'}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              />
            </View>
            {card.description ? <Text tone="dark" style={styles.desc}>{card.description}</Text> : null}
            {note ? <Text variant="caption" tone="darkMuted">{note}</Text> : null}
            {!card.is_mine ? (
              <View style={styles.report}>
                {reported ? null : reportOpen ? (
                  <>
                    <Text variant="label" tone="dark">Что не так с букетом?</Text>
                    {reportReasons.map((r) => (
                      <Pressable key={r} accessibilityRole="button" onPress={() => onReport(r)} style={styles.reportReason}>
                        <Text tone="dark">{r}</Text>
                      </Pressable>
                    ))}
                    <Pressable accessibilityRole="button" onPress={() => setReportOpen(false)}>
                      <Text variant="caption" tone="darkMuted">Отмена</Text>
                    </Pressable>
                  </>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => (session ? setReportOpen(true) : go(() => router.push('/auth')))}
                    style={styles.reportLink}>
                    <Ionicons name="flag-outline" size={14} color={colors.paperMuted} />
                    <Text variant="caption" tone="darkMuted">Пожаловаться на объявление</Text>
                  </Pressable>
                )}
              </View>
            ) : null}
            <Recommendations card={card} onOpen={openOther} onAll={() => go(() => router.push('/catalog'))} />
          </View>
  );
  const topButtons = (
    <>
      <IconButton icon="chevron-back" label="Назад" onPress={back} />
      <View style={styles.topRight}>
        <IconButton icon="share-outline" label="Поделиться" onPress={onShare} />
        {reported ? null : <IconButton icon={fav ? 'heart' : 'heart-outline'} label="В избранное" onPress={onFavorite} active={fav} />}
      </View>
    </>
  );
  const buyButton = card.is_mine ? (
    <Text tone="dark">Это ваш букет</Text>
  ) : (
    <Button title={reported ? 'Жалоба отправлена' : soldOut ? 'Уже купили' : 'Купить'} disabled={blocked} onPress={onBuy} style={styles.buy} />
  );

  if (inline) {
    return (
      <>
        <Animated.View style={[styles.inMedia, mediaStyle]}>
          <StoryMedia key={card.id} card={card} progress={p} onZoom={setViewerAt} initial={card.id === firstId ? (photoIndex ?? 0) : 0} onIndex={card.id === firstId ? onPhotoIndex : undefined} />
          <Animated.View style={[StyleSheet.absoluteFill, infoStyle]} pointerEvents="none">
            <CardInfo card={card} />
          </Animated.View>
        </Animated.View>
        <Animated.View style={[styles.inSheet, { top: mediaOpen - radius.xl, height: H - mediaOpen + radius.xl }, sheetStyle]}>
          <GestureDetector gesture={pull}>
            <View style={styles.inHandle} accessibilityLabel="Потяните вниз, чтобы закрыть">
              <View style={styles.inGrip} />
            </View>
          </GestureDetector>
          <ScrollView ref={scroller} contentContainerStyle={styles.inScroll}>
            {content}
          </ScrollView>
          <View style={styles.inBottom}>{buyButton}</View>
        </Animated.View>
        <Animated.View style={[styles.inTop, topStyle]} pointerEvents="box-none">
          {topButtons}
        </Animated.View>
        <PhotoViewer urls={card.photos.map(photoUrl)} index={viewerAt ?? 0} visible={viewerAt !== null} onClose={() => setViewerAt(null)} />
      </>
    );
  }

  return (
    <View style={styles.root}>
      <ScrollView ref={scroller} contentContainerStyle={styles.scroll}>
        <View style={[styles.column, { width: photoW }]}>
          <ListingGallery card={card} width={photoW} height={photoW * 1.15} onOpen={setViewerAt} />

          {content}
        </View>
      </ScrollView>

      <PhotoViewer
        urls={card.photos.map(photoUrl)}
        index={viewerAt ?? 0}
        visible={viewerAt !== null}
        onClose={() => setViewerAt(null)}
      />

      <SafeAreaView edges={['top']} style={styles.topBar} pointerEvents="box-none">
        <View style={[styles.topRow, { width: photoW }]} pointerEvents="box-none">
          {topButtons}
        </View>
      </SafeAreaView>

      <SafeAreaView edges={['bottom']} style={styles.bottom}>
        <View style={[styles.bottomRow, { width: photoW }]}>
          {buyButton}
        </View>
      </SafeAreaView>
    </View>
  );
}

/** «Вам также могут понравиться»: bouquets of other flowers than this one; the set changes with the bouquet. */
function Recommendations({ card, onOpen, onAll }: { card: ListingCard; onOpen: (c: ListingCard) => void; onAll: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  const [items, setItems] = useState<{ card: ListingCard; flower: string }[]>([]);

  useEffect(() => {
    let alive = true;
    setItems([]);
    (async () => {
      const taxonomy = await fetchTaxonomy();
      const mine = new Set(card.tags.filter((t) => t.kind === 'flower').map((t) => t.id));
      const others = taxonomy.filter((t) => t.kind === 'flower' && !mine.has(t.id));
      // rotate by a hash of the bouquet id so different bouquets suggest different flowers
      const h = [...card.id].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
      const start = others.length ? h % others.length : 0;
      const picked = [...others.slice(start), ...others.slice(0, start)].slice(0, 5);
      const found = await Promise.all(
        picked.map((t) =>
          searchListings({ tags: [t.id] })
            .then((r) => ({ t, c: r.find((x) => x.id !== card.id && x.status === 'active' && x.available_qty > 0) }))
            .catch(() => ({ t, c: undefined })),
        ),
      );
      const seen = new Set<string>();
      const list: { card: ListingCard; flower: string }[] = [];
      for (const f of found) {
        if (f.c && !seen.has(f.c.id)) {
          seen.add(f.c.id);
          list.push({ card: f.c, flower: f.t.name });
        }
      }
      if (alive) setItems(list.slice(0, 4));
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [card.id]);

  if (!items.length) return null;
  return (
    <View style={styles.recs}>
      <Text variant="heading" tone="dark">Вам также могут понравиться</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.recsRow}>
        {items.map((i) => (
          <View key={i.card.id} style={styles.recTile}>
            <ListingTile card={i.card} source="listing_recs" onOpen={onOpen} />
            <Text variant="caption" tone="darkMuted">{i.flower}</Text>
          </View>
        ))}
      </ScrollView>
      <Pressable accessibilityRole="button" onPress={onAll} style={styles.recsAll}>
        <Text variant="label" tone="dark">Смотреть все</Text>
        <Ionicons name="arrow-forward" size={16} color={colors.paperText} />
      </Pressable>
    </View>
  );
}

function Fact({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  const styles = useStyles();
  const colors = useColors();
  if (!text) return null;
  return (
    <View style={styles.fact}>
      <Ionicons name={icon} size={16} color={colors.paperMuted} />
      <Text tone="dark" style={styles.factText}>{text}</Text>
    </View>
  );
}

function IconButton({ icon, label, onPress, active }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; active?: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.iconBtn}>
      <Ionicons name={icon} size={22} color={active ? colors.accent : '#FFFFFF'} />
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  reportedBanner: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start', backgroundColor: '#FDE7E4', borderWidth: 1, borderColor: colors.danger, borderRadius: radius.md, padding: space.md, marginBottom: space.sm },
  reportedText: { flex: 1, gap: 2 },
  recs: { marginTop: space.xl, gap: space.md },
  recsRow: { gap: space.md },
  recTile: { width: 140, gap: 2 },
  recsAll: { flexDirection: 'row', alignItems: 'center', gap: space.xs, alignSelf: 'flex-start', paddingVertical: space.xs },
  report: { marginTop: space.lg, gap: space.sm },
  reportLink: { flexDirection: 'row', alignItems: 'center', gap: space.xs, alignSelf: 'flex-start', paddingVertical: space.xs },
  reportReason: { paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.paperMuted },
  sheetInline: { marginTop: 0, minHeight: 0 },
  inMedia: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 1, overflow: 'hidden', backgroundColor: '#000' },
  inSheet: { position: 'absolute', left: 0, right: 0, zIndex: 3, backgroundColor: colors.paper, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, overflow: 'hidden' },
  inScroll: { paddingBottom: 110 },
  inHandle: { height: 40, alignItems: 'center', paddingTop: space.sm },
  inGrip: { width: 40, height: 5, borderRadius: 3, backgroundColor: colors.paperMuted, opacity: 0.5 },
  inBottom: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: space.lg, backgroundColor: colors.paper },
  inTop: { position: 'absolute', top: 14, left: 0, right: 0, zIndex: 4, flexDirection: 'row', justifyContent: 'space-between', padding: space.lg },
  root: { flex: 1, backgroundColor: colors.paper },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { alignItems: 'center', paddingBottom: 140, backgroundColor: colors.paper },
  column: { maxWidth: layout.maxContentWidth },
  sheet: {
    marginTop: -space.xl,
    backgroundColor: colors.paper,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: space.xl,
    gap: space.sm,
    minHeight: 320,
  },
  demo: { backgroundColor: '#FFE4B8', borderRadius: radius.sm, padding: space.sm, marginBottom: space.xs },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  old: { textDecorationLine: 'line-through' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.xs },
  tag: { backgroundColor: '#E6E6EB', borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 4 },
  facts: { gap: space.sm, marginTop: space.md },
  fact: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  factText: { flex: 1 },
  sellerName: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
  sellerText: { flexShrink: 1 },
  desc: { marginTop: space.md },
  topBar: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', padding: space.lg, maxWidth: layout.maxContentWidth },
  topRight: { flexDirection: 'row', gap: space.sm },
  iconBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', backgroundColor: colors.paper },
  bottomRow: { padding: space.lg, maxWidth: layout.maxContentWidth, alignItems: 'stretch' },
  buy: { alignSelf: 'stretch' },
}));
