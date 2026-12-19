import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Button, Screen, Text } from '@/components/ui';
import { formatMoney } from '@/lib/format';
import { fetchPlans, planFeatures, plansEnabled, plansPurchasable, type SellerPlan } from '@/lib/plans';
import { radius, space } from '@/theme/tokens';
import { makeStyles } from '@/theme/theme';

const STEPS = [
  'Нажмите «Добавить один товар» и загрузите свежие фото при хорошем свете. Первое фото будет обложкой. Если товаров много, нажмите «Массовая загрузка»: выберите фото всех букетов сразу и впишите к каждому название и цену.',
  'Укажите название, состав и цену в сомах. Старую цену добавьте, если делаете скидку: в ленте она будет зачёркнута.',
  'Отметьте цветы, цвет и стиль: по ним покупатели находят букеты. Выберите самовывоз и/или доставку.',
  'Отправьте на проверку. После проверки модератором товар появится в ленте.',
  'Пока товар на проверке, его можно изменить или удалить в разделе «Товары».',
  'Когда придёт заказ, он появится в разделе «Заказы»: подтвердите оплату и ведите заказ до выдачи.',
];

/** Seller help: how to add bouquets and what the plans give. */
export default function SellerHelpScreen() {
  const styles = useStyles();
  const [plans, setPlans] = useState<SellerPlan[]>([]);
  useEffect(() => {
    fetchPlans().then((p) => setPlans(p.filter((x) => x.is_active))).catch(() => undefined);
  }, []);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/partner'));

  return (
    <Screen scroll>
      <View style={styles.top}>
        <Text variant="title">Как добавить товар</Text>
        <Button title="Закрыть" variant="ghost" onPress={back} />
      </View>
      <View style={styles.steps}>
        {STEPS.map((s, i) => (
          <View key={i} style={styles.step}>
            <View style={styles.num}>
              <Text variant="label">{i + 1}</Text>
            </View>
            <Text style={styles.stepText}>{s}</Text>
          </View>
        ))}
      </View>

      {plansEnabled ? (
        <>
      <Text variant="heading" style={styles.section}>Тарифы</Text>
      <Text variant="caption" tone="muted">Регистрация бесплатна. Комиссии с продаж нет: деньги приходят вам напрямую. Тариф определяет, сколько букетов, фото и видео можно публиковать.</Text>
      <View style={styles.plans}>
        {plans.map((p) => (
          <View key={p.id} style={styles.plan}>
            <Text variant="heading">
              {p.name}
              {plansPurchasable ? <Text tone="muted"> · {p.price_minor ? `${formatMoney(p.price_minor, p.currency)} / ${p.duration_days} дней` : 'бесплатно'}</Text> : null}
            </Text>
            {planFeatures(p).map((f) => (
              <Text key={f} variant="caption" tone="muted">• {f}</Text>
            ))}
          </View>
        ))}
      </View>
      {plansPurchasable ? <Button title="Выбрать тариф" onPress={() => router.push('/plans')} /> : null}
        </>
      ) : null}
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.lg },
  steps: { gap: space.md },
  step: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  num: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  stepText: { flex: 1 },
  section: { marginTop: space.xl, marginBottom: space.xs },
  plans: { gap: space.sm, marginVertical: space.md },
  plan: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: 2 },
}));
