import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { EmptyState } from '@/components/empty-state';
import { ListingTile } from '@/components/listing-tile';
import { ThemePicker } from '@/components/theme-picker';
import { Button, Screen, Text } from '@/components/ui';
import { showToast } from '@/lib/toast';
import { useAuth } from '@/lib/auth';
import { accountLabel, deleteMyAccount } from '@/lib/account';
import { myAdminRole } from '@/lib/admin';
import { config } from '@/lib/config';
import { fetchFavorites, type ListingCard } from '@/lib/listings';
import { mySavedAddresses } from '@/lib/onboarding';
import { shareLink } from '@/lib/share';
import { supabase } from '@/lib/supabase';
import { startAccountLink } from '@/lib/account-link';
import { APP_STORES, contactSupport, openStore } from '@/lib/support';
import { isTelegram, openInBrowser } from '@/lib/telegram';

import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

const FAV_PREVIEW = 4;

export default function ProfileScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { session, profile, signOut } = useAuth();
  const [showAllFav, setShowAllFav] = useState(false);
  const [prefAddresses, setPrefAddresses] = useState(0);
  const [favorites, setFavorites] = useState<ListingCard[]>([]);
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
    }, [session]),
  );

  if (!session) {
    return (
      <Screen>
        <Text variant="title">Профиль</Text>
        <EmptyState
          icon="person"
          title="Войдите в Flava"
          text="Сохраняйте избранное, делитесь букетами с близкими."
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

  return (
    <Screen scroll>
      <Pressable accessibilityRole="button" onPress={() => router.push('/profile-edit')} style={styles.head}>
        <Avatar path={profile?.avatar_path} name={profile?.display_name ?? session.user.email} size={72} />
        <View style={styles.rowText}>
          <Text variant="title" numberOfLines={1}>{profile?.display_name || 'Профиль'}</Text>
          <Text tone="muted" numberOfLines={1}>{accountLabel(session.user)}</Text>
          <Text variant="label" tone="accent">Изменить фото и имя</Text>
        </View>
      </Pressable>


      <View style={styles.favHead}>
        <Text variant="heading">Вишлист</Text>
        {favorites.length ? (
          <Pressable
            onPress={async () => {
              const r = await shareLink('favorites', null, 'Мой вишлист во Flava: букеты, которые мне нравятся').catch(() => null);
              setShareNote(r === 'copied' ? 'Ссылка скопирована' : null);
              if (r === 'copied') showToast('Ссылка скопирована');
            }}>
            <Text variant="label" tone="accent">Поделиться вишлистом</Text>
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

      <Pressable accessibilityRole="button" onPress={() => router.push('/likes')} style={styles.row}>
        <Ionicons name="heart-outline" size={20} color={colors.accent} />
        <View style={styles.rowText}>
          <Text variant="heading">Мои вишлисты и адреса</Text>
          <Text variant="caption" tone="muted">Несколько списков, свой адрес для каждого, адрес скрыт от дарителя</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Pressable>

      <Pressable accessibilityRole="button" onPress={() => router.push('/recipients')} style={styles.row}>
        <Ionicons name="gift-outline" size={20} color={colors.accent} />
        <View style={styles.rowText}>
          <Text variant="heading">Кому дарю</Text>
          <Text variant="caption" tone="muted">Мама, девушка, друзья: имя, телефон и адрес</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Pressable>

      <Pressable accessibilityRole="button" onPress={() => router.push('/dates')} style={styles.row}>
        <Ionicons name="calendar-outline" size={20} color={colors.accent} />
        <View style={styles.rowText}>
          <Text variant="heading">Даты и напоминания</Text>
          <Text variant="caption" tone="muted">Дни рождения и годовщины близких, напомним заранее</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Pressable>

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
  head: { flexDirection: 'row', alignItems: 'center', gap: space.lg, marginBottom: space.md },
  signOut: { marginTop: space.xxl },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, marginTop: space.xl },
  rowText: { flex: 1, gap: 2 },
  deleteLink: { alignSelf: 'center', paddingVertical: space.lg, marginTop: space.md },
  deleteBox: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.md, marginTop: space.xl },
  favMore: { marginTop: space.md },
  dark: { color: colors.accentText },
  favHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: space.xl, marginBottom: space.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  cell: { width: '47%' },
}));
