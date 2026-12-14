import { supabase } from './supabase';

/**
 * Direct payment to the shop: the seller's own QR / requisites, the buyer's receipt,
 * and the seller's confirmation. QR codes and receipts live in private buckets and are
 * shown through short-lived signed URLs.
 */

export type PaymentDetails = {
  id: string;
  seller_id: string;
  qr_image_path: string | null;
  bank: string | null;
  holder_name: string | null;
  account: string | null;
  note: string | null;
};

export type PickedImage = { uri: string; mime?: string | null };

function ext(mime: string | null | undefined) {
  return mime?.includes('png') ? 'png' : mime?.includes('webp') ? 'webp' : mime?.includes('heic') ? 'heic' : 'jpg';
}

async function uploadPrivate(bucket: 'seller-qr' | 'payment-receipts', prefix: string, file: PickedImage) {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error('auth required');
  const path = `${u.user.id}/${prefix}${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext(file.mime)}`;
  const body = await (await fetch(file.uri)).arrayBuffer();
  const { error } = await supabase.storage.from(bucket).upload(path, body, { contentType: file.mime ?? 'image/jpeg' });
  if (error) throw error;
  return path;
}

/** Signed URL for a private QR or receipt; null when the viewer has no access. */
export async function privateImageUrl(bucket: 'seller-qr' | 'payment-receipts', path: string): Promise<string | null> {
  const { data } = await supabase.storage.from(bucket).createSignedUrl(path, 60 * 60);
  return data?.signedUrl ?? null;
}

export type PaymentOption = Omit<PaymentDetails, 'seller_id'> & { id: string };

export async function myPaymentDetails(sellerId: string): Promise<PaymentDetails[]> {
  const { data, error } = await supabase
    .from('seller_payment_details')
    .select('*')
    .eq('seller_id', sellerId)
    .order('position')
    .order('updated_at');
  if (error) throw error;
  return (data as PaymentDetails[]) ?? [];
}

/** Requisites the buyer can choose from for their own order (QR codes of different banks). */
export async function orderPaymentOptions(order: string): Promise<PaymentOption[]> {
  const { data, error } = await supabase.rpc('get_order_payment_options', { p_order: order });
  if (error) return [];
  return (data as PaymentOption[]) ?? [];
}

export async function savePaymentDetails(
  sellerId: string,
  input: { id: string | null; qrPath: string | null; newQr: PickedImage | null; bank: string; holder: string; account: string; note: string },
): Promise<PaymentDetails> {
  const qr = input.newQr ? await uploadPrivate('seller-qr', 'qr-', input.newQr) : input.qrPath;
  const row = {
    seller_id: sellerId,
    qr_image_path: qr,
    bank: input.bank.trim() || null,
    holder_name: input.holder.trim() || null,
    account: input.account.trim() || null,
    note: input.note.trim() || null,
  };
  const q = input.id
    ? supabase.from('seller_payment_details').update(row).eq('id', input.id)
    : supabase.from('seller_payment_details').insert(row);
  const { data, error } = await q.select('*').single();
  if (error) throw error;
  if (input.newQr && input.qrPath && input.qrPath !== qr) {
    await supabase.storage.from('seller-qr').remove([input.qrPath]);
  }
  return data as PaymentDetails;
}

export async function deletePaymentDetails(id: string, qrPath: string | null) {
  const { error } = await supabase.from('seller_payment_details').delete().eq('id', id);
  if (error) throw error;
  if (qrPath) await supabase.storage.from('seller-qr').remove([qrPath]);
}

export async function uploadReceipt(file: PickedImage) {
  return uploadPrivate('payment-receipts', 'receipt-', file);
}

// ---------------------------------------------------------------------------
// Seller side of an order
// ---------------------------------------------------------------------------

export type SaleDetail = {
  id: string;
  number: number;
  status: string;
  payment_mode: 'platform' | 'direct';
  delivery_type: 'pickup' | 'delivery_recipient' | 'delivery_buyer' | 'delivery_gift';
  item_price_minor: number;
  delivery_price_minor: number;
  total_minor: number;
  currency: string;
  card_note: string | null;
  delivery_at: string | null;
  comment: string | null;
  created_at: string;
  listing: { id: string; title: string } | null;
  payments: { status: string; receipt_path: string | null; claimed_at: string | null; created_at: string }[];
};

export async function fetchSale(id: string): Promise<SaleDetail | null> {
  const { data, error } = await supabase
    .from('orders')
    .select(
      'id, number, status, payment_mode, delivery_type, item_price_minor, delivery_price_minor, total_minor, currency, card_note, delivery_at, comment, created_at, listing:listings(id, title), payments(status, receipt_path, claimed_at, created_at)',
    )
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return (data as unknown as SaleDetail) ?? null;
}

export async function confirmPayment(order: string) {
  const { error } = await supabase.rpc('confirm_payment', { p_order: order, p_note: null });
  if (error) throw error;
}

export async function rejectPayment(order: string, note: string) {
  const { error } = await supabase.rpc('reject_payment', { p_order: order, p_note: note });
  if (error) throw error;
}

export async function advanceOrder(order: string, to: string) {
  const { error } = await supabase.rpc('advance_order', { p_order: order, p_to: to, p_reason: null });
  if (error) throw error;
}

export type DeliveryInfo = {
  recipient_name: string | null;
  phone: string | null;
  address_line: string | null;
  district_name: string | null;
  address_comment: string | null;
};

export async function deliveryInfo(order: string): Promise<DeliveryInfo | null> {
  const { data, error } = await supabase.rpc('get_order_delivery_info', { p_order: order });
  if (error) return null;
  return ((data as DeliveryInfo[]) ?? [])[0] ?? null;
}
