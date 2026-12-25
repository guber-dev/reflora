import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandLogo } from '@/components/brand-logo';
import { Button, Text } from '@/components/ui';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

// Office kit: the shared look of the shop cabinet and the admin (Astra redesign, «Кабинет магазина»).
// Top bar with the logo and the section name, a sidebar «Рабочее место» on wide screens,
// big title, metric cards and a soft hero card for empty states.

export type IconName = keyof typeof Ionicons.glyphMap;
export const OFFICE_WIDE = 900;
/** Width of the working area next to the sidebar. */
export const OFFICE_MAX = 1160;
/** Pressable reports `hovered` on web only. */
const isHovered = (state: object) => !!(state as { hovered?: boolean }).hovered;
/** Browser tooltip: react-native-web does not pass `title` through. */
function webTooltip(el: unknown, label: string) {
  if (Platform.OS === 'web') (el as { setAttribute?: (k: string, v: string) => void } | null)?.setAttribute?.('title', label);
}
const PEONY = 'https://flava.world/l/peony.webp';

export function OfficeTopBar({ section, right }: { section: string; right?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.top}>
      <View style={styles.topInner}>
        <BrandLogo height={30} />
        <View style={styles.divider} />
        <Text tone="muted" style={styles.section} numberOfLines={1}>{section}</Text>
        <View style={styles.flex} />
        {right}
      </View>
    </View>
  );
}

/** Rounded chip on the right of the top bar (shop name, account). */
export function OfficeChip({ icon, label, onPress }: { icon: IconName; label: string; onPress?: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" disabled={!onPress} onPress={onPress} style={styles.chip}>
      <Ionicons name={icon} size={19} color={colors.text} />
      <Text variant="label" numberOfLines={1} style={styles.chipText}>{label}</Text>
      {onPress ? <Ionicons name="chevron-forward" size={15} color={colors.textMuted} /> : null}
    </Pressable>
  );
}

export type OfficeNavItem = { key: string; label: string; icon: IconName; badge?: number };

