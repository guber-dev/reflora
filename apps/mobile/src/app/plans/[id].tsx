import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Button, backButtonStyle, Screen, Text } from '@/components/ui';
import { track } from '@/lib/analytics';
import { formatMoney } from '@/lib/format';
import { qrUrl } from '@/lib/orders';
import { cancelPlanRequest, claimPlanPayment, formatDay, getPlanPayment, type PlanPayment as PlanPaymentRow, plansPurchasable } from '@/lib/plans';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

const statusTitle: Record<PlanPaymentRow['status'], string> = {
  created: 'Оплата тарифа',
  awaiting_confirmation: 'Проверяем оплату',
  active: 'Тариф подключён',
  rejected: 'Оплата не найдена',
  cancelled: 'Заявка отменена',
};

export default function PlanPaymentScreen() {
  if (!plansPurchasable) return <Redirect href="/partner/listings" />;
  return <PlanPayment />;
}

function PlanPayment() {
  const styles = useStyles();
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [p, setP] = useState<PlanPaymentRow | null | undefined>(undefined);
  const [busy, setBusy] = useState<null | 'claim' | 'cancel'>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setP(await getPlanPayment(id!).catch(() => null));
  }, [id]);

  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  const toSell = () => router.replace('/partner/listings');

  if (p === undefined) {
    return (
      <Screen>
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </Screen>
    );
  }
  if (p === null) {
    return (
      <Screen>
        <Text variant="heading">Заявка не найдена</Text>
        <Button title="К тарифам" variant="secondary" onPress={() => router.replace('/plans')} style={styles.cta} />
      </Screen>
    );
  }
  const pay = p;

  async function run(kind: 'claim' | 'cancel') {
    setError(null);
    setBusy(kind);
    try {
      if (kind === 'claim') {
        await claimPlanPayment(pay.id);
        track('plan_payment_claimed', { plan: pay.plan_id, number: pay.number });
      } else {
        await cancelPlanRequest(pay.id);
      }
      await load();
    } catch {
      setError('Заявка уже изменилась. Обновите страницу.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen scroll edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Button title="Тарифы" variant="ghost" onPress={() => router.replace('/plans')} style={backButtonStyle} />
      </View>
      <Text variant="caption" tone="muted">Заявка №{pay.number}</Text>
      <Text variant="title">{statusTitle[pay.status]}</Text>
      <Text tone="muted" style={styles.sub}>
        Тариф «{pay.plan_name}» на {pay.duration_days} дней
      </Text>

      {pay.status === 'created' ? (
        <View style={styles.payBox}>
          <View style={styles.amountRow}>
            <Text variant="heading" tone="dark">К оплате</Text>
            <Text variant="title" tone="dark">{formatMoney(pay.amount_minor, pay.currency)}</Text>
          </View>
          {pay.qr_image_path ? (
            <Image source={{ uri: qrUrl(pay.qr_image_path) }} style={styles.qr} contentFit="contain" />
          ) : (
            <View style={[styles.qr, styles.qrEmpty]}>
              <Ionicons name="qr-code-outline" size={64} color={colors.paperMuted} />
              <Text tone="darkMuted" style={styles.centerText}>Реквизиты ещё не добавлены. Мы свяжемся с вами.</Text>
            </View>
          )}
          {pay.bank || pay.holder_name ? (
            <Text tone="dark" style={styles.centerText}>{[pay.bank, pay.holder_name].filter(Boolean).join(' · ')}</Text>
          ) : null}
          <Text variant="caption" tone="darkMuted" style={styles.centerText}>
            В комментарии к переводу укажите: {pay.reference}
          </Text>
        </View>
      ) : null}

      {pay.status === 'awaiting_confirmation' ? (
        <Text tone="muted" style={styles.sub}>Мы проверяем перевод. Обычно это занимает до 30 минут, тариф включится сам.</Text>
      ) : null}
      {pay.status === 'active' && pay.ends_at ? (
        <Text tone="muted" style={styles.sub}>
          Действует {pay.starts_at ? `с ${formatDay(pay.starts_at)} ` : ''}до {formatDay(pay.ends_at)}.
        </Text>
      ) : null}
      {pay.status === 'rejected' ? (
        <Text tone="danger" style={styles.sub}>
          {pay.admin_note ?? 'Мы не нашли перевод.'} Если вы уже перевели деньги, напишите в поддержку.
        </Text>
      ) : null}
      {error ? <Text tone="danger" style={styles.sub}>{error}</Text> : null}

      <View style={styles.actions}>
        {pay.status === 'created' ? (
          <>
            <Button title="Я оплатил" onPress={() => run('claim')} loading={busy === 'claim'} />
            <Button title="Отменить" variant="ghost" onPress={() => run('cancel')} loading={busy === 'cancel'} />
          </>
        ) : (
          <Button title="К моим букетам" variant="secondary" onPress={toSell} />
        )}
      </View>
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  centerText: { textAlign: 'center' },
  top: { flexDirection: 'row', marginBottom: space.sm, marginLeft: -space.md },
  sub: { marginTop: space.xs, marginBottom: space.md },
  cta: { marginTop: space.lg },
  payBox: { backgroundColor: colors.paper, borderRadius: radius.xl, padding: space.xl, gap: space.md, marginTop: space.md },
  amountRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  qr: { width: '100%', aspectRatio: 1, borderRadius: radius.md, backgroundColor: '#fff' },
  qrEmpty: { alignItems: 'center', justifyContent: 'center', gap: space.sm, padding: space.xl },
  actions: { gap: space.sm, marginTop: space.lg },
}));
