import Head from 'expo-router/head';
import { Stack } from 'expo-router';

import { useColors } from '@/theme/theme';

export default function AdminLayout() {
  const colors = useColors();
  return (
    <>
      <Head><title>Flava Admin</title></Head>
      <Stack screenOptions={{ headerShown: false, animation: 'none', contentStyle: { backgroundColor: colors.bg } }} />
    </>
  );
}
