import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { ListingTile } from '@/components/listing-tile';
import { ThemePicker } from '@/components/theme-picker';
import { Button, Screen, Text } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { deleteMyAccount } from '@/lib/account';
import { myAdminRole } from '@/lib/admin';
import { config } from '@/lib/config';
import { formatPoints } from '@/lib/format';
import { fetchFavorites, type ListingCard } from '@/lib/listings';
import { track } from '@/lib/analytics';
import { useSellerMode } from '@/lib/seller-mode';
import { mySavedAddresses } from '@/lib/onboarding';
import { shareLink } from '@/lib/share';
import { supabase } from '@/lib/supabase';
import { startAccountLink } from '@/lib/account-link';
import { isTelegram, miniAppLink } from '@/lib/telegram';
import type { User } from '@supabase/supabase-js';

import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

/** What to show under the name: Telegram accounts have a technical address, not a real one. */
function accountLabel(user: User) {
  if (user.phone) return `+${user.phone}`;
  if (user.email?.endsWith('@telegram.flava.world')) {
    const handle = user.user_metadata?.telegram_username;
    return handle ? `Telegram @${handle}` : 'Вход через Telegram';
  }
  return user.email;
}

const FAV_PREVIEW = 4;

export default function ProfileScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { session, profile, signOut } = useAuth();
  const { mode, setMode, seller } = useSellerMode();
  const [copied, setCopied] = useState(false);
  const [showAllFav, setShowAllFav] = useState(false);
  const [prefAddresses, setPrefAddresses] = useState(0);
  const [favorites, setFavorites] = useState<ListingCard[]>([]);
  const [points, setPoints] = useState<{ available: number; pending: number } | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function onDeleteAccount() {
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteMyAccount();
      setConfirmDelete(false);
      await signOut();
    } catch {
      setDeleteError('Не получилось удалить аккаунт. Попробуйте ещё раз или напишите нам.');
    } finally {
      setDeleting(false);
    }
  }

  useFocusEffect(
    useCallback(() => {
      if (!session) return;
      fetchFavorites().then(setFavorites).catch(() => undefined);
      mySavedAddresses().then((a) => setPrefAddresses(a.length)).catch(() => undefined);
      myAdminRole().then((r) => setIsAdmin(!!r)).catch(() => undefined);
      supabase
        .from('points_balances')
        .select('available, pending')
        .eq('user_id', session.user.id)
        .maybeSingle()
        .then(({ data }) => setPoints(data ?? { available: 0, pending: 0 }));
    }, [session]),
  );

  if (!session) {
    return (
      <Screen>
        <Text variant="title">Профиль</Text>
        <EmptyState
          icon="person"
          title="Войдите в Flava"
          text="Сохраняйте избранное, делитесь букетами и получайте баллы за приглашения."
          action={{ title: 'Войти или зарегистрироваться', href: '/auth' }}
        />
        <ThemePicker />
      </Screen>
    );
  }

  const prefParts = [
    profile?.gender === 'female' ? 'женский' : profile?.gender === 'male' ? 'мужской' : null,
    profile?.birth_date ? 'день рождения указан' : null,
    prefAddresses ? `адресов: ${prefAddresses}` : null,
  ].filter(Boolean);
  const prefSummary =
    profile?.onboarding_status === 'completed' || prefParts.length
      ? `Сохранено: ${prefParts.length ? prefParts.join(', ') : 'предпочтения по цветам'}. Нажмите, чтобы изменить`
      : 'Ещё не заполнено: цветы, день рождения, адреса';

  const inviteLink = profile
    ? (isTelegram() && miniAppLink(`i_${profile.referral_code}`)) || `${config.siteUrl}/i/${profile.referral_code}`
    : '';

  return (
    <Screen scroll>
      <Text variant="title">{profile?.display_name || 'Профиль'}</Text>
      <Text tone="muted" style={styles.sub}>
        {accountLabel(session.user)}
      </Text>

      <SellerSection
        isSeller={!!seller}
        sellerMode={mode === 'seller'}
        verified={!!seller?.verified_at}
        onSwitch={(m) => {
          setMode(m);
          track('seller_mode_switched', { to: m });
          router.replace(m === 'seller' ? '/stats' : '/');
        }}
      />

      <View style={styles.card}>
        <View style={styles.pointsRow}>
          <Ionicons name="sparkles" size={18} color={colors.accent} />
          <Text variant="heading">{formatPoints(points?.available ?? 0)}</Text>
          <Text tone="muted" style={styles.pointsLabel}>
            баллов{points?.pending ? ` · скоро +${formatPoints(points.pending)}` : ''}
          </Text>
        </View>
        <View style={styles.inviteRow}>
          <View style={styles.rowText}>
            <Text variant="caption" tone="faint">Приглашайте друзей: баллы за их покупки</Text>
            <Text variant="label" numberOfLines={1}>{inviteLink.replace(/^https?:\/\//, '')}</Text>
          </View>
          <Pressable
            accessibilityLabel="Скопировать ссылку"
            hitSlop={8}
            onPress={async () => {
              await Clipboard.setStringAsync(inviteLink);
              setCopied(true);
            }}
            style={styles.copy}>
            <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={16} color={colors.accentText} />
            <Text variant="label" style={{ color: colors.accentText }}>{copied ? 'Готово' : 'Копировать'}</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.favHead}>
        <Text variant="heading">Избранное</Text>
        {favorites.length ? (
          <Pressable
            onPress={async () => {
              const r = await shareLink('favorites', null, 'Мои любимые букеты в Flava').catch(() => null);
              setShareNote(r === 'copied' ? 'Ссылка скопирована' : null);
            }}>
            <Text variant="label" tone="accent">Поделиться</Text>
          </Pressable>
        ) : null}
      </View>
      {shareNote ? <Text variant="caption" tone="muted">{shareNote}</Text> : null}
      {favorites.length ? (
        <View style={styles.grid}>
          {(showAllFav ? favorites : favorites.slice(0, FAV_PREVIEW)).map((f) => (
            <View key={f.id} style={styles.cell}>
              <ListingTile card={f} source="favorites" />
            </View>
          ))}
        </View>
      ) : (
        <Text tone="muted">Смахните букет вверх в ленте, и он появится здесь.</Text>
      )}
      {favorites.length > FAV_PREVIEW ? (
        <Button
          title={showAllFav ? 'Свернуть' : `Смотреть все (${favorites.length})`}
          variant="secondary"
          onPress={() => setShowAllFav((v) => !v)}
          style={styles.favMore}
        />
      ) : null}

      <Pressable accessibilityRole="button" onPress={() => router.push('/onboarding?edit=1')} style={styles.row}>
        <Ionicons name="options-outline" size={20} color={colors.accent} />
        <View style={styles.rowText}>
          <Text variant="heading">Мои предпочтения и адреса</Text>
          <Text variant="caption" tone="muted">{prefSummary}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Pressable>

      {isTelegram() ? (
        <Pressable accessibilityRole="button" onPress={() => startAccountLink().catch(() => undefined)} style={styles.row}>
          <Ionicons name="phone-portrait-outline" size={20} color={colors.accent} />
          <View style={styles.rowText}>
            <Text variant="heading">Привязать Google или Apple</Text>
            <Text variant="caption" tone="muted">Чтобы войти с iPhone или с сайта и увидеть свой магазин и товары</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>
      ) : null}

      <ThemePicker />

      {isAdmin ? <Button title="Админка" variant="secondary" onPress={() => router.push('/admin')} style={styles.signOut} /> : null}
      <Button title="Выйти" variant="secondary" onPress={signOut} style={styles.signOut} />

      {confirmDelete ? (
        <View style={styles.deleteBox}>
          <Text variant="heading">Удалить аккаунт?</Text>
          <Text tone="muted">
            Мы удалим профиль, избранное, адреса, контакты и баллы, а ваши букеты снимем с продажи. Вход через
            Google или Apple будет отвязан. Оплаченные заказы останутся у продавца без ваших данных. Отменить это нельзя.
          </Text>
          {deleteError ? <Text tone="accent">{deleteError}</Text> : null}
          <Button title="Удалить навсегда" loading={deleting} onPress={onDeleteAccount} />
          <Button title="Отмена" variant="secondary" onPress={() => setConfirmDelete(false)} />
        </View>
      ) : (
        <Pressable accessibilityRole="button" onPress={() => setConfirmDelete(true)} style={styles.deleteLink}>
          <Text variant="caption" tone="faint">Удалить аккаунт</Text>
        </Pressable>
      )}
    </Screen>
  );
}

