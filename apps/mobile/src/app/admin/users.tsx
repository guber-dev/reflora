// Users: stats and a searchable list with email, sign-in method and last sign-in
// (supabase/migrations/20261209140000_admin_users.sql; owner and operator roles only).
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AdminShell, Stat, useAdminStyles } from '@/components/admin/shell';
import { Button, Input, Text } from '@/components/ui';
import { adminLaunchStats, type AdminUserRow, adminUsersList, adminUsersStats, type LaunchStats, type UsersStats } from '@/lib/admin';
import { space } from '@/theme/tokens';
import { makeStyles } from '@/theme/theme';

const PAGE = 50;
const providerLabel: Record<string, string> = { google: 'Google', apple: 'Apple', telegram: 'Telegram', email: 'Почта' };
const platformLabel: Record<string, string> = { web: 'Веб', ios: 'iOS', android: 'Android', telegram: 'Telegram', unknown: 'Не известно' };
const onboardingLabel: Record<string, string> = { completed: 'Прошли анкету', skipped: 'Пропустили', pending: 'Не дошли' };
const genderLabel: Record<string, string> = { female: 'Женщины', male: 'Мужчины', other: 'Другое', unknown: 'Не указан' };

function fmt(iso: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function Breakdown({ title, data, labels }: { title: string; data: Record<string, number>; labels: Record<string, string> }) {
  const adminStyles = useAdminStyles();
  const styles = useStyles();
  const total = Math.max(1, Object.values(data).reduce((a, b) => a + b, 0));
  return (
    <View style={[adminStyles.card, styles.breakdown]}>
      <Text variant="label" tone="muted">{title}</Text>
      {Object.entries(data).sort((a, b) => b[1] - a[1]).map(([k, n]) => (
        <View key={k} style={styles.bRow}>
          <Text style={{ flex: 1 }}>{labels[k] ?? k}</Text>
          <Text>{n} · {Math.round((n / total) * 100)}%</Text>
        </View>
      ))}
    </View>
  );
}

export default function AdminUsers() {
  const adminStyles = useAdminStyles();
  const styles = useStyles();
  const [stats, setStats] = useState<UsersStats | null>(null);
  const [rows, setRows] = useState<AdminUserRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [launches, setLaunches] = useState<LaunchStats | null>(null);

  useEffect(() => {
    adminLaunchStats().then(setLaunches).catch(() => undefined);
    adminUsersStats().then(setStats).catch((e) => setError((e as Error).message));
  }, []);

  const load = useCallback((q: string, offset: number) => {
    adminUsersList(q, offset, PAGE)
      .then((r) => {
        setTotal(r.total);
        setRows((prev) => (offset === 0 ? r.rows : [...(prev ?? []), ...r.rows]));
      })
      .catch((e) => setError((e as Error).message));
  }, []);

  useEffect(() => {
    setRows(null);
    load(query, 0);
  }, [query, load]);

  const maxLaunch = launches ? Math.max(1, ...launches.daily.map((x) => x.n)) : 1;
  const maxDay = stats ? Math.max(1, ...stats.daily_signups.map((x) => x.n)) : 1;

  return (
    <AdminShell title="Пользователи">
      {error ? <Text tone="danger">Не удалось загрузить: {error}. Применён ли SQL admin_users?</Text> : null}
      {launches ? (
        <>
          <Text variant="heading" style={adminStyles.section}>Запуски приложения</Text>
          <Text variant="caption" tone="muted">Считаются с версии 2.0 (iOS) и с обновления сайта: запуск и возврат в приложение после 30+ минут. Устройства считаются и без входа.</Text>
          <View style={[adminStyles.grid, { marginTop: space.md }]}>
            <Stat label="Запуски сегодня" value={String(launches.today)} hint={`устройств: ${launches.devicesToday}`} />
            <Stat label="Запуски за 7 дней" value={String(launches.week)} hint={`устройств: ${launches.devicesWeek} · с входом ${launches.signedInShare}%`} />
            <Breakdown title="Платформа запусков (7 дней)" data={launches.byPlatform} labels={platformLabel} />
          </View>
          <Text variant="heading" style={adminStyles.section}>Запуски за 14 дней</Text>
          <View style={styles.chart}>
            {launches.daily.map((x) => (
              <View key={x.day} style={styles.col}>
                <Text variant="caption" tone="muted">{x.n || ''}</Text>
                <View style={[styles.colBar, { height: Math.max(2, (x.n / maxLaunch) * 100) }]} />
                <Text variant="caption" tone="faint">{x.day.slice(8, 10)}.{x.day.slice(5, 7)}</Text>
              </View>
            ))}
          </View>
        </>
      ) : null}
      {stats ? (
        <>
          <View style={adminStyles.grid}>
            <Stat label="Всего" value={String(stats.total)} hint={stats.blocked ? `заблокировано ${stats.blocked}` : undefined} />
            <Stat label="Новые" value={String(stats.new_1d)} hint={`за день · неделя ${stats.new_7d} · месяц ${stats.new_30d}`} />
            <Stat label="Активные (DAU)" value={String(stats.dau)} hint={`WAU ${stats.wau} · MAU ${stats.mau}`} />
            <Stat label="Делали заказ" value={String(stats.with_orders)} hint={`избранное: ${stats.with_favorites} · свайпы: ${stats.with_swipes}`} />
          </View>
          <View style={[adminStyles.grid, { marginTop: space.md }]}>
            <Breakdown title="Способ входа" data={stats.by_provider} labels={providerLabel} />
            <Breakdown title="Платформа (последняя)" data={stats.by_platform} labels={platformLabel} />
            <Breakdown title="Анкета" data={stats.by_onboarding} labels={onboardingLabel} />
            <Breakdown title="Пол" data={stats.by_gender} labels={genderLabel} />
          </View>
          <Text variant="heading" style={adminStyles.section}>Регистрации за 14 дней</Text>
          <View style={styles.chart}>
            {stats.daily_signups.map((x) => (
              <View key={x.day} style={styles.col}>
                <Text variant="caption" tone="muted">{x.n || ''}</Text>
                <View style={[styles.colBar, { height: Math.max(2, (x.n / maxDay) * 100) }]} />
                <Text variant="caption" tone="faint">{x.day.slice(8, 10)}.{x.day.slice(5, 7)}</Text>
              </View>
            ))}
          </View>
        </>
      ) : error ? null : (
        <ActivityIndicator />
      )}

      <Text variant="heading" style={adminStyles.section}>Список ({total})</Text>
      <View style={adminStyles.row}>
        <View style={{ flex: 1, minWidth: 220 }}>
          <Input label="Поиск: почта, имя или @telegram" value={search} onChangeText={setSearch} autoCapitalize="none" onSubmitEditing={() => setQuery(search.trim())} />
        </View>
        <Button title="Найти" variant="secondary" onPress={() => setQuery(search.trim())} />
      </View>
      <View style={{ gap: space.sm, marginTop: space.md }}>
        {!rows ? <ActivityIndicator /> : null}
        {rows?.map((u) => (
          <View key={u.id} style={adminStyles.card}>
            <Text variant="heading">{u.email ?? (u.tg ? `@${u.tg}` : 'без почты')}</Text>
            <Text tone="muted">
              {u.display_name || 'Без имени'} · {providerLabel[u.provider] ?? u.provider}
              {u.tg && u.email ? ` · @${u.tg}` : ''} · {platformLabel[u.platform ?? 'unknown'] ?? u.platform}
              {u.status === 'blocked' ? ' · заблокирован' : ''}
            </Text>
            <Text variant="caption" tone="faint">
              Регистрация {fmt(u.created_at)} · последний вход {fmt(u.last_sign_in_at)}
            </Text>
            <Text variant="caption" tone="faint">
              Анкета: {onboardingLabel[u.onboarding_status] ?? u.onboarding_status} · заказов {u.orders} · избранного {u.favorites}
            </Text>
          </View>
        ))}
        {rows && rows.length === 0 ? <Text tone="muted">Никого не найдено.</Text> : null}
        {rows && rows.length < total ? (
          <Button title="Показать ещё" variant="secondary" onPress={() => load(query, rows.length)} />
        ) : null}
      </View>
    </AdminShell>
  );
}

const useStyles = makeStyles((colors) => ({
  breakdown: { flexGrow: 1, flexBasis: 220, gap: space.xs },
  bRow: { flexDirection: 'row', gap: space.md },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: space.xs, overflow: 'hidden' },
  col: { flex: 1, alignItems: 'center', gap: 4, minWidth: 18 },
  colBar: { width: '70%', backgroundColor: colors.info, borderRadius: 4 },
}));
