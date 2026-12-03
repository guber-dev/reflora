import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { AdminShell, useAdminStyles } from '@/components/admin/shell';
import { Button, Chip, Input, Text } from '@/components/ui';
import { formatMoney, toMinor } from '@/lib/format';
import {
  type AdminPlanPayment,
  type AdminSeller,
  adminPlanPayments,
  adminSellers,
  confirmPlanPayment,
  fetchPlans,
  formatDay,
  grantPlan,
  rejectPlanPayment,
  type SellerPlan,
  updatePlan,
} from '@/lib/plans';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/theme';

const statusLabel: Record<AdminPlanPayment['status'], string> = {
  created: 'Ждёт оплаты',
  awaiting_confirmation: 'Проверить оплату',
  active: 'Активен',
  rejected: 'Отклонён',
  cancelled: 'Отменён',
};

type Draft = {
  name: string;
  price: string;
  listings: string;
  period: string;
  photos: string;
  video: boolean;
  videoSeconds: string;
};

const toDraft = (p: SellerPlan): Draft => ({
  name: p.name,
  price: String(Math.round(p.price_minor / 100)),
  listings: String(p.listings_limit),
  period: String(p.listings_period_days),
  photos: String(p.max_photos),
  video: p.video_allowed,
  videoSeconds: String(p.max_video_seconds),
});

