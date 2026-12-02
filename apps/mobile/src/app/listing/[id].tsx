import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ListingGallery } from '@/components/listing-gallery';
import { EmptyState } from '@/components/empty-state';
import { PhotoViewer } from '@/components/photo-viewer';
import { ShopLocation } from '@/components/shop-location';
import { Button, Screen, Text } from '@/components/ui';
import { VerifiedBadge } from '@/components/verified-badge';
import { track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { fetchListing, type ListingCard, photoUrl, toggleFavorite } from '@/lib/listings';
import { reportListing, reportReasons } from '@/lib/account';
import { shareLink } from '@/lib/share';
import { supabase } from '@/lib/supabase';
import { layout, radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

const conditionLabel = { new: 'Свежий', excellent: 'Отличное', good: 'Хорошее' } as const;

export default function ListingScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const { width } = useWindowDimensions();
  const [card, setCard] = useState<ListingCard | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>('loading');
  const [fav, setFav] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reported, setReported] = useState(false);
  const [viewerAt, setViewerAt] = useState<number | null>(null);
  const [shop, setShop] = useState<{ address: string | null; map_url: string | null } | null>(null);
  const photoW = Math.min(width, layout.maxContentWidth);

  useEffect(() => {
    if (!id) return;
    fetchListing(id)
      .then((c) => {
        setCard(c);
        setFav(!!c?.is_favorite);
        setState(c ? 'ready' : 'missing');
      })
      .catch(() => setState('missing'));
  }, [id, session?.user.id]);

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

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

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
        <EmptyState icon="flower" title="Букет не найден" text="Возможно, его уже купили." action={{ title: 'К букетам', href: '/' }} />
      </Screen>
    );
  }

  const soldOut = card.status !== 'active' || card.available_qty < 1;
  const tagNames = card.tags.filter((t) => t.kind !== 'color').map((t) => t.name);

  async function onFavorite() {
    if (!session) return router.push('/auth');
    const next = await toggleFavorite(card!.id).catch(() => fav);
    setFav(next);
    if (next) track('favorite_added', { listing_id: card!.id, source: 'listing' });
  }

  async function onShare() {
    if (!session) return router.push('/auth');
    try {
      const r = await shareLink('listing', card!.id, `${card!.title} — ${formatMoney(card!.price_minor)}`);
      if (r === 'copied') setNote('Ссылка скопирована');
    } catch {
      setNote('Не получилось создать ссылку');
    }
  }

  async function onReport(reason: string) {
    if (!session) return router.push('/auth');
    try {
      await reportListing(card!.id, reason);
      setReported(true);
      setReportOpen(false);
    } catch {
      setNote('Не получилось отправить жалобу, попробуйте ещё раз');
    }
  }

  function onBuy() {
    if (!session) return router.push('/auth');
    track('checkout_started', { listing_id: card!.id });
    router.push({ pathname: '/checkout/[id]', params: { id: card!.id } });
  }

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={[styles.column, { width: photoW }]}>
          <ListingGallery card={card} width={photoW} height={photoW * 1.15} onOpen={setViewerAt} />

          <View style={styles.sheet}>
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
                  onPress={() => router.push({ pathname: '/seller/[id]', params: { id: card.seller_id } })}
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
              {card.condition ? <Fact icon="sparkles-outline" text={`Состояние: ${conditionLabel[card.condition]}`} /> : null}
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
                {reported ? (
                  <Text variant="caption" tone="darkMuted">Спасибо, жалоба отправлена. Мы проверим букет в течение суток.</Text>
                ) : reportOpen ? (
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
                    onPress={() => (session ? setReportOpen(true) : router.push('/auth'))}
                    style={styles.reportLink}>
                    <Ionicons name="flag-outline" size={14} color={colors.paperMuted} />
                    <Text variant="caption" tone="darkMuted">Пожаловаться на объявление</Text>
                  </Pressable>
                )}
              </View>
            ) : null}
          </View>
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
          <IconButton icon="chevron-back" label="Назад" onPress={back} />
          <View style={styles.topRight}>
            <IconButton icon="share-outline" label="Поделиться" onPress={onShare} />
            <IconButton icon={fav ? 'heart' : 'heart-outline'} label="В избранное" onPress={onFavorite} active={fav} />
          </View>
        </View>
      </SafeAreaView>

      <SafeAreaView edges={['bottom']} style={styles.bottom}>
        <View style={[styles.bottomRow, { width: photoW }]}>
          {card.is_mine ? (
            <Text tone="muted">Это ваш букет</Text>
          ) : (
            <Button title={soldOut ? 'Уже купили' : 'Купить'} disabled={soldOut} onPress={onBuy} style={styles.buy} />
          )}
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
      <Ionicons name={icon} size={22} color={active ? colors.accent : colors.text} />
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  report: { marginTop: space.lg, gap: space.sm },
  reportLink: { flexDirection: 'row', alignItems: 'center', gap: space.xs, alignSelf: 'flex-start', paddingVertical: space.xs },
  reportReason: { paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.paperMuted },
  root: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { alignItems: 'center', paddingBottom: 120 },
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
  iconBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', backgroundColor: colors.bg, borderTopWidth: 1, borderTopColor: colors.border },
  bottomRow: { padding: space.lg, maxWidth: layout.maxContentWidth, alignItems: 'stretch' },
  buy: { alignSelf: 'stretch' },
}));
