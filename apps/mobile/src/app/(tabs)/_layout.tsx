import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { View } from 'react-native';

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

export default function TabsLayout() {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: false,
        tabBarStyle: styles.bar,
        sceneStyle: { backgroundColor: colors.bg },
      }}>
      <Tabs.Screen
        name="index"
        options={{ title: 'Главная', tabBarIcon: ({ focused }) => <TabIcon name="home" focused={focused} /> }}
      />
      <Tabs.Screen
        name="catalog"
        options={{ title: 'Каталог', tabBarIcon: ({ focused }) => <TabIcon name="grid" focused={focused} /> }}
      />
      <Tabs.Screen
        name="sell"
        options={{ title: 'Продать', tabBarIcon: ({ focused }) => <TabIcon name="add" focused={focused} /> }}
      />
      <Tabs.Screen
        name="orders"
        options={{ title: 'Заказы', tabBarIcon: ({ focused }) => <TabIcon name="receipt" focused={focused} /> }}
      />
      <Tabs.Screen
        name="profile"
        options={{ title: 'Профиль', tabBarIcon: ({ focused }) => <TabIcon name="person" focused={focused} /> }}
      />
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
