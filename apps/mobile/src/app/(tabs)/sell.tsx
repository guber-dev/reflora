import { EmptyState } from '@/components/empty-state';
import { Screen, Text } from '@/components/ui';
import { useAuth } from '@/lib/auth';

export default function SellScreen() {
  const { session } = useAuth();
  return (
    <Screen>
      <Text variant="title">Продать букет</Text>
      {session ? (
        <EmptyState icon="camera" title="Форма объявления — на шаге 3" text="Фото, цена, состав, свежесть и район за одну минуту." />
      ) : (
        <EmptyState
          icon="camera"
          title="Продавайте букеты бесплатно"
          text="Войдите, чтобы опубликовать объявление."
          action={{ title: 'Войти', href: '/auth' }}
        />
      )}
    </Screen>
  );
}
