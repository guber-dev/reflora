import { EmptyState } from '@/components/empty-state';
import { Screen, Text } from '@/components/ui';
import { useAuth } from '@/lib/auth';

export default function OrdersScreen() {
  const { session } = useAuth();
  return (
    <Screen>
      <Text variant="title">Заказы</Text>
      {session ? (
        <EmptyState icon="receipt" title="Пока нет заказов" text="Здесь будут ваши покупки и продажи." />
      ) : (
        <EmptyState icon="receipt" title="Войдите, чтобы видеть заказы" text="Покупки и продажи в одном месте." action={{ title: 'Войти', href: '/auth' }} />
      )}
    </Screen>
  );
}
