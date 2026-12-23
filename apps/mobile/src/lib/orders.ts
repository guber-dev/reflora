import { publicUrl, supabase } from './supabase';
import { locale, t, translated } from './i18n';

export type OrderStatus =
  | 'created' | 'awaiting_confirmation' | 'paid' | 'accepted' | 'in_delivery'
  | 'ready_for_pickup' | 'completed' | 'cancelled' | 'refunded' | 'disputed';

export const statusLabel: Record<OrderStatus, string> = translated({
  created: 'Ждёт оплаты',
  awaiting_confirmation: 'Проверка оплаты',
  paid: 'Оплачен',
  accepted: 'Продавец собирает',
  in_delivery: 'В пути',
  ready_for_pickup: 'Готов к самовывозу',
  completed: 'Получен',
  cancelled: 'Отменён',
  refunded: 'Возврат',
  disputed: 'Спор',
});

export type Order = {
  id: string;
  number: number;
  status: OrderStatus;
  delivery_type: 'pickup' | 'delivery_recipient' | 'delivery_buyer' | 'delivery_gift';
  item_price_minor: number;
  delivery_price_minor: number;
  total_minor: number;
  reserved_until: string | null;
  created_at: string;
  card_note: string | null;
  delivery_at: string | null;
  listing: { id: string; title: string; listing_photos?: { storage_path: string; position: number }[] } | null;
  seller: {
    id: string;
    name: string | null;
    address: string | null;
    map_url: string | null;
    contact_whatsapp: string | null;
    contact_telegram: string | null;
  } | null;
};

export type Payment = {
  amount_minor: number;
  currency: string;
  qr_image_path: string | null;
  bank: string | null;
  holder_name: string | null;
  payment_status: string;
  reference: string;
  payment_mode: 'platform' | 'direct';
  /** Direct mode: card or phone number for a transfer. */
  account: string | null;
  note: string | null;
  seller_name: string | null;
  receipt_path: string | null;
};

const orderSelect =
  'id, number, status, delivery_type, item_price_minor, delivery_price_minor, total_minor, reserved_until, created_at, card_note, delivery_at, listing:listings(id, title, listing_photos(storage_path, position)), seller:sellers(id, name, address, map_url, contact_whatsapp, contact_telegram)';

export async function createOrder(input: {
  listing: string;
  deliveryType: 'pickup' | 'delivery_buyer' | 'delivery_gift';
  address?: string | null;
  cardNote?: string;
  comment?: string;
  /** Delivery time chosen by the buyer; null = as soon as possible. */
  deliveryAt?: Date | null;
}): Promise<string> {
  const { data, error } = await supabase.rpc('create_order', {
    p_listing: input.listing,
    p_delivery_type: input.deliveryType,
    p_address: input.address ?? null,
    p_card_note: input.cardNote || null,
    p_comment: input.comment || null,
    p_asap: !input.deliveryAt,
    p_delivery_at: input.deliveryAt ? input.deliveryAt.toISOString() : null,
    p_feed_source: 'general',
  });
  if (error) throw error;
  return data as string;
}

export async function addAddress(line: string, districtId: string | null, comment: string | null): Promise<string> {
  const { data: u } = await supabase.auth.getUser();
  const { data, error } = await supabase
    .from('addresses')
    .insert({ user_id: u.user!.id, address_line: line, district_id: districtId, comment, is_default: true })
    .select('id')
    .single();
  if (error) throw error;
  return data.id as string;
}

export async function myAddresses() {
  const { data } = await supabase
    .from('addresses')
    .select('id, label, address_line, district_id')
    .is('deleted_at', null)
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: false });
  return (data ?? []) as { id: string; label: string; address_line: string; district_id: string | null }[];
}

export async function fetchOrder(id: string): Promise<Order | null> {
  const { data } = await supabase.from('orders').select(orderSelect).eq('id', id).maybeSingle();
  return (data as unknown as Order) ?? null;
}

export async function myOrders(): Promise<Order[]> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return [];
  const { data } = await supabase.from('orders').select(orderSelect).eq('buyer_id', u.user.id).order('created_at', { ascending: false });
  return (data ?? []) as unknown as Order[];
}

export async function getPayment(order: string): Promise<Payment | null> {
  const { data, error } = await supabase.rpc('get_order_payment', { p_order: order });
  if (error) throw error;
  return ((data as Payment[]) ?? [])[0] ?? null;
}

/** First photo path of the ordered bouquet, if it has one. */
export function orderPhoto(o: Order): string | null {
  const photos = [...(o.listing?.listing_photos ?? [])].sort((a, b) => a.position - b.position);
  return photos[0]?.storage_path ?? null;
}

export function qrUrl(path: string) {
  return /^https?:\/\//.test(path) ? path : publicUrl('payment-qr', path);
}

export async function claimPayment(order: string, receiptPath: string | null = null) {
  const { error } = await supabase.rpc('claim_payment', { p_order: order, p_receipt_path: receiptPath });
  if (error) throw error;
}

export async function extendOrderHold(order: string) {
  const { error } = await supabase.rpc('extend_order_hold', { p_order: order });
  if (error) throw error;
}

export async function cancelOrder(order: string, reason?: string) {
  const { error } = await supabase.rpc('cancel_order', { p_order: order, p_reason: reason ?? null });
  if (error) throw error;
}

/** Delivery slots in Bishkek (UTC+6, no DST): two-hour windows, the start is stored as delivery_at. */
export const DELIVERY_SLOTS = [9, 11, 13, 15, 17, 19, 21] as const;

/** Date in Bishkek for day offset 0..n, as {y, m, d}. */
export function bishkekDay(offset: number) {
  const t = new Date(Date.now() + 6 * 3600_000 + offset * 86400_000);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate() };
}

/** Start of a slot as an absolute time (hour is Bishkek local). */
export function slotTime(offset: number, hour: number): Date {
  const { y, m, d } = bishkekDay(offset);
  return new Date(Date.UTC(y, m, d, hour - 6));
}

/** «15 декабря, 13:00–15:00» in Bishkek time. */
export function formatSlot(at: string | Date, tag = locale()) {
  const t = new Date(new Date(at).getTime() + 6 * 3600_000);
  const day = t.toLocaleDateString(tag, { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const h = t.getUTCHours();
  return `${day}, ${String(h).padStart(2, '0')}:00–${String(h + 2).padStart(2, '0')}:00`;
}

/** Maps database exceptions from create_order to Russian messages. */
export function orderErrorText(e: unknown) {
  const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? '');
  if (m.includes('reserved') || m.includes('not available')) return t('Этот букет уже забронировали или купили.');
  if (m.includes('own listing')) return t('Нельзя купить свой букет.');
  if (m.includes('address')) return t('Укажите адрес доставки.');
  if (m.includes('pickup not')) return t('Самовывоз недоступен для этого букета.');
  if (m.includes('delivery not')) return t('Доставка недоступна для этого букета.');
  if (m.includes('seller payment details')) return t('Магазин ещё не добавил QR для оплаты. Напишите продавцу или выберите другой букет.');
  if (m.includes('payment account') || m.includes('no active')) return t('Сейчас нет доступных реквизитов для оплаты. Попробуйте позже.');
  return t('Не получилось оформить заказ. Попробуйте ещё раз.');
}