export function OfficeSideNav({
  items,
  active,
  onSelect,
  title = 'Рабочее место',
  footer,
  collapsed,
  onToggle,
}: {
  items: OfficeNavItem[];
  active: string;
  onSelect: (key: string) => void;
  title?: string;
  footer?: ReactNode;
  /** Icons only. Pass onToggle to show the button that folds the menu. */
  collapsed?: boolean;
  onToggle?: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={[styles.side, collapsed && styles.sideCollapsed]}>
      {onToggle ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={collapsed ? 'Развернуть меню' : 'Свернуть меню'}
          accessibilityState={{ expanded: !collapsed }}
          onPress={onToggle}
          style={(state) => [styles.navItem, collapsed && styles.navItemCollapsed, styles.sideToggle, isHovered(state) && styles.navHover]}>
          {collapsed ? null : <Text variant="caption" tone="muted" style={styles.sideToggleText}>{title}</Text>}
          <Ionicons name={collapsed ? 'chevron-forward' : 'chevron-back'} size={20} color={colors.textMuted} />
        </Pressable>
      ) : (
        <Text variant="caption" tone="muted" style={styles.sideTitle}>{title}</Text>
      )}
      <View style={styles.sideList}>
        {items.map((it) => {
          const on = it.key === active;
          return (
            <Pressable
              key={it.key}
              ref={collapsed ? (el) => webTooltip(el, it.label) : undefined}
              accessibilityRole="link"
              accessibilityLabel={it.label}
              accessibilityState={{ selected: on }}
              onPress={() => onSelect(it.key)}
              style={(state) => [styles.navItem, collapsed && styles.navItemCollapsed, on ? styles.navOn : isHovered(state) ? styles.navHover : null]}>
              <Ionicons name={it.icon} size={20} color={on ? colors.bg : colors.text} />
              {collapsed ? null : <Text style={[styles.navText, on && { color: colors.bg }]} numberOfLines={1}>{it.label}</Text>}
              {it.badge && !collapsed ? (
                <View style={styles.navBadge}>
                  <Text variant="caption" style={{ color: colors.accentText }}>{it.badge}</Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {footer && !collapsed ? <View style={styles.sideFooter}>{footer}</View> : null}
    </View>
  );
}

/** Grey info card at the bottom of the sidebar. */
export function OfficeAside({ icon, title, text, action }: { icon: IconName; title: string; text: string; action?: { title: string; onPress: () => void } }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={styles.aside}>
      <Ionicons name={icon} size={20} color={colors.accent} />
      <Text variant="label">{title}</Text>
      <Text variant="caption" tone="muted">{text}</Text>
      {action ? (
        <Pressable accessibilityRole="button" onPress={action.onPress}>
          <Text variant="label" tone="accent">{action.title}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Page title: large name, optional badge after it and a pill on the right. */
export function OfficeTitle({ title, after, right }: { title: string; after?: ReactNode; right?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.titleRow}>
      <View style={styles.titleLeft}>
        <Text style={styles.title} numberOfLines={2}>{title}</Text>
        {after}
      </View>
      {right}
    </View>
  );
}

/** Soft pink pill: status or a link next to the title. */
export function OfficeTag({ icon, label, onPress, tone = 'accent' }: { icon?: IconName; label: string; onPress?: () => void; tone?: 'accent' | 'plain' }) {
  const styles = useStyles();
  const colors = useColors();
  const color = tone === 'accent' ? colors.accent : colors.text;
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} disabled={!onPress} onPress={onPress} style={[styles.tag, tone === 'plain' && styles.tagPlain]}>
      {icon ? <Ionicons name={icon} size={16} color={color} /> : null}
      <Text variant="label" style={{ color }}>{label}</Text>
    </Pressable>
  );
}

/** Section heading with a muted counter: «Заказы 3». */
export function OfficeHeading({ title, count, right }: { title: string; count?: number; right?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.heading}>
      <Text style={styles.headingText}>
        {title}
        {count !== undefined ? <Text style={[styles.headingText, styles.count]}>{`  ${count}`}</Text> : null}
      </Text>
      {right}
    </View>
  );
}

export function OfficeMetrics({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.metrics}>{children}</View>;
}

/** Metric card: icon and label on top, big number below, optional «/ total» and progress line. */
export function OfficeMetric({ icon, label, value, total, hint, onPress }: { icon: IconName; label: string; value: number | string; total?: number; hint?: string; onPress?: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  const n = typeof value === 'number' ? value : 0;
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={(state) => [styles.metric, isHovered(state) && onPress ? styles.metricHover : null]}>
      <View style={styles.metricHead}>
        <Ionicons name={icon} size={18} color={colors.textMuted} />
        <Text tone="muted" numberOfLines={1} style={styles.flexShrink}>{label}</Text>
      </View>
      <Text style={styles.metricValue}>
        {typeof value === 'number' ? value.toLocaleString('ru-RU') : value}
        {total ? <Text style={styles.metricTotal}>{` / ${total}`}</Text> : null}
      </Text>
      {total ? (
        <View style={styles.progress}>
          <View style={[styles.progressFill, { width: `${Math.min(100, (100 * n) / total)}%` }]} />
        </View>
      ) : null}
      {hint ? <Text variant="caption" tone="faint">{hint}</Text> : null}
    </Pressable>
  );
}

/** Highlighted notice row («Проверь оплату по заказу №…»). */
export function OfficeNote({ icon, text, onPress, tone = 'plain' }: { icon?: IconName; text: string; onPress?: () => void; tone?: 'plain' | 'accent' | 'danger' }) {
  const styles = useStyles();
  const colors = useColors();
  const color = tone === 'accent' ? colors.accentText : tone === 'danger' ? colors.danger : colors.text;
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={[styles.note, tone === 'accent' && styles.noteAccent, tone === 'danger' && styles.noteDanger]}>
      {icon ? <Ionicons name={icon} size={18} color={color} /> : null}
      <Text style={[styles.flexShrink, { color }]}>{text}</Text>
      {onPress ? <Ionicons name="arrow-forward" size={18} color={color} style={styles.noteArrow} /> : null}
    </Pressable>
  );
}

/** Big soft card with the peony for first steps and empty states. */
export function OfficeWelcome({ tag, title, text, action }: { tag?: string; title: string; text: string; action?: { title: string; onPress: () => void } }) {
  const styles = useStyles();
  return (
    <View style={styles.welcome}>
      <Image source={{ uri: PEONY }} style={styles.welcomeImg} contentFit="contain" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
      <View style={styles.welcomeBody}>
        {tag ? (
          <View style={styles.welcomeTag}>
            <Text variant="label" tone="accent">{tag}</Text>
          </View>
        ) : null}
        <Text style={styles.welcomeTitle}>{title}</Text>
        <Text tone="muted" style={styles.welcomeText}>{text}</Text>
        {action ? <Button title={action.title} variant="light" onPress={action.onPress} style={styles.welcomeBtn} /> : null}
      </View>
    </View>
  );
}

/** Scrollable page of the office: safe top edge on phones, centred column on wide screens. */
export function OfficePage({ children }: { children: ReactNode }) {
  const styles = useStyles();
  const office = useOfficeStyles();
  return (
    <SafeAreaView edges={['top']} style={styles.pageRoot}>
      <ScrollView style={styles.flex} contentContainerStyle={office.page} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

/** White card used for lists and forms inside the office. */
export function OfficeCard({ children, style }: { children: ReactNode; style?: object }) {
  const styles = useStyles();
  return <View style={[styles.card, style]}>{children}</View>;
}

export const useOfficeStyles = makeStyles((colors) => ({
  page: { width: '100%', maxWidth: OFFICE_MAX, alignSelf: 'center' as const, paddingHorizontal: space.xl, paddingTop: space.xl, paddingBottom: space.xxxl, gap: space.lg },
  grid: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: space.md },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: space.md, padding: space.lg, borderRadius: 22, backgroundColor: colors.surface },
  rowText: { flex: 1, gap: 2 },
}));

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  pageRoot: { flex: 1, backgroundColor: colors.bg },
  flexShrink: { flexShrink: 1 },
  top: { borderBottomWidth: 0, backgroundColor: colors.bg },
  topInner: { flexDirection: 'row', alignItems: 'center', gap: space.lg, width: '100%', maxWidth: OFFICE_MAX + 300, alignSelf: 'center', paddingHorizontal: space.xl, paddingVertical: space.lg },
  divider: { width: 1, height: 30, backgroundColor: colors.border },
  section: { fontSize: 17 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: space.sm, height: 50, paddingHorizontal: space.lg + 2, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg, maxWidth: 280 },
  chipText: { flexShrink: 1, fontSize: 16 },

  side: { width: 260, paddingLeft: space.xl, paddingRight: space.md, paddingTop: space.xl, backgroundColor: colors.bg, flexShrink: 0 },
  sideCollapsed: { width: 92, paddingRight: space.lg },
  sideToggle: { height: 40, marginBottom: space.sm },
  sideToggleText: { fontSize: 14, flex: 1 },
  navItemCollapsed: { justifyContent: 'center', paddingHorizontal: 0 },
  sideTitle: { fontSize: 14, marginLeft: space.lg, marginBottom: space.md },
  sideList: { gap: 6 },
  navItem: { flexDirection: 'row', alignItems: 'center', gap: space.md, height: 52, paddingHorizontal: space.lg, borderRadius: 18 },
  navOn: { backgroundColor: colors.text },
  navHover: { backgroundColor: colors.surface },
  navText: { fontSize: 16, fontWeight: '500', flex: 1 },
  navBadge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  sideFooter: { marginTop: space.xxl },
  aside: { backgroundColor: colors.surface, borderRadius: 26, padding: space.xl - 2, gap: space.sm },

  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.lg, flexWrap: 'wrap' },
  titleLeft: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexShrink: 1 },
  title: { fontSize: 46, lineHeight: 52, fontWeight: '800', letterSpacing: -2.2, flexShrink: 1 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.lg, height: 42, borderRadius: radius.pill, backgroundColor: colors.accentSoft },
  tagPlain: { backgroundColor: colors.surface },

  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, marginTop: space.md, flexWrap: 'wrap' },
  headingText: { fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -1.2 },
  count: { color: colors.textFaint },

  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  metric: { flexGrow: 1, flexBasis: 220, minHeight: 150, padding: space.xl, borderRadius: 28, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg, gap: space.md },
  metricHover: { borderColor: colors.textFaint },
  metricHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  metricValue: { fontSize: 38, lineHeight: 44, fontWeight: '600', letterSpacing: -1 },
  metricTotal: { fontSize: 22, color: colors.textMuted, fontWeight: '500', letterSpacing: 0 },
  progress: { height: 6, borderRadius: 3, backgroundColor: colors.surfaceRaised, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: colors.accent },

  note: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: 20, backgroundColor: colors.surface },
  noteAccent: { backgroundColor: colors.accent },
  noteDanger: { borderWidth: 1, borderColor: colors.danger, backgroundColor: colors.bg },
  noteArrow: { marginLeft: 'auto' },

  welcome: { borderRadius: 34, overflow: 'hidden', backgroundColor: colors.accentSoft, minHeight: 360, justifyContent: 'center' },
  welcomeImg: { position: 'absolute', right: -60, top: -40, bottom: -40, width: '62%', opacity: 0.95 },
  welcomeBody: { padding: space.xxxl, paddingRight: space.xxl, maxWidth: 620, gap: space.lg },
  welcomeTag: { alignSelf: 'flex-start', backgroundColor: colors.bg, borderRadius: radius.pill, paddingHorizontal: space.lg, paddingVertical: space.sm },
  welcomeTitle: { fontSize: 44, lineHeight: 50, fontWeight: '800', letterSpacing: -2 },
  welcomeText: { fontSize: 17, lineHeight: 25 },
  welcomeBtn: { alignSelf: 'flex-start' },

  card: { backgroundColor: colors.surface, borderRadius: 24, padding: space.xl, gap: space.md },
}));
