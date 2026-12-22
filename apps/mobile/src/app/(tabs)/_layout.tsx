import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { BottomTabBar, type BottomTabBarProps } from 'expo-router/js-tabs';
import { StyleSheet, type ColorValue } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { TAB_BAR_HEIGHT, TabBarProvider, useTabBar, useTabBarLift } from '@/lib/tab-bar';
import { makeStyles, useColors, useTheme } from '@/theme/theme';
import { fontFamilyFor } from '@/theme/tokens';
import { useT } from '@/lib/i18n';

type IconName = keyof typeof Ionicons.glyphMap;

// Design kit tab bar: equal parts, icon over a small label, the active tab changes colour and fills its icon.
function icon(outline: IconName, filled: IconName) {
  return function TabIcon({ focused, color }: { focused: boolean; color: ColorValue }) {
    return <Ionicons name={focused ? filled : outline} size={24} color={color as string} />;
  };
}

/**
 * The bar floats over the screens (they run to the bottom edge and leave `useTabBarSpace()` free).
 * A screen can hide it with `useTabBar().setHidden(true)`: it slides down off the screen and back up.
 */
function FloatingTabBar(props: BottomTabBarProps) {
  const { hidden, isHidden } = useTabBar();
  const lift = useTabBarLift();
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: (hidden?.value ?? 0) * (TAB_BAR_HEIGHT + lift + 30) }],
  }));
  return (
    <Animated.View style={[floating.wrap, style]} pointerEvents={isHidden ? 'none' : 'box-none'}>
      <BottomTabBar {...props} />
    </Animated.View>
  );
}

const floating = StyleSheet.create({ wrap: { position: 'absolute', left: 0, right: 0, bottom: 0 } });

/** The buyer app: Лента · Каталог · Вишлист · Заказы · Профиль. Shops work in the separate cabinet (/partner). */
export default function TabsLayout() {
  return (
    <TabBarProvider>
      <TabsNavigator />
    </TabBarProvider>
  );
}

function TabsNavigator() {
  const styles = useStyles();
  const colors = useColors();
  const lift = useTabBarLift();
  const { scheme } = useTheme();
  const t = useT();
  return (
    <Tabs
      safeAreaInsets={{ bottom: 0 }}
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        tabBarStyle: [styles.bar, { marginBottom: lift, backgroundColor: scheme === 'dark' ? colors.surface : colors.bg }],
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: styles.label,
        sceneStyle: { backgroundColor: colors.bg },
      }}>
      <Tabs.Screen name="index" options={{ title: t('Лента'), tabBarIcon: icon('home-outline', 'home') }} />
      <Tabs.Screen name="catalog" options={{ title: t('Каталог'), tabBarIcon: icon('grid-outline', 'grid') }} />
      <Tabs.Screen name="likes" options={{ title: t('Вишлист'), tabBarIcon: icon('heart-outline', 'heart') }} />
      <Tabs.Screen name="orders" options={{ title: t('Заказы'), tabBarIcon: icon('bag-handle-outline', 'bag-handle') }} />
      <Tabs.Screen name="profile" options={{ title: t('Профиль'), tabBarIcon: icon('person-outline', 'person') }} />
    </Tabs>
  );
}

const useStyles = makeStyles((colors) => ({
  bar: {
    borderTopWidth: 0,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 30,
    marginHorizontal: 14,
    marginTop: 6,
    height: TAB_BAR_HEIGHT,
    paddingTop: 8,
    paddingBottom: 8,
    boxShadow: '0 8px 24px rgba(32, 19, 26, 0.10)',
  },
  label: { fontFamily: fontFamilyFor(500), fontSize: 11.5, letterSpacing: -0.2, marginTop: 2 },
}));
