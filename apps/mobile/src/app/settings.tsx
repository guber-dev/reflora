// «Тема оформления» from the profile menu: only the theme. Sign out and account deletion live in «Аккаунт» (/account).
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemePicker } from '@/components/theme-picker';
import { Text } from '@/components/ui';
import { makeStyles, useColors } from '@/theme/theme';
import { useT } from '@/lib/i18n';

export default function ThemeScreen() {
  const t = useT();
  const styles = useStyles();
  const colors = useColors();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/profile'));
  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Назад')} onPress={back} style={styles.round} hitSlop={6}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text variant="heading" style={styles.headTitle}>{t('Тема оформления')}</Text>
        <View style={styles.headSpacer} />
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        <ThemePicker />
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.bg },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 13, minHeight: 61 },
  headTitle: { flex: 1, textAlign: 'center', fontSize: 17.5 },
  headSpacer: { width: 42, height: 42 },
  round: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 18, paddingBottom: 24 },
}));
