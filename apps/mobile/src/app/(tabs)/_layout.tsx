import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Tabs, usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';

import { useSellerMode } from '@/lib/seller-mode';
import { makeStyles, useColors } from '@/theme/theme';

type IconName = keyof typeof Ionicons.glyphMap;

function TabIcon({ name, focused }: { name: IconName; focused: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={[styles.icon, focused && styles.iconFocused]}>
      <Ionicons name={name} size={22} color={focused ? colors.accentText : colors.textMuted} />
    </View>
  );
}

const icon = (name: IconName) => ({ focused }: { focused: boolean }) => <TabIcon name={name} focused={focused} />;

/**
 * Buyers see: Главная · Каталог · Заказы · Профиль.
 * Sellers in seller mode see: Сводка · Товары · Продажи · Профиль.
 * Hidden tabs stay routable, so old links (/sell) keep working.
 */
export default function TabsLayout() {
  const styles = useStyles();
  const colors = useColors();
  const { mode, savedMode, seller } = useSellerMode();
  const seller_ = mode === 'seller';
  const pathname = usePathname();

  // A seller who left the app in seller mode comes back to the seller dashboard.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || savedMode === null || seller === undefined) return;
    restored.current = true;
    if (savedMode === 'seller' && seller && pathname === '/') router.replace('/stats');
  }, [savedMode, seller, pathname]);

  // Hide only the tab button (href: null would make the route unreachable by URL on web).
  const hidden = { tabBarItemStyle: { display: 'none' as const }, tabBarButton: () => null };
  const buyerOnly = seller_ ? hidden : {};
  const sellerOnly = seller_ ? {} : hidden;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: false,
        tabBarStyle: styles.bar,
        sceneStyle: { backgroundColor: colors.bg },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Главная', ...buyerOnly, tabBarIcon: icon('home') }} />
      <Tabs.Screen name="catalog" options={{ title: 'Каталог', ...buyerOnly, tabBarIcon: icon('grid') }} />
      <Tabs.Screen name="orders" options={{ title: 'Заказы', ...buyerOnly, tabBarIcon: icon('receipt') }} />
      <Tabs.Screen name="stats" options={{ title: 'Сводка', ...sellerOnly, tabBarIcon: icon('stats-chart') }} />
      <Tabs.Screen name="sell" options={{ title: 'Товары', ...sellerOnly, tabBarIcon: icon('flower') }} />
      <Tabs.Screen name="sales" options={{ title: 'Продажи', ...sellerOnly, tabBarIcon: icon('bag-handle') }} />
      <Tabs.Screen name="profile" options={{ title: 'Профиль', tabBarIcon: icon('person') }} />
    </Tabs>
  );
}

const useStyles = makeStyles((colors) => ({
  bar: {
    backgroundColor: colors.bg,
    borderTopColor: colors.border,
    height: 72,
    paddingTop: 10,
  },
  icon: { width: 48, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  iconFocused: { backgroundColor: colors.accent },
}));
