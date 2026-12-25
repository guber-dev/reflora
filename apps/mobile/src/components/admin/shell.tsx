import { router, usePathname } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/empty-state';
import { type IconName, OFFICE_MAX, OFFICE_WIDE, OfficeAside, OfficeChip, OfficeSideNav, OfficeTitle, OfficeTopBar } from '@/components/office/kit';
import { Text } from '@/components/ui';
import { type AdminRole, myAdminRole } from '@/lib/admin';
import { useAuth } from '@/lib/auth';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

const nav: { href: string; label: string; icon: IconName }[] = [
  { href: '/admin', label: 'Сводка', icon: 'grid-outline' },
  { href: '/admin/orders', label: 'Заказы и оплаты', icon: 'bag-handle-outline' },
  { href: '/admin/listings', label: 'Модерация', icon: 'checkmark-done-outline' },
  { href: '/admin/reports', label: 'Жалобы', icon: 'flag-outline' },
  { href: '/admin/crm', label: 'Обзвон', icon: 'call-outline' },
  { href: '/admin/shops', label: 'Магазины', icon: 'storefront-outline' },
  { href: '/admin/users', label: 'Пользователи', icon: 'people-outline' },
  { href: '/admin/payments', label: 'QR-реквизиты', icon: 'qr-code-outline' },
  { href: '/admin/plans', label: 'Тарифы', icon: 'pricetags-outline' },
  { href: '/admin/settings', label: 'Настройки', icon: 'settings-outline' },
  { href: '/admin/accounts', label: 'Аккаунты', icon: 'git-merge-outline' },
];

// Remembered per browser: every admin page mounts its own shell.
const MENU_KEY = 'flava.admin.menuCollapsed';
const readCollapsed = () => Platform.OS === 'web' && localStorage.getItem(MENU_KEY) === '1';

/** Admin layout in the office style (same kit as the shop cabinet): sidebar on wide screens, pills on phones. Only admins get past the gate. */
export function AdminShell({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  const styles = useStyles();
  const colors = useColors();
  const { session, loading } = useAuth();
  const [role, setRole] = useState<AdminRole | null | undefined>(undefined);
  const path = usePathname();
  const { width } = useWindowDimensions();
  const wide = width >= OFFICE_WIDE;
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const toggleMenu = () => {
    if (Platform.OS === 'web') localStorage.setItem(MENU_KEY, collapsed ? '0' : '1');
    setCollapsed(!collapsed);
  };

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

  const page = (
    <View style={[styles.column, wide && collapsed && styles.columnWide]}>
      {wide ? null : (
        <>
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
                <Pressable key={n.href} onPress={() => router.replace(n.href as never)} style={[styles.tab, active && styles.tabActive]}>
                  <Text variant="label" style={active ? { color: colors.bg } : undefined}>{n.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </>
      )}
      <View style={styles.titleRow}>
        <OfficeTitle title={title} right={actions} />
      </View>
      {children}
    </View>
  );

  if (!wide) {
    return (
      <SafeAreaView style={styles.root} edges={['top']}>
        <ScrollView contentContainerStyle={styles.scroll}>{page}</ScrollView>
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <OfficeTopBar section="Админка" right={<OfficeChip icon="open-outline" label="В приложение" onPress={() => router.replace('/')} />} />
      <View style={styles.body}>
        <ScrollView style={styles.sideScroll}>
          <OfficeSideNav
            title="Управление"
            items={nav.map((n) => ({ key: n.href, label: n.label, icon: n.icon }))}
            active={path}
            collapsed={collapsed}
            onToggle={toggleMenu}
            onSelect={(href) => router.replace(href as never)}
            footer={<OfficeAside icon="shield-checkmark-outline" title="Админка Flava" text="Изменения здесь сразу видят покупатели и магазины" />}
          />
        </ScrollView>
        <ScrollView style={styles.flex} contentContainerStyle={styles.scroll}>{page}</ScrollView>
      </View>
    </SafeAreaView>
  );
}

export function Stat({ label, value, hint, accent }: { label: string; value: string; hint?: string; accent?: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={[styles.stat, accent && styles.statAccent]}>
      <Text tone="muted" style={accent ? { color: colors.accent } : undefined}>{label}</Text>
      <Text style={[styles.statValue, accent && { color: colors.accent }]}>{value}</Text>
      {hint ? <Text variant="caption" tone="faint">{hint}</Text> : null}
    </View>
  );
}

export const useAdminStyles = makeStyles((colors) => ({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  card: { backgroundColor: colors.surface, borderRadius: 24, padding: space.xl, gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, flexWrap: 'wrap' },
  section: { marginTop: space.xl, marginBottom: space.md, fontSize: 24, lineHeight: 30, fontWeight: '700' as const, letterSpacing: -0.8 },
}));

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  body: { flex: 1, flexDirection: 'row' },
  sideScroll: { flexGrow: 0, flexShrink: 0 },
  scroll: { alignItems: 'center', paddingBottom: space.xxxl },
  column: { width: '100%', maxWidth: OFFICE_MAX, paddingHorizontal: space.xl, paddingTop: space.lg },
  // The folded menu gives its width to the page.
  columnWide: { maxWidth: OFFICE_MAX + 240 },
  brand: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space.md },
  nav: { gap: space.sm, paddingBottom: space.md },
  tab: { paddingHorizontal: space.lg, paddingVertical: space.sm, borderRadius: radius.pill, backgroundColor: colors.surface },
  tabActive: { backgroundColor: colors.text },
  titleRow: { marginTop: space.md, marginBottom: space.xl },
  stat: { flexGrow: 1, flexBasis: 220, minHeight: 130, padding: space.xl, borderRadius: 28, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg, gap: space.sm },
  statAccent: { backgroundColor: colors.accentSoft, borderColor: colors.accentSoft },
  statValue: { fontSize: 34, lineHeight: 40, fontWeight: '600', letterSpacing: -1 },
}));