export default function AdminPlans() {
  const adminStyles = useAdminStyles();
  const colors = useColors();
  const [filter, setFilter] = useState<'check' | 'active' | 'all'>('check');
  const [payments, setPayments] = useState<AdminPlanPayment[] | null>(null);
  const [plans, setPlans] = useState<SellerPlan[] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [reason, setReason] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sellers, setSellers] = useState<AdminSeller[] | null>(null);
  const [grantPlanId, setGrantPlanId] = useState('pro');
  const [grantDays, setGrantDays] = useState('30');

  const loadPayments = useCallback(() => {
    adminPlanPayments(filter).then(setPayments).catch(() => setPayments([]));
  }, [filter]);
  const loadPlans = useCallback(() => {
    fetchPlans()
      .then((p) => {
        setPlans(p);
        setDrafts(Object.fromEntries(p.map((x) => [x.id, toDraft(x)])));
      })
      .catch(() => setPlans([]));
  }, []);
  useEffect(loadPayments, [loadPayments]);
  useEffect(loadPlans, [loadPlans]);
  const loadSellers = useCallback(() => {
    adminSellers(query).then(setSellers).catch(() => setSellers([]));
  }, [query]);
  useEffect(() => {
    const t = setTimeout(loadSellers, 300);
    return () => clearTimeout(t);
  }, [loadSellers]);

  async function grant(s: AdminSeller) {
    const days = Math.round(Number(grantDays) || 0);
    if (days < 1 || days > 366) {
      setMessage('Укажите срок от 1 до 366 дней.');
      return;
    }
    const plan = plans?.find((p) => p.id === grantPlanId);
    setBusy(`grant-${s.id}`);
    setMessage(null);
    try {
      const end = await grantPlan(s.id, grantPlanId, days);
      setMessage(`«${s.name}»: тариф «${plan?.name ?? grantPlanId}» бесплатно до ${formatDay(end)}`);
      loadSellers();
      loadPayments();
    } catch {
      setMessage('Не получилось выдать тариф: проверьте права (владелец, финансист или оператор).');
    } finally {
      setBusy(null);
    }
  }

  async function decide(id: string, approve: boolean) {
    setBusy(id);
    setMessage(null);
    try {
      if (approve) await confirmPlanPayment(id);
      else await rejectPlanPayment(id, reason[id]?.trim() || 'Оплата не найдена');
      loadPayments();
    } catch {
      setMessage('Не получилось: заявка уже изменилась или у вас нет прав.');
    } finally {
      setBusy(null);
    }
  }

  async function save(p: SellerPlan) {
    const d = drafts[p.id];
    const num = (s: string) => Math.max(0, Math.round(Number(s.replace(/\s/g, '')) || 0));
    const photos = Math.min(10, Math.max(1, num(d.photos)));
    setBusy(p.id);
    setMessage(null);
    try {
      await updatePlan(p.id, {
        name: d.name.trim() || p.name,
        price_minor: p.id === 'free' ? 0 : toMinor(num(d.price)),
        listings_limit: num(d.listings),
        listings_period_days: Math.max(1, num(d.period)),
        max_photos: photos,
        video_allowed: d.video,
        max_video_seconds: d.video ? Math.max(5, num(d.videoSeconds)) : 0,
      });
      setMessage(`Тариф «${d.name}» сохранён`);
      loadPlans();
    } catch {
      setMessage('Не получилось сохранить: менять тарифы могут владелец и финансист.');
    } finally {
      setBusy(null);
    }
  }

  const set = (id: string, patch: Partial<Draft>) => setDrafts((all) => ({ ...all, [id]: { ...all[id], ...patch } }));

  return (
    <AdminShell title="Тарифы продавцов">
      {message ? <Text tone="accent" style={{ marginBottom: space.md }}>{message}</Text> : null}

      <View style={[adminStyles.row, { marginBottom: space.md }]}>
        <Chip label="Проверить оплату" selected={filter === 'check'} onPress={() => setFilter('check')} />
        <Chip label="Активные" selected={filter === 'active'} onPress={() => setFilter('active')} />
        <Chip label="Все" selected={filter === 'all'} onPress={() => setFilter('all')} />
      </View>
      {payments === null ? (
        <ActivityIndicator color={colors.accent} />
      ) : payments.length === 0 ? (
        <Text tone="muted">{filter === 'check' ? 'Нет оплат тарифов на проверке.' : 'Пусто.'}</Text>
      ) : (
        <View style={{ gap: space.sm }}>
          {payments.map((s) => (
            <View key={s.id} style={adminStyles.card}>
              <Text variant="heading">
                T{s.number} · {s.plan_name} · {formatMoney(s.amount_minor)}
              </Text>
              <Text tone="muted">
                {s.seller_name} · {statusLabel[s.status]}
                {s.account_label ? ` · карта: ${s.account_label}` : ''}
              </Text>
              <Text variant="caption" tone="faint">
                Создана {new Date(s.created_at).toLocaleString('ru-RU')}
                {s.claimed_at ? ` · «Я оплатил» ${new Date(s.claimed_at).toLocaleString('ru-RU')}` : ''}
                {s.ends_at ? ` · до ${formatDay(s.ends_at)}` : ''}
              </Text>
              {s.status === 'awaiting_confirmation' || s.status === 'created' ? (
                <View style={adminStyles.row}>
                  <Button title="Деньги пришли" loading={busy === s.id} onPress={() => decide(s.id, true)} />
                  <View style={{ flex: 1, minWidth: 200 }}>
                    <Input value={reason[s.id] ?? ''} onChangeText={(t) => setReason((r) => ({ ...r, [s.id]: t }))} placeholder="Причина отказа" />
                  </View>
                  <Button title="Не нашли" variant="secondary" onPress={() => decide(s.id, false)} />
                </View>
              ) : null}
            </View>
          ))}
        </View>
      )}

      <Text variant="heading" style={adminStyles.section}>Выдать тариф бесплатно</Text>
      <Text tone="muted" style={{ marginBottom: space.md }}>
        Для акций и магазинов-партнёров. Тариф начинает действовать сразу; если такой тариф уже активен, срок продлевается.
      </Text>
      <View style={[adminStyles.row, { marginBottom: space.md }]}>
        {(plans ?? []).filter((p) => p.id !== 'free').map((p) => (
          <Chip key={p.id} label={p.name} selected={grantPlanId === p.id} onPress={() => setGrantPlanId(p.id)} />
        ))}
        <View style={{ width: 120 }}>
          <Input value={grantDays} onChangeText={setGrantDays} keyboardType="number-pad" placeholder="Дней" />
        </View>
        <Text tone="muted">дней</Text>
        <View style={{ flex: 1, minWidth: 220 }}>
          <Input value={query} onChangeText={setQuery} placeholder="Поиск продавца по названию" />
        </View>
      </View>
      {sellers === null ? (
        <ActivityIndicator color={colors.accent} />
      ) : sellers.length === 0 ? (
        <Text tone="muted">Продавцов не найдено.</Text>
      ) : (
        <View style={{ gap: space.sm }}>
          {sellers.map((s) => (
            <View key={s.id} style={[adminStyles.card, adminStyles.row, { justifyContent: 'space-between' }]}>
              <View style={{ flex: 1, minWidth: 220 }}>
                <Text variant="heading">
                  {s.name}
                  {s.verified_at ? ' ✓' : ''}
                </Text>
                <Text variant="caption" tone="faint">
                  {s.type === 'shop' ? 'Магазин' : 'Частное лицо'} · букетов в ленте: {s.listings_active} ·{' '}
                  {s.plan_name && s.plan_ends_at ? `${s.plan_name} до ${formatDay(s.plan_ends_at)}` : 'бесплатный тариф'}
                </Text>
              </View>
              <Button
                title={`Выдать на ${grantDays || '?'} дн.`}
                variant="secondary"
                loading={busy === `grant-${s.id}`}
                onPress={() => grant(s)}
              />
            </View>
          ))}
        </View>
      )}

      <Text variant="heading" style={adminStyles.section}>Условия тарифов</Text>
      <Text tone="muted" style={{ marginBottom: space.md }}>
        Изменения действуют сразу для всех продавцов на этом тарифе. Уже опубликованные букеты не меняются.
      </Text>
      {plans === null ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <View style={adminStyles.grid}>
          {plans.map((p) => {
            const d = drafts[p.id];
            if (!d) return null;
            return (
              <View key={p.id} style={[adminStyles.card, styles.plan]}>
                <Text variant="caption" tone="faint">{p.id}</Text>
                <Input label="Название" value={d.name} onChangeText={(t) => set(p.id, { name: t })} />
                {p.id !== 'free' ? (
                  <Input label="Цена, сом за 30 дней" value={d.price} onChangeText={(t) => set(p.id, { price: t })} keyboardType="number-pad" />
                ) : null}
                <View style={styles.two}>
                  <View style={styles.flex}>
                    <Input label="Букетов" value={d.listings} onChangeText={(t) => set(p.id, { listings: t })} keyboardType="number-pad" />
                  </View>
                  <View style={styles.flex}>
                    <Input label="За дней" value={d.period} onChangeText={(t) => set(p.id, { period: t })} keyboardType="number-pad" />
                  </View>
                </View>
                <Input label="Фото в объявлении (1–10)" value={d.photos} onChangeText={(t) => set(p.id, { photos: t })} keyboardType="number-pad" />
                <View style={adminStyles.row}>
                  <Chip label="Без видео" selected={!d.video} onPress={() => set(p.id, { video: false })} />
                  <Chip label="С видео" selected={d.video} onPress={() => set(p.id, { video: true })} />
                </View>
                {d.video ? (
                  <Input label="Длина видео, сек" value={d.videoSeconds} onChangeText={(t) => set(p.id, { videoSeconds: t })} keyboardType="number-pad" />
                ) : null}
                <Button title="Сохранить" variant="secondary" loading={busy === p.id} onPress={() => save(p)} />
              </View>
            );
          })}
        </View>
      )}
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  plan: { width: 300, flexGrow: 1, maxWidth: 340 },
  two: { flexDirection: 'row', gap: space.sm },
  flex: { flex: 1 },
});
