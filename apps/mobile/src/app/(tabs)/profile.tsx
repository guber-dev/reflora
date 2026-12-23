import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import Constants from 'expo-constants';
import { Linking, Pressable, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { ChoiceRow } from '@/components/choice-row';
import { EmptyState } from '@/components/empty-state';
import { Screen, Text } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { accountLabel } from '@/lib/account';
import { myAdminRole } from '@/lib/admin';
import { config } from '@/lib/config';
import { countdown, MONTHS_SHORT, mySpecialDates, type SpecialDate, sortUpcoming } from '@/lib/dates';
import { fetchFavorites } from '@/lib/listings';
import { mySavedAddresses } from '@/lib/onboarding';
import { startAccountLink } from '@/lib/account-link';
import { APP_STORES, contactSupport, openStore } from '@/lib/support';
import { isTelegram, openInBrowser } from '@/lib/telegram';
import { useTabBarSpace } from '@/lib/tab-bar';

import { radius, space } from '@/theme/tokens';
import { makeStyles, type ThemePreference, useColors, useTheme } from '@/theme/theme';
import { LANGS, langCode, t, tn, useI18n } from '@/lib/i18n';

export default function ProfileScreen() {
  const { t, lang, preference: langPref } = useI18n();
  const langName = LANGS.find((l) => l.key === lang)?.label ?? '';
  const styles = useStyles();
  const colors = useColors();
  const { session, profile } = useAuth();
  const { preference } = useTheme();
  const barSpace = useTabBarSpace();
  const [addresses, setAddresses] = useState(0);
  const [wishes, setWishes] = useState(0);
  const [next, setNext] = useState<(SpecialDate & { next: string; days: number }) | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!session) return;
      fetchFavorites().then((f) => setWishes(f.length)).catch(() => undefined);
      mySavedAddresses().then((a) => setAddresses(a.length)).catch(() => undefined);
      mySpecialDates()
        .then((d) => setNext(sortUpcoming(d).find((x) => x.remind && x.days >= 0) ?? null))
        .catch(() => undefined);
      myAdminRole().then((r) => setIsAdmin(!!r)).catch(() => undefined);
    }, [session]),
  );

  if (!session) {
    return (
      <Screen contentStyle={{ ...TAB_PAD, paddingBottom: barSpace + 16 }}>
        <View style={styles.top}>
          <Text variant="title" style={styles.topTitle}>{t('Профиль')}</Text>
        </View>
        <EmptyState
          icon="person"
          title={t('Войдите в Flava')}
          text={t('Сохраняйте избранное, делитесь букетами с близкими.')}
          action={{ title: t('Войти или зарегистрироваться'), href: '/auth' }}
          secondary={{ title: t('Тема оформления'), href: '/settings' }}
        />
      </Screen>
    );
  }

  const [, nm, nd] = next ? next.next.split('-').map(Number) : [0, 0, 0];

  return (
    <Screen scroll contentStyle={{ ...TAB_PAD, paddingBottom: barSpace + 16 }}>
      {/* Same header as the other tabs. No gear: the card below already opens «Мой профиль», theme lives under «Приложение». */}
      <View style={styles.top}>
        <Text variant="title" style={styles.topTitle}>{t('Профиль')}</Text>
      </View>

      <Pressable accessibilityRole="button" onPress={() => router.push('/profile-edit')} style={styles.head}>
        <Avatar path={profile?.avatar_path} name={profile?.display_name ?? session.user.email} size={72} />
        <View style={styles.rowText}>
          <Text variant="heading" numberOfLines={1}>{profile?.display_name || accountLabel(session.user)}</Text>
          <Text variant="caption" tone="muted">{t('Изменить профиль')}</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
      </Pressable>

      {next ? (
        <Pressable accessibilityRole="button" onPress={() => router.push('/dates')} style={styles.upcoming}>
          <View style={styles.dateCard}>
            <Text style={styles.dateDay}>{nd}</Text>
            <Text variant="caption" tone="accent" style={styles.dateMonth}>{MONTHS_SHORT[nm - 1]}</Text>
          </View>
          <View style={styles.rowText}>
            <Text variant="caption" tone="muted">{t('Ближайший повод')} · {countdown(next.days).toLowerCase()}</Text>
            <Text variant="label" numberOfLines={1}>{next.name}</Text>
          </View>
          <Ionicons name="chevron-forward" size={19} color={colors.textMuted} />
        </Pressable>
      ) : null}

      <Text variant="caption" tone="muted" style={styles.section}>{t('Подарки и близкие')}</Text>
      <View>
        <ChoiceRow icon="heart-outline" title={t('Мой вишлист')} sub={`${wishes} ${tn(wishes, 'желание', 'желания', 'желаний')}`} chevron onPress={() => router.push('/likes')} />
        <ChoiceRow icon="people-outline" title={t('Близкие')} sub={t('Контакты для быстрых заказов')} chevron onPress={() => router.push('/recipients')} />
        <ChoiceRow icon="calendar-outline" title={t('Даты и напоминания')} chevron onPress={() => router.push('/dates')} />
      </View>

      <Text variant="caption" tone="muted" style={styles.section}>{t('Мои данные')}</Text>
      <View>
        <ChoiceRow icon="person-outline" title={t('Мой профиль')} sub={t('Имя, телефон, день рождения')} chevron onPress={() => router.push('/profile-edit')} />
        <ChoiceRow
          icon="location-outline"
          title={t('Мои адреса и предпочтения')}
          sub={addresses ? `${addresses} ${tn(addresses, 'адрес', 'адреса', 'адресов')} · ${t('скрыты от дарителя')}` : t('Дом, работа, любимые цветы')}
          chevron
          onPress={() => router.push('/onboarding?edit=1')}
        />
      </View>

      <Text variant="caption" tone="muted" style={styles.section}>{t('Приложение')}</Text>
      <View>
        <ChoiceRow badge={langCode(lang)} title={t('Язык')} sub={langPref === 'system' ? `${t('Как в системе')} · ${langName}` : langName} chevron onPress={() => router.push('/language')} />
        <ChoiceRow icon="moon-outline" title={t('Тема оформления')} sub={t(THEME_LABEL[preference])} chevron onPress={() => router.push('/settings')} />
        <ChoiceRow icon="chatbubble-ellipses-outline" title={t('Помощь')} sub={t('Напишите нам в Telegram')} chevron onPress={() => contactSupport().catch(() => undefined)} />
        <ChoiceRow icon="refresh-outline" title={t('Знакомство с Flava')} chevron onPress={() => router.push('/welcome')} />
        {isTelegram()
          ? APP_STORES.map((s) => (
              <ChoiceRow key={s.label} icon={s.icon} title={t('Скачать приложение для {store}', { store: s.label })} sub={t('Удобнее и быстрее, чем в Telegram')} chevron onPress={() => openStore(s.url).catch(() => undefined)} />
            ))
          : null}
        {isTelegram() ? (
          <ChoiceRow icon="phone-portrait-outline" title={t('Привязать Google или Apple')} sub={t('Чтобы войти с iPhone или с сайта')} chevron onPress={() => startAccountLink().catch(() => undefined)} />
        ) : null}
        {isAdmin ? <ChoiceRow icon="shield-outline" title={t('Админка')} chevron onPress={() => router.push('/admin')} /> : null}
      </View>

      <ShopsNote />

      <Text variant="caption" tone="muted" style={styles.section}>{t('Аккаунт')}</Text>
      <ChoiceRow icon="log-out-outline" title={t('Аккаунт')} sub={`${accountLabel(session.user)} · ${t('сменить или выйти')}`} chevron onPress={() => router.push('/account')} />
      <Text variant="caption" tone="faint" style={styles.version}>Flava · {t('Версия')} {Constants.expoConfig?.version ?? ''}</Text>
    </Screen>
  );
}

