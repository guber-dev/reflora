import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { Button, Screen, Text } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useSellerMode } from '@/lib/seller-mode';
import { formatMoney } from '@/lib/format';
import { fetchPlans, formatDay, myPlanStatus, type MyPlanStatus, planFeatures, plansPurchasable, requestPlan, type SellerPlan } from '@/lib/plans';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

export default function PlansScreen() {
  if (!plansPurchasable) return <Redirect href="/sell" />;
  return <Plans />;
}

function Plans() {
  const styles = useStyles();
  const colors = useColors();
  const { session } = useAuth();
  const { setMode } = useSellerMode();
  const { start } = useLocalSearchParams<{ start?: string }>();
  const onboarding = start === '1';
  const [plans, setPlans] = useState<SellerPlan[] | null>(null);
  const [status, setStatus] = useState<MyPlanStatus | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [p, s] = await Promise.all([fetchPlans().catch(() => []), session ? myPlanStatus().catch(() => null) : null]);
    setPlans(p);
    setStatus(s);
  }, [session]);
  useEffect(() => {
    load();
  }, [load]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/profile'));

  /** Free plan: straight into the seller interface, with the new-bouquet form open. */
  function startFree() {
    setMode('seller');
    router.replace({ pathname: '/sell', params: { new: '1' } });
  }

  async function choose(plan: SellerPlan) {
    if (!session) return router.push('/auth');
    setError(null);
    setBusy(plan.id);
    try {
      const id = await requestPlan(plan.id);
      router.push({ pathname: '/plans/[id]', params: { id } });
    } catch (e) {
      const msg = e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : '';
      setError(
        msg.includes('seller required')
          ? 'Сначала станьте продавцом: Профиль → «Стать продавцом».'
          : msg.includes('awaiting confirmation')
            ? 'Мы ещё проверяем вашу прошлую оплату тарифа. Обычно это до 30 минут.'
            : 'Не получилось оформить тариф. Попробуйте ещё раз.',
      );
    } finally {
      setBusy(null);
    }
  }

  if (plans === null) {
    return (
      <Screen>
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </Screen>
    );
  }

  const currentId = status?.plan.id ?? 'free';

  return (
    <Screen scroll edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Button title="Назад" variant="ghost" onPress={back} />
      </View>
      {onboarding ? <Text variant="caption" tone="muted">Шаг 2 из 2</Text> : null}
      <Text variant="title">{onboarding ? 'Выберите тариф' : 'Тарифы для продавцов'}</Text>
      <Text tone="muted" style={styles.lead}>
        Начать можно бесплатно. Платный тариф действует 30 дней, оплата переводом по QR.
      </Text>

      {status?.pending ? (
        <Button
          title={status.pending.status === 'awaiting_confirmation' ? 'Оплата тарифа на проверке' : 'Продолжить оплату тарифа'}
          variant="secondary"
          onPress={() => router.push({ pathname: '/plans/[id]', params: { id: status.pending!.id } })}
          style={styles.pending}
        />
      ) : null}
      {error ? <Text tone="danger" style={styles.pending}>{error}</Text> : null}

      {plans.length === 0 ? (
        <EmptyState icon="pricetags" title="Тарифы не загрузились" text="Проверьте интернет и попробуйте ещё раз." />
      ) : (
        <View style={styles.list}>
          {plans.map((p) => {
            const current = p.id === currentId;
            return (
              <View key={p.id} style={[styles.card, current && styles.cardCurrent]}>
                <View style={styles.head}>
                  <Text variant="heading">{p.name}</Text>
                  {current ? (
                    <View style={styles.badge}>
                      <Text variant="caption" style={{ color: colors.accentText }}>Ваш тариф</Text>
                    </View>
                  ) : null}
                </View>
                <Text variant="title">
                  {p.price_minor ? formatMoney(p.price_minor, p.currency) : 'Бесплатно'}
                  {p.price_minor ? <Text tone="muted"> / {p.duration_days} дней</Text> : null}
                </Text>
                {p.description ? <Text tone="muted">{p.description}</Text> : null}
                <View style={styles.features}>
                  {planFeatures(p).map((f) => (
                    <View key={f} style={styles.feature}>
                      <Ionicons name={f === 'без видео' ? 'close' : 'checkmark'} size={16} color={f === 'без видео' ? colors.textFaint : colors.accent} />
                      <Text tone={f === 'без видео' ? 'faint' : 'default'}>{f}</Text>
                    </View>
                  ))}
                </View>
                {current && status?.active_until ? (
                  <Text variant="caption" tone="muted">Действует до {formatDay(status.active_until)}</Text>
                ) : null}
                {p.price_minor > 0 ? (
                  <Button
                    title={current ? 'Продлить на 30 дней' : `Подключить за ${formatMoney(p.price_minor, p.currency)}`}
                    variant={current ? 'secondary' : 'primary'}
                    loading={busy === p.id}
                    disabled={!!busy || status?.pending?.status === 'awaiting_confirmation'}
                    onPress={() => choose(p)}
                  />
                ) : onboarding ? (
                  <Button title="Начать бесплатно" variant={current ? 'primary' : 'secondary'} onPress={startFree} />
                ) : null}
              </View>
            );
          })}
        </View>
      )}
      <Text variant="caption" tone="faint" style={styles.note}>
        Лимит считается по новым букетам за последние 7 или 30 дней. Отклонённые модератором букеты в лимит не входят.
        Уже опубликованные букеты остаются в ленте, даже если тариф закончился.
      </Text>
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  top: { flexDirection: 'row', marginBottom: space.sm, marginLeft: -space.md },
  lead: { marginTop: space.xs, marginBottom: space.lg },
  pending: { marginBottom: space.md },
  list: { gap: space.md },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.sm, borderWidth: 1, borderColor: colors.surface },
  cardCurrent: { borderColor: colors.accent },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  badge: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2 },
  features: { gap: 6, marginVertical: space.xs },
  feature: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  note: { marginTop: space.lg },
}));
