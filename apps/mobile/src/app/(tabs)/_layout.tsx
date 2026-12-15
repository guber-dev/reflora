import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { BottomTabBar, type BottomTabBarProps } from 'expo-router/tabs';
import { useEffect, useState } from 'react';
import type { ColorValue } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTabBarHidden } from '@/lib/tab-bar';

import { makeStyles, useColors, useTheme } from '@/theme/theme';
import { fontFamilyFor } from '@/theme/tokens';

type IconName = keyof typeof Ionicons.glyphMap;

// Design kit tab bar: equal parts, icon over a small label, the active tab changes colour and fills its icon.
function icon(outline: IconName, filled: IconName) {
  return function TabIcon({ focused, color }: { focused: boolean; color: ColorValue }) {
    return <Ionicons name={focused ? filled : outline} size={24} color={color as string} />;
  };
}

/** The buyer app: Лента · Каталог · Вишлист · Заказы · Профиль. Shops work in the separate cabinet (/partner). */
export default function TabsLayout() {
  const styles = useStyles();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { scheme } = useTheme();
  // Floating island: lifted off the bottom edge (above the home indicator), rounded, with side margins.
  const lift = insets.bottom > 0 ? insets.bottom - 6 : 12;
  return (
    <Tabs
      safeAreaInsets={{ bottom: 0 }}
      tabBar={(props) => <SlidingTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        tabBarStyle: [styles.bar, { marginBottom: lift, backgroundColor: scheme === 'dark' ? colors.surface : colors.bg }],
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: styles.label,
        sceneStyle: { backgroundColor: colors.bg },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Лента', tabBarIcon: icon('home-outline', 'home') }} />
      <Tabs.Screen name="catalog" options={{ title: 'Каталог', tabBarIcon: icon('grid-outline', 'grid') }} />
      <Tabs.Screen name="likes" options={{ title: 'Вишлист', tabBarIcon: icon('heart-outline', 'heart') }} />
      <Tabs.Screen name="orders" options={{ title: 'Заказы', tabBarIcon: icon('bag-handle-outline', 'bag-handle') }} />
      <Tabs.Screen name="profile" options={{ title: 'Профиль', tabBarIcon: icon('person-outline', 'person') }} />
    </Tabs>
  );
}

/**
 * The menu slides down out of sight while a screen asks for it (an opened bouquet, catalog filters)
 * and its space goes to the screen; it slides back up when the screen lets go.
 */
function SlidingTabBar(props: BottomTabBarProps) {
  const hidden = useTabBarHidden();
  const [full, setFull] = useState(0);
  const shown = useSharedValue(hidden ? 0 : 1);
  useEffect(() => {
    shown.value = withTiming(hidden ? 0 : 1, { duration: 280, easing: Easing.out(Easing.cubic) });
  }, [hidden, shown]);
  const style = useAnimatedStyle(() =>
    full ? { height: full * shown.value, transform: [{ translateY: full * (1 - shown.value) }] } : {},
  );
  return (
    <Animated.View style={style} pointerEvents={hidden ? 'none' : 'auto'}>
      <Animated.View onLayout={(e) => setFull((f) => f || e.nativeEvent.layout.height)}>
        <BottomTabBar {...props} />
      </Animated.View>
    </Animated.View>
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
    height: 70,
    paddingTop: 8,
    paddingBottom: 8,
    boxShadow: '0 8px 24px rgba(32, 19, 26, 0.10)',
  },
  label: { fontFamily: fontFamilyFor(500), fontSize: 11.5, letterSpacing: -0.2, marginTop: 2 },
}));