/** Header and side padding as on the other tabs, so the title does not jump when switching. */
const TAB_PAD = { paddingHorizontal: 18, paddingTop: 0 };

const THEME_LABEL: Record<ThemePreference, string> = { system: 'Как в системе', light: 'Светлая', dark: 'Тёмная' };


/** Shops work in a separate web cabinet: a card in the profile style that opens it in the browser. */
function ShopsNote() {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={t('Кабинет для магазинов')}
      onPress={async () => {
        if (await openInBrowser(config.partnerUrl)) return; // inside Telegram
        await Linking.openURL(config.partnerUrl);
      }}
      style={({ pressed }) => [styles.row, styles.shopsCard, pressed && { opacity: 0.85 }]}>
      <Ionicons name="storefront-outline" size={20} color={colors.accent} />
      <View style={styles.rowText}>
        <Text variant="heading">{t('У вас цветочный магазин?')}</Text>
        <Text variant="caption" tone="muted">{t('Кабинет для магазинов')} · {config.partnerUrl.replace(/^https?:\/\//, '')}</Text>
      </View>
      <Ionicons name="open-outline" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  shopsCard: { marginTop: space.xl },
  top: { flexDirection: 'row', alignItems: 'center', minHeight: 65, paddingTop: 10, marginBottom: space.sm },
  topTitle: { fontSize: 30, lineHeight: 36 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingVertical: space.md },
  upcoming: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.accentSoft, borderRadius: 20, padding: 12, marginTop: space.md },
  dateCard: { width: 48, height: 52, borderRadius: 14, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  dateDay: { fontSize: 19, lineHeight: 22, fontWeight: '700' },
  dateMonth: { lineHeight: 14 },
  section: { marginTop: space.xl, marginBottom: space.xs, marginLeft: space.xs, textTransform: 'uppercase', letterSpacing: 0.6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, marginTop: space.xl },
  rowText: { flex: 1, gap: 2 },
  version: { textAlign: 'center', marginTop: space.xl },
}));
