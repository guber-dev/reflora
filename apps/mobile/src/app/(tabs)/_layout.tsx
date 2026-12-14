import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';

import { makeStyles, useColors } from '@/theme/theme';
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
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: styles.bar,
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

const useStyles = makeStyles((colors) => ({
  bar: {
    backgroundColor: colors.bg,
    borderTopColor: colors.border,
    borderTopWidth: 1,
    height: 74,
    paddingTop: 8,
  },
  label: { fontFamily: fontFamilyFor(500), fontSize: 11.5, letterSpacing: -0.2, marginTop: 2 },
}));
