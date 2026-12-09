import { router, usePathname } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/empty-state';
import { Text } from '@/components/ui';
import { type AdminRole, myAdminRole } from '@/lib/admin';
import { useAuth } from '@/lib/auth';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

const nav = [
  { href: '/admin', label: 'Сводка' },
  { href: '/admin/orders', label: 'Заказы и оплаты' },
  { href: '/admin/listings', label: 'Модерация' },
  { href: '/admin/reports', label: 'Жалобы' },
  { href: '/admin/shops', label: 'Магазины' },
  { href: '/admin/plans', label: 'Тарифы' },
  { href: '/admin/payments', label: 'QR-реквизиты' },
  { href: '/admin/settings', label: 'Настройки' },
  { href: '/admin/users', label: 'Пользователи' },
  { href: '/admin/accounts', label: 'Аккаунты' },
] as const;

/** Wide layout for the admin section; only admins get past the gate. */
export function AdminShell({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  const styles = useStyles();
  const colors = useColors();
  const { session, loading } = useAuth();
  const [role, setRole] = useState<AdminRole | null | undefined>(undefined);
  const path = usePathname();

  useEffect(() => {
    if (!session) return setRole(null);
    myAdminRole().then(setRole).catch(() => setRole(null));
  }, [session]);

  if (loading || role === undefined) {
    return (
      <View style={[styles.root, styles.center]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  if (!role) {
    return (
      <SafeAreaView style={styles.root}>
        <EmptyState
          icon="lock-closed"
          title="Только для администраторов"
          text={session ? 'У этого аккаунта нет доступа к админке.' : 'Войдите аккаунтом администратора.'}
          action={session ? { title: 'На главную', href: '/' } : { title: 'Войти', href: '/auth?next=/admin' }}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.column}>
          <View style={styles.brand}>
            <Text variant="heading">Flava · админка</Text>
            <Pressable onPress={() => router.replace('/')}>
              <Text variant="label" tone="muted">В приложение →</Text>
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.nav}>
            {nav.map((n) => {
              const active = path === n.href;
              return (
                <Pressable key={n.href} onPress={() => router.replace(n.href)} style={[styles.tab, active && styles.tabActive]}>
                  <Text variant="label" style={active ? { color: colors.accentText } : undefined}>{n.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={styles.titleRow}>
            <Text variant="title">{title}</Text>
            {actions}
          </View>
          {children}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

export function Stat({ label, value, hint, accent }: { label: string; value: string; hint?: string; accent?: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={[styles.stat, accent && styles.statAccent]}>
      <Text variant="caption" style={accent ? { color: colors.accentText } : { color: colors.textMuted }}>{label}</Text>
      <Text variant="title" style={accent ? { color: colors.accentText } : undefined}>{value}</Text>
      {hint ? <Text variant="caption" style={accent ? { color: colors.accentText } : { color: colors.textFaint }}>{hint}</Text> : null}
    </View>
  );
}

export const useAdminStyles = makeStyles((colors) => ({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, flexWrap: 'wrap' },
  section: { marginTop: space.xl, marginBottom: space.md },
}));

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  scroll: { alignItems: 'center', paddingBottom: space.xxxl },
  column: { width: '100%', maxWidth: 1040, paddingHorizontal: space.xl, paddingTop: space.lg },
  brand: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space.md },
  nav: { gap: space.sm, paddingBottom: space.md },
  tab: { paddingHorizontal: space.lg, paddingVertical: space.sm, borderRadius: radius.pill, backgroundColor: colors.surface },
  tabActive: { backgroundColor: colors.accent },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: space.lg, gap: space.md, flexWrap: 'wrap' },
  stat: { flexGrow: 1, flexBasis: 200, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: 2 },
  statAccent: { backgroundColor: colors.accent },
}));
