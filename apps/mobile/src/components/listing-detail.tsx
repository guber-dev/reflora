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
import { StoryMedia } from '@/components/story-media';
import { CardInfo } from '@/components/swipe-deck';
import { ShopLocation } from '@/components/shop-location';
import { Button, Screen, Text } from '@/components/ui';
import { VerifiedBadge } from '@/components/verified-badge';
import { track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { compactCount, fetchListing, type ListingCard, photoUrl, toggleFavorite, withStats } from '@/lib/listings';
import { hasReportedListing, reportListing, reportReasons } from '@/lib/account';
import { shareLink } from '@/lib/share';
import { supabase } from '@/lib/supabase';
import { useTabBarLift } from '@/lib/tab-bar';
import { layout, radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';
import { useI18n, useT } from '@/lib/i18n';
import { type ListingTranslation, translateListing } from '@/lib/translate';

const conditionLabel = { new: 'Свежий', excellent: 'Отличное', good: 'Хорошее' } as const; // translated at render

/**
 * Bouquet details. Shown as a full page (/listing/[id], e.g. from a shared link) and
 * as a sheet that opens in place over the feed (Tinder-style), so it takes the
 * already loaded card as `initial` and calls `onClose` instead of navigating back.
 */
export function ListingDetail({
  id: firstId,
  initial,
  onClose,
  onClosing,
  inline,
  photoIndex,
  onPhotoIndex,
}: {
  id: string;
  initial?: ListingCard | null;
  onClose?: () => void;
  /** Inline only: called when the closing animation starts (the feed brings its tab bar back). */
  onClosing?: () => void;
  /**
   * Opens the details inside the feed, in place of the card: the media shrinks to the top and the
   * details slide up under it. `progress` is 0 for the feed card and 1 for open; width/height are
   * the feed body's size (down to the bottom edge, the tab bar hides while the bouquet is open) and
   * `cardHeight` the feed card's height above the bar. Must be rendered as a child of the (clipping) feed body.
   */
  inline?: { progress: SharedValue<number>; width: number; height: number; cardHeight?: number };
  /** Inline only: photo the media starts on, and a callback when it changes (the feed card follows). */
  photoIndex?: number;
  onPhotoIndex?: (i: number) => void;
}) {
  const styles = useStyles();
  const t = useT();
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
  // «Перевести»: machine translation of the shop's texts into the interface language (shops write in Russian).
  const { lang } = useI18n();
  const [tr, setTr] = useState<{ key: string; state: 'loading' | 'shown' | 'error'; data?: ListingTranslation } | null>(null);
  const trKey = `${id}:${lang}`;
  const trNow = tr?.key === trKey ? tr : null;
  async function toggleTranslation() {
    if (trNow?.state === 'shown') return setTr(null);
    if (trNow?.state === 'loading') return;
    setTr({ key: trKey, state: 'loading' });
    track('listing_translate');
    try {
      const data = await translateListing(id, lang);
      setTr((cur) => (cur?.key === trKey ? { key: trKey, state: 'shown', data } : cur));
    } catch {
      setTr((cur) => (cur?.key === trKey ? { key: trKey, state: 'error' } : cur));
    }
  }
  const photoW = inline ? inline.width : Math.min(width, layout.maxContentWidth);

  // In-place opening (inline): the media goes from the full card to ~half the height.
  const idle = useSharedValue(0);
  const p = inline?.progress ?? idle;
  const lift = useTabBarLift();
  const H = inline?.height ?? 0;
  const Hc = inline?.cardHeight ?? H;
  // The photo stays large: the details start low and run to the bottom edge, where the tab bar was.
  const mediaOpen = Math.round(Hc * 0.62);
  // The first frames fade in over the identical feed card, so a not yet painted image never shows as a flash.
  const mediaStyle = useAnimatedStyle(() => ({ height: interpolate(p.value, [0, 1], [Hc, mediaOpen]), opacity: Math.min(1, 0.4 + p.value * 30) }));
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
  const closingInline = () => onClosing?.();
  // Pull the top of the sheet down to close: the media grows back to the full card as you drag.
  function pullUpdate(e: { translationY: number }) {
    'worklet';
    p.value = Math.max(0, Math.min(1, 1 - Math.max(0, e.translationY) / Math.max(1, Hc - mediaOpen)));
  }
  function pullEnd(e: { translationY: number; velocityY: number }) {
    'worklet';
    if (e.translationY > 70 || e.velocityY > 700) {
      scheduleOnRN(closingInline);
      p.value = withTiming(0, { duration: 220, easing: Easing.out(Easing.cubic) }, (done) => {
        'worklet';
        if (done) scheduleOnRN(closeInline);
      });
    } else {
      p.value = withSpring(1);
    }
  }
  const pull = usePanGesture({ onUpdate: pullUpdate, onDeactivate: pullEnd });
  // The same pull on the photo itself: a vertical drag down closes, horizontal swipes stay with the photos.
  const pullMedia = usePanGesture({ onUpdate: pullUpdate, onDeactivate: pullEnd, activeOffsetY: [-12, 12], failOffsetX: [-14, 14] });
  function closeAnimated() {
    closingInline();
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
      .then((c) => (c ? withStats([c]).then(([x]) => x) : c))
      .then((c) => {
        setCard(c);
        setFav(!!c?.is_favorite);
        setState(c ? 'ready' : 'missing');
      })
      .catch(() => setState('missing'));
    if (session) hasReportedListing(id).then(setReported).catch(() => undefined);
  }, [id, session?.user.id]);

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
        <EmptyState icon="flower" title={t('Букет не найден')} text={t('Возможно, его уже купили.')} action={onClose ? { title: t('Закрыть'), onPress: onClose } : { title: t('К букетам'), href: '/' }} />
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
      if (r === 'copied') setNote(t('Ссылка скопирована'));
    } catch {
      setNote(t('Не получилось создать ссылку'));
    }
  }

  async function onReport(reason: string) {
    if (!session) return go(() => router.push('/auth'));
    try {
      await reportListing(card!.id, reason);
      setReported(true);
      setReportOpen(false);
    } catch {
      setNote(t('Не получилось отправить жалобу, попробуйте ещё раз'));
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
                  <Text variant="label" >{t('Вы пожаловались на этот букет')}</Text>
                  <Text variant="caption" tone="muted">{t('Мы проверим его в течение суток. Пока идёт проверка, купить его или добавить в избранное нельзя.')}</Text>
                </View>
              </View>
            ) : null}
            {card.seller_is_demo ? (
              <View style={styles.demo}>
                <Text variant="caption" >{t('Тестовый букет: заказ не будет выполнен')}</Text>
              </View>
            ) : null}
            {card.views != null ? (
              // design kit 05 · product: seen / liked counters above the title
              <View style={styles.stats}>
                <Ionicons name="eye-outline" size={16} color={colors.textMuted} />
                <Text variant="caption" tone="muted">{compactCount(card.views)}</Text>
                <Ionicons name="heart" size={14} color={colors.textMuted} style={styles.statGap} />
                <Text variant="caption" tone="muted">{compactCount(card.likes ?? 0)}</Text>
              </View>
            ) : null}
            <Text variant="title" style={styles.title}>{card.title}</Text>
            {card.old_price_minor ? (
              <View style={styles.priceRow}>
                <Text variant="heading">{formatMoney(card.price_minor)}</Text>
                <Text tone="muted" style={styles.old}>{formatMoney(card.old_price_minor)}</Text>
              </View>
            ) : null}
            {card.description ? (
              <Text tone="muted" style={styles.desc}>
                {trNow?.state === 'shown' && trNow.data?.description ? trNow.data.description : card.description}
              </Text>
            ) : null}
            {card.composition ? (
              <Text tone="muted">
                {t('Состав')}: {trNow?.state === 'shown' && trNow.data?.composition ? trNow.data.composition : card.composition}
              </Text>
            ) : null}
            {lang !== 'ru' && (card.description || card.composition) ? (
              <Pressable onPress={toggleTranslation} hitSlop={8} style={styles.translate} accessibilityRole="button">
                {trNow?.state === 'loading' ? (
                  <ActivityIndicator size="small" color={colors.textMuted} />
                ) : (
                  <Ionicons name="language-outline" size={16} color={colors.accent} />
                )}
                <Text variant="caption" style={{ color: colors.accent }}>
                  {trNow?.state === 'loading'
                    ? t('Переводим…')
                    : trNow?.state === 'shown'
                      ? t('Показать оригинал')
                      : trNow?.state === 'error'
                        ? `${t('Не удалось перевести')} · ${t('Перевести')}`
                        : t('Перевести')}
                </Text>
                {trNow?.state === 'shown' ? (
                  <Text variant="caption" tone="muted">· {t('Переведено автоматически')}</Text>
                ) : null}
              </Pressable>
            ) : null}

            {tagNames.length ? (
              <View style={styles.tags}>
                {tagNames.map((n) => (
                  <View key={n} style={styles.tag}>
                    <Text variant="caption" >{n}</Text>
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
                  accessibilityLabel={`${t('Магазин')} ${card.seller_name}`}
                  onPress={() => go(() => router.push({ pathname: '/seller/[id]', params: { id: card.seller_id } }))}
                  style={styles.shopLink}>
                  <View style={styles.mark}>
                    <Ionicons name="storefront-outline" size={21} color={colors.brand} />
                  </View>
                  <View style={styles.sellerName}>
                    <Text variant="label" style={styles.sellerText} numberOfLines={1}>{card.seller_name}</Text>
                    {card.seller_verified ? <VerifiedBadge size={16} /> : null}
                  </View>
                  <Text variant="caption" tone="muted">{t('Витрина')}</Text>
                  <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                </Pressable>
              )}
              {shop && (shop.address || shop.map_url) ? (
                <ShopLocation address={shop.address} mapUrl={shop.map_url} source="listing" />
              ) : null}
              {card.condition && card.seller_type !== 'shop' && card.condition !== 'new' ? <Fact icon="sparkles-outline" text={`${t('Состояние')}: ${t(conditionLabel[card.condition])}`} /> : null}
              <Fact
                icon="bicycle-outline"
                text={[
                  card.pickup_available ? t('Самовывоз') : null,
                  card.delivery_available ? `${t('Доставка')} ${card.delivery_price_minor ? formatMoney(card.delivery_price_minor) : t('бесплатно')}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              />
            </View>
            {note ? <Text variant="caption" tone="muted">{note}</Text> : null}
            {!card.is_mine ? (
              <View style={styles.report}>
                {reported ? null : reportOpen ? (
                  <>
                    <Text variant="label" >{t('Что не так с букетом?')}</Text>
                    {reportReasons.map((r) => (
                      <Pressable key={r} accessibilityRole="button" onPress={() => onReport(r)} style={styles.reportReason}>
                        <Text>{t(r)}</Text>
                      </Pressable>
                    ))}
                    <Pressable accessibilityRole="button" onPress={() => setReportOpen(false)}>
                      <Text variant="caption" tone="muted">{t('Отмена')}</Text>
                    </Pressable>
                  </>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => (session ? setReportOpen(true) : go(() => router.push('/auth')))}
                    style={styles.reportLink}>
                    <Ionicons name="flag-outline" size={14} color={colors.textMuted} />
                    <Text variant="caption" tone="muted">{t('Пожаловаться на объявление')}</Text>
                  </Pressable>
                )}
              </View>
            ) : null}
          </View>
  );
  const topButtons = (
    <>
      <IconButton icon="chevron-back" label={t('Назад')} onPress={back} />
      <View style={styles.topRight}>
        <IconButton icon="share-outline" label={t('Поделиться')} onPress={onShare} />
      </View>
    </>
  );
  const buyButton = card.is_mine ? (
    <Text>{t('Это ваш букет')}</Text>
  ) : (
    <View style={styles.footerRow}>
      {reported ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={fav ? t('Убрать из вишлиста') : t('В вишлист')}
          accessibilityState={{ selected: fav }}
          onPress={onFavorite}
          style={[styles.square, fav && styles.squareTinted]}>
          <Ionicons name={fav ? 'heart' : 'heart-outline'} size={24} color={fav ? colors.brand : colors.text} />
        </Pressable>
      )}
      <Button
        title={reported ? t('Жалоба отправлена') : soldOut ? t('Нет в наличии') : `${t('Заказать')} · ${formatMoney(card.price_minor)}`}
        disabled={blocked}
        onPress={onBuy}
        style={styles.buy}
      />
    </View>
  );

  if (inline) {
    return (
      <>
        <GestureDetector gesture={pullMedia}>
          <Animated.View style={[styles.inMedia, mediaStyle]}>
            <StoryMedia key={card.id} card={card} progress={p} onZoom={setViewerAt} initial={card.id === firstId ? (photoIndex ?? 0) : 0} onIndex={card.id === firstId ? onPhotoIndex : undefined} />
            <Animated.View style={[StyleSheet.absoluteFill, infoStyle]} pointerEvents="none">
              <CardInfo card={card} />
            </Animated.View>
          </Animated.View>
        </GestureDetector>
        <Animated.View style={[styles.inSheet, { top: mediaOpen - radius.xl, height: H - mediaOpen + radius.xl }, sheetStyle]}>
          <GestureDetector gesture={pull}>
            <View style={styles.inHandle} accessibilityLabel={t('Потяните вниз, чтобы закрыть')}>
              <View style={styles.inGrip} />
            </View>
          </GestureDetector>
          <ScrollView ref={scroller} contentContainerStyle={[styles.inScroll, { paddingBottom: 96 + lift }]}>
            {content}
          </ScrollView>
          <View style={[styles.inBottom, { paddingBottom: lift + 8 }]}>{buyButton}</View>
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


function Fact({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  const styles = useStyles();
  const colors = useColors();
  if (!text) return null;
  return (
    <View style={styles.fact}>
      <Ionicons name={icon} size={16} color={colors.textMuted} />
      <Text style={styles.factText}>{text}</Text>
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
  reportedBanner: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start', backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.danger, borderRadius: radius.md, padding: space.md, marginBottom: space.sm },
  reportedText: { flex: 1, gap: 2 },
  report: { marginTop: space.lg, gap: space.sm },
  reportLink: { flexDirection: 'row', alignItems: 'center', gap: space.xs, alignSelf: 'flex-start', paddingVertical: space.xs },
  reportReason: { paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.textMuted },
  sheetInline: { marginTop: 0, minHeight: 0 },
  inMedia: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 1, overflow: 'hidden', backgroundColor: '#000' },
  inSheet: { position: 'absolute', left: 0, right: 0, zIndex: 3, backgroundColor: colors.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, overflow: 'hidden' },
  inScroll: {},
  inHandle: { height: 40, alignItems: 'center', paddingTop: space.sm },
  inGrip: { width: 40, height: 5, borderRadius: 3, backgroundColor: colors.textMuted, opacity: 0.5 },
  inBottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.lg, paddingTop: space.md, backgroundColor: colors.bg },
  inTop: { position: 'absolute', top: 14, left: 0, right: 0, zIndex: 4, flexDirection: 'row', justifyContent: 'space-between', padding: space.lg },
  root: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { alignItems: 'center', paddingBottom: 140, backgroundColor: colors.bg },
  column: { maxWidth: layout.maxContentWidth },
  sheet: {
    marginTop: -space.xl,
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: space.xl,
    gap: space.sm,
    minHeight: 320,
  },
  demo: { backgroundColor: colors.accentSoft, borderRadius: radius.sm, padding: space.sm, marginBottom: space.xs },
  title: { marginTop: space.xs },
  stats: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: space.xs },
  statGap: { marginLeft: 8 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  shopLink: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  mark: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'stretch' },
  square: { width: 54, height: 54, borderRadius: 16, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  squareTinted: { backgroundColor: colors.accentSoft },
  old: { textDecorationLine: 'line-through' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.xs },
  tag: { backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 4 },
  facts: { gap: space.sm, marginTop: space.md },
  fact: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  factText: { flex: 1 },
  sellerName: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
  sellerText: { flexShrink: 1 },
  desc: { marginTop: space.md },
  translate: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.sm, flexWrap: 'wrap' },
  topBar: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', padding: space.lg, maxWidth: layout.maxContentWidth },
  topRight: { flexDirection: 'row', gap: space.sm },
  iconBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(37,25,27,0.35)', alignItems: 'center', justifyContent: 'center' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', backgroundColor: colors.bg },
  bottomRow: { padding: space.lg, maxWidth: layout.maxContentWidth, alignItems: 'stretch' },
  buy: { flex: 1 },
}));
