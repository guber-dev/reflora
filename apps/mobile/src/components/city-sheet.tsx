import Ionicons from '@expo/vector-icons/Ionicons';
import { Linking, Modal, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Text } from '@/components/ui';
import { track } from '@/lib/analytics';
import { layout, radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

export const INSTAGRAM_HANDLE = 'reflora.me';
export const INSTAGRAM_URL = `https://www.instagram.com/${INSTAGRAM_HANDLE}/`;

/** Bottom sheet shown when the city pill is tapped: only Bishkek for now, follow us for news. */
export function CitySheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Закрыть" />
      <SafeAreaView edges={['bottom']} style={styles.sheetWrap} pointerEvents="box-none">
        <View style={styles.sheet}>
          <View style={styles.icon}>
            <Ionicons name="location" size={22} color={colors.accentText} />
          </View>
          <Text variant="title">Пока только Бишкек</Text>
          <Text tone="muted">
            Сейчас Flava работает только в Бишкеке, но скоро мы откроемся и в других городах.
          </Text>
          <Text tone="muted">
            Чтобы не пропустить новости проекта, подпишитесь на наш Instagram{' '}
            <Text tone="accent">@{INSTAGRAM_HANDLE}</Text>.
          </Text>
          <Button
            title={`Подписаться на @${INSTAGRAM_HANDLE}`}
            icon={<Ionicons name="logo-instagram" size={18} color={colors.accentText} />}
            onPress={() => {
              track('instagram_opened', { source: 'city_sheet' });
              Linking.openURL(INSTAGRAM_URL).catch(() => undefined);
            }}
            style={styles.cta}
          />
          <Button title="Понятно" variant="ghost" onPress={onClose} />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const useStyles = makeStyles((colors) => ({
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.overlay },
  sheetWrap: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: layout.maxContentWidth,
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: space.xl,
    paddingBottom: space.lg,
    gap: space.md,
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cta: { marginTop: space.sm },
}));
