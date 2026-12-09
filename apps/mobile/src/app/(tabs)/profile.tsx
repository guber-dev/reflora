import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { ListingTile } from '@/components/listing-tile';
import { ThemePicker } from '@/components/theme-picker';
import { Button, Screen, Text } from '@/components/ui';
import { showToast } from '@/lib/toast';
import { useAuth } from '@/lib/auth';
import { accountLabel, deleteMyAccount } from '@/lib/account';
import { myAdminRole } from '@/lib/admin';
import { config } from '@/lib/config';
import { formatPoints } from '@/lib/format';
import { fetchFavorites, type ListingCard } from '@/lib/listings';
import { mySavedAddresses } from '@/lib/onboarding';
import { shareLink } from '@/lib/share';
import { supabase } from '@/lib/supabase';
import { startAccountLink } from '@/lib/account-link';
import { APP_STORES, contactSupport, openStore } from '@/lib/support';
import { isTelegram, miniAppLink, openInBrowser } from '@/lib/telegram';

import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

const FAV_PREVIEW = 4;

export default function ProfileScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { session, profile, signOut } = useAuth();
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
              showToast('Скопировано');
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
              if (r === 'copied') showToast('Ссылка скопирована');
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
        <Text tone="muted">Смахните букет вправо в ленте, и он появится здесь.</Text>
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

      {isTelegram()
        ? APP_STORES.map((s) => (
            <Pressable key={s.label} accessibilityRole="button" onPress={() => openStore(s.url).catch(() => undefined)} style={styles.row}>
              <Ionicons name={s.icon} size={20} color={colors.accent} />
              <View style={styles.rowText}>
                <Text variant="heading">Скачать приложение для {s.label}</Text>
                <Text variant="caption" tone="muted">Удобнее и быстрее, чем в Telegram</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
          ))
        : null}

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

      <Pressable accessibilityRole="button" onPress={() => contactSupport().catch(() => undefined)} style={styles.row}>
        <Ionicons name="chatbubble-ellipses-outline" size={20} color={colors.accent} />
        <View style={styles.rowText}>
          <Text variant="heading">Поддержка</Text>
          <Text variant="caption" tone="muted">Напишите нам в Telegram</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Pressable>

      <ThemePicker />

      {isAdmin ? <Button title="Админка" variant="secondary" onPress={() => router.push('/admin')} style={styles.signOut} /> : null}
      <Button title="Выйти" variant="secondary" onPress={signOut} style={styles.signOut} />
      <ShopsNote />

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

/** Shops work in a separate web cabinet: a card in the profile style that opens it in the browser. */
function ShopsNote() {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel="Кабинет для магазинов"
      onPress={async () => {
        if (await openInBrowser(config.partnerUrl)) return; // inside Telegram
        await Linking.openURL(config.partnerUrl);
      }}
      style={({ pressed }) => [styles.row, styles.shopsCard, pressed && { opacity: 0.85 }]}>
      <Ionicons name="storefront-outline" size={20} color={colors.accent} />
      <View style={styles.rowText}>
        <Text variant="heading">У вас цветочный магазин?</Text>
        <Text variant="caption" tone="muted">Кабинет для магазинов · {config.partnerUrl.replace(/^https?:\/\//, '')}</Text>
      </View>
      <Ionicons name="open-outline" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  shopsCard: { marginTop: space.xl },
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
