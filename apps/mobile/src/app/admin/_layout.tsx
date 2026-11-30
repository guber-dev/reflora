import { Stack } from 'expo-router';

import { colors } from '@/theme/tokens';

export default function AdminLayout() {
  return <Stack screenOptions={{ headerShown: false, animation: 'none', contentStyle: { backgroundColor: colors.bg } }} />;
}
