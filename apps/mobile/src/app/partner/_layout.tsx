import Ionicons from '@expo/vector-icons/Ionicons';
import Head from 'expo-router/head';
import { router, Tabs } from 'expo-router';
import { BottomTabBar, type BottomTabBarProps } from 'expo-router/js-tabs';
import { ActivityIndicator, type ColorValue, StyleSheet, useWindowDimensions, View } from 'react-native';

import { BrandLogo } from '@/components/brand-logo';
import { OFFICE_WIDE, OfficeAside, OfficeChip, OfficeSideNav, OfficeTopBar, type IconName as OfficeIcon } from '@/components/office/kit';
import { RegisterShop } from '@/components/partner/register-shop';
import { Button, Screen, Text } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useSellerMode } from '@/lib/seller-mode';
import { contactSupport } from '@/lib/support';
import { space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

type IconName = keyof typeof Ionicons.glyphMap;
function TabIcon({ name, color, size }: { name: IconName; color: ColorValue; size: number }) {
  return <Ionicons name={name} size={size} color={typeof color === 'string' ? color : undefined} />;
}
const icon = (name: IconName) => function PartnerTabIcon({ color, size }: { color: ColorValue; size: number }) {
  return <TabIcon name={name} color={color} size={size} />;
};

/**
 * Flava для магазинов: the shop cabinet (partner.flava.world, also opens as a Telegram mini app).
 * Separate from the buyer app: buyers never see these tabs. Wide screens get a sidebar, phones bottom tabs.
 */
export default function PartnerLayout() {
  const colors = useColors();
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const { loading, session } = useAuth();
  const { seller } = useSellerMode();

  if (loading || (session && seller === undefined)) {
    return (
      <Screen>
        <Head><title>Flava Partner</title></Head>
        <View style={plain.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </Screen>
    );
  }
  if (!session) return <><Head><title>Flava Partner</title></Head><PartnerSignIn /></>;
  if (!seller) return <><Head><title>Flava Partner</title></Head><RegisterShop /></>;

  const wide = width >= OFFICE_WIDE;
  // Phones keep four bottom tabs; payment and statistics open from «Главная» and «Магазин».
  const wideOnly = wide ? undefined : null;
  return (
    <>
    <Head><title>Flava · Кабинет магазина</title></Head>
    <View style={[plain.fill, { backgroundColor: colors.bg }]}>
      {wide ? (
        <OfficeTopBar
          section="Кабинет магазина"
          right={<OfficeChip icon="storefront-outline" label={seller.name} onPress={() => router.navigate('/partner/shop')} />}
        />
      ) : null}
      <Tabs
        tabBar={(props) => (wide ? <PartnerSideBar {...props} /> : <BottomTabBar {...props} />)}
        screenOptions={{
          headerShown: false,
          tabBarPosition: wide ? 'left' : 'bottom',
          tabBarActiveTintColor: colors.accent,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarStyle: styles.bar,
          sceneStyle: { backgroundColor: colors.bg },
        }}>
        <Tabs.Screen name="index" options={{ title: 'Главная', tabBarIcon: icon('home-outline') }} />
        <Tabs.Screen name="orders" options={{ title: 'Заказы', tabBarIcon: icon('bag-handle-outline') }} />
        <Tabs.Screen name="listings" options={{ title: 'Товары', tabBarIcon: icon('cube-outline') }} />
        <Tabs.Screen name="payment" options={{ title: 'Оплата по QR', tabBarIcon: icon('qr-code-outline'), href: wideOnly }} />
        <Tabs.Screen name="stats" options={{ title: 'Статистика', tabBarIcon: icon('stats-chart-outline'), href: wideOnly }} />
        <Tabs.Screen name="shop" options={{ title: 'Магазин', tabBarIcon: icon('storefront-outline') }} />
      </Tabs>
    </View>
    </>
  );
}

const SIDE_ICONS: Record<string, OfficeIcon> = {
  index: 'home-outline',
  orders: 'bag-handle-outline',
  listings: 'cube-outline',
  payment: 'qr-code-outline',
  stats: 'stats-chart-outline',
  shop: 'storefront-outline',
};

/** Wide screens: the «Рабочее место» sidebar instead of tabs. */
function PartnerSideBar({ state, descriptors, navigateToTab }: BottomTabBarProps) {
  const items = state.routes.map((r) => ({ key: r.key, label: descriptors[r.key].options.title ?? r.name, icon: SIDE_ICONS[r.name] ?? 'ellipse-outline' }));
  return (
    <OfficeSideNav
      items={items}
      active={state.routes[state.index].key}
      onSelect={navigateToTab}
      footer={
        <OfficeAside
          icon="chatbubble-ellipses-outline"
          title="Нужна помощь?"
          text="Ответим в Telegram: как загрузить букеты, настроить оплату или получить галочку"
          action={{ title: 'Написать в поддержку', onPress: () => { contactSupport().catch(() => undefined); } }}
        />
      }
    />
  );
}

function PartnerSignIn() {
  return (
    <Screen edges={['top', 'bottom']}>
      <View style={plain.signIn}>
        <BrandLogo height={32} />
        <Text variant="display">Flava для магазинов</Text>
        <Text tone="muted">
          Кабинет цветочного магазина: букеты, заказы, оплата по вашему QR и статистика. Регистрация бесплатная, комиссия 0%.
        </Text>
        <Button title="Войти" onPress={() => router.push({ pathname: '/auth', params: { next: '/partner' } })} />
        <Text variant="caption" tone="faint">Вход через Google или Apple. Если магазина ещё нет, после входа зарегистрируете его.</Text>
      </View>
    </Screen>
  );
}

const plain = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  signIn: { flex: 1, justifyContent: 'center', gap: space.lg, width: '100%', maxWidth: 480, alignSelf: 'center' },
});

const useStyles = makeStyles((colors) => ({
  bar: { backgroundColor: colors.bg, borderTopColor: colors.border },
}));
