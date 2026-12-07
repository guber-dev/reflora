import Ionicons from '@expo/vector-icons/Ionicons';
import Head from 'expo-router/head';
import { router, Tabs } from 'expo-router';
import { ActivityIndicator, type ColorValue, StyleSheet, useWindowDimensions, View } from 'react-native';

import { BrandLogo } from '@/components/brand-logo';
import { RegisterShop } from '@/components/partner/register-shop';
import { Button, Screen, Text } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useSellerMode } from '@/lib/seller-mode';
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

  const wide = width >= 900;
  return (
    <>
    <Head><title>Flava Partner</title></Head>
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarPosition: wide ? 'left' : 'bottom',
        tabBarVariant: wide ? 'material' : 'uikit',
        tabBarLabelPosition: wide ? 'beside-icon' : 'below-icon',
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: wide ? styles.side : styles.bar,
        sceneStyle: { backgroundColor: colors.bg },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Главная', tabBarIcon: icon('home-outline') }} />
      <Tabs.Screen name="orders" options={{ title: 'Продажи', tabBarIcon: icon('receipt-outline') }} />
      <Tabs.Screen name="listings" options={{ title: 'Товары', tabBarIcon: icon('flower-outline') }} />
      <Tabs.Screen name="shop" options={{ title: 'Магазин', tabBarIcon: icon('storefront-outline') }} />
    </Tabs>
    </>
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
        <Text variant="caption" tone="faint">Вход через Google, Apple или Telegram. Если магазина ещё нет, после входа зарегистрируете его.</Text>
      </View>
    </Screen>
  );
}

const plain = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  signIn: { flex: 1, justifyContent: 'center', gap: space.lg, width: '100%', maxWidth: 480, alignSelf: 'center' },
});

const useStyles = makeStyles((colors) => ({
  bar: { backgroundColor: colors.bg, borderTopColor: colors.border },
  side: { backgroundColor: colors.bg, borderRightColor: colors.border, width: 220, paddingTop: space.xl },
}));
