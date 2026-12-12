import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button, backButtonStyle, Screen, Text } from '@/components/ui';
import { space } from '@/theme/tokens';

const sections: [string, string][] = [
  ['Как удалить аккаунт Flava', '1. Откройте приложение Flava и войдите в свой аккаунт.\n2. Перейдите на вкладку «Профиль».\n3. Прокрутите вниз и нажмите «Удалить аккаунт».\n4. Подтвердите удаление.'],
  ['Не можете войти в приложение?', 'Напишите на support@flava.world с почты, привязанной к аккаунту Flava (Google или Apple), или в нашего бота @app_flava_bot в Telegram. Мы удалим аккаунт и данные вручную.'],
  ['Какие данные удаляются', 'Профиль, имя и почта, анкета предпочтений (пол, дата рождения), избранное, история свайпов и просмотров, адреса доставки. Для продавцов: магазин, его объявления, фото и видео.'],
  ['Что может сохраниться', 'Записи о заказах и оплатах хранятся до 3 лет для учёта и разрешения споров, без привязки к вашему профилю.'],
];

export default function DeleteAccountScreen() {
  return (
    <Screen scroll edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Button title="Назад" variant="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={backButtonStyle} />
      </View>
      <Text variant="title">Удаление аккаунта Flava</Text>
      <Text variant="caption" tone="faint" style={styles.date}>Приложение Flava, разработчик Flava (flava.world)</Text>
      {sections.map(([h, t]) => (
        <View key={h} style={styles.block}>
          <Text variant="heading">{h}</Text>
          <Text tone="muted">{t}</Text>
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { alignItems: 'flex-start', marginBottom: space.md },
  date: { marginTop: space.xs, marginBottom: space.lg },
  block: { gap: space.xs, marginBottom: space.lg },
});