function NavRow({ icon, title, text, onPress, accent }: { icon: keyof typeof Ionicons.glyphMap; title: string; text?: string; onPress: () => void; accent?: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.navRow, accent && styles.navRowAccent]}>
      <Ionicons name={icon} size={20} color={accent ? colors.accentText : colors.accent} />
      <View style={styles.rowText}>
        <Text variant="heading" style={accent ? styles.dark : undefined}>{title}</Text>
        {text ? <Text variant="caption" style={accent ? styles.dark : undefined} tone={accent ? undefined : 'muted'}>{text}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={accent ? colors.accentText : colors.textMuted} />
    </Pressable>
  );
}

/** Become a seller, or switch between the buyer and seller interfaces. */
function SellerSection({
  isSeller,
  sellerMode,
  verified,
  onSwitch,
}: {
  isSeller: boolean;
  sellerMode: boolean;
  verified: boolean;
  onSwitch: (m: 'buyer' | 'seller') => void;
}) {
  const styles = useStyles();
  if (!isSeller) {
    return (
      <View style={styles.sellerBox}>
        <NavRow
          icon="storefront"
          title="Стать продавцом"
          text="Выберите тариф и загрузите первый букет. Комиссия 0%."
          onPress={() => router.push('/become-seller')}
        />
      </View>
    );
  }
  if (!sellerMode) {
    return (
      <View style={styles.sellerBox}>
        <NavRow accent icon="swap-horizontal" title="Режим продавца" text="Ваши букеты, просмотры и продажи" onPress={() => onSwitch('seller')} />
      </View>
    );
  }
  return (
    <View style={styles.sellerBox}>
      <NavRow icon="storefront-outline" title="Профиль продавца и адрес" text="Название, адрес, 2ГИС, контакты" onPress={() => router.push('/shop/edit')} />
      <NavRow icon="qr-code-outline" title="Оплата от покупателей" text="Ваш QR и реквизиты, деньги сразу вам" onPress={() => router.push('/shop/payment')} />
      <NavRow icon="pricetags-outline" title="Тарифы" text="Лимиты, фото и видео" onPress={() => router.push('/plans')} />
      {!verified ? (
        <NavRow icon="shield-checkmark-outline" title="Галочка «Проверенный магазин»" onPress={() => router.push('/shop/verify')} />
      ) : null}
      <NavRow icon="swap-horizontal" title="Режим покупателя" text="Лента, каталог и ваши покупки" onPress={() => onSwitch('buyer')} />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  sellerBox: { gap: space.sm, marginBottom: space.md },
  navRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg },
  navRowAccent: { backgroundColor: colors.accent },
  sub: { marginTop: space.xs, marginBottom: space.xl },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.sm },
  copy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    alignSelf: 'flex-start',
    backgroundColor: colors.accent,
    borderRadius: 999,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  signOut: { marginTop: space.xxl },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, marginTop: space.xl },
  rowText: { flex: 1, gap: 2 },
  deleteLink: { alignSelf: 'center', paddingVertical: space.lg, marginTop: space.md },
  deleteBox: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.md, marginTop: space.xl },
  pointsRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  pointsLabel: { flex: 1 },
  inviteRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  favMore: { marginTop: space.md },
  dark: { color: colors.accentText },
  favHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: space.xl, marginBottom: space.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  cell: { width: '47%' },
}));
