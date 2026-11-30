import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button, Screen, Text } from '@/components/ui';
import { space } from '@/theme/tokens';

// DRAFT for review by the owner's lawyer before launch.
const sections: [string, string][] = [
  ['Кто мы', 'Reflora — онлайн-площадка для покупки и продажи букетов в Бишкеке (reflora.me и приложение Reflora). Оператор персональных данных — владелец сервиса Reflora.'],
  ['Какие данные мы собираем', 'Имя и адрес электронной почты из аккаунта Google или Apple; адреса доставки, которые вы указываете; объявления, фото и сообщения продавцам; историю заказов и оплат; действия в приложении (просмотры, свайпы, избранное) в обезличенном виде для улучшения рекомендаций.'],
  ['Зачем', 'Чтобы оформлять и доставлять заказы, проверять оплату, показывать подходящие букеты, начислять баллы за приглашения, предотвращать мошенничество и отвечать на обращения.'],
  ['Кому передаём', 'Продавцу — только то, что нужно для выполнения заказа (букет, способ получения, адрес и имя получателя для доставки). Подрядчикам, которые обеспечивают работу сервиса (хостинг и база данных Supabase). Государственным органам — только по закону. Мы не продаём ваши данные.'],
  ['Адреса получателей', 'Адрес получателя подарка не показывается покупателю. Продавец и администратор видят его только для доставки, каждый такой просмотр записывается.'],
  ['Хранение и удаление', 'Данные хранятся, пока у вас есть аккаунт, и ещё до 3 лет для учёта заказов. Вы можете запросить копию или удаление данных, написав нам.'],
  ['Безопасность', 'Доступ к данным ограничен на уровне базы данных, соединение шифруется. Мы не храним данные банковских карт.'],
  ['Связь', 'Вопросы о данных: support@reflora.me.'],
];

export default function PrivacyScreen() {
  return (
    <Screen scroll edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Button title="Назад" variant="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      </View>
      <Text variant="title">Политика конфиденциальности</Text>
      <Text variant="caption" tone="faint" style={styles.date}>Редакция от 30 ноября 2026 г.</Text>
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
