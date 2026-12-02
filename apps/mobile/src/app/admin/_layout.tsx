import { Stack } from 'expo-router';

import { useColors } from '@/theme/theme';

export default function AdminLayout() {
  const colors = useColors();
  return <Stack screenOptions={{ headerShown: false, animation: 'none', contentStyle: { backgroundColor: colors.bg } }} />;
}
