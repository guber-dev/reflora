// Order arranged in a chat with the shop: the shop has no payment details in Flava yet, so no order is created.
// Everything the buyer already filled in at checkout goes into one ready message.
import { config } from './config';
import type { ListingCard } from './listings';
import { formatSlot } from './orders';
import { supabase } from './supabase';

/** Flava's WhatsApp: the shop asks here for an address the buyer must not see. */
const FLAVA_WHATSAPP = 'https://wa.me/996551565382';

export type ChatOrder = {
  listing: Pick<ListingCard, 'id' | 'title' | 'photos' | 'tags'>;
  shop: { name: string; whatsapp: string | null; telegram: string | null };
  priceMinor: number;
  deliveryMinor: number;
  delivery: 'pickup' | 'self' | 'gift';
  buyerName: string | null;
  /** Buyer's own address, delivery to self only. */
  address: string | null;
  /** hidden = the gift goes to a wishlist owner: the buyer must see neither the address nor the phone, so they are not here at all. */
  recipient: { hidden: true; name: string; request: number } | { hidden: false; name: string; phone: string; address: string } | null;
  surprise: boolean;
  anonymous: boolean;
  /** ISO time of the slot; null = as soon as possible. */
  deliveryAt: string | null;
  cardNote: string;
  comment: string;
};

/** Asks Flava to pass the hidden wishlist address to the shop. Only the request number comes back, never the address. */
export async function createAddressRequest(listing: string, wishlistCode: string): Promise<number> {
  const { data, error } = await supabase.rpc('create_address_request', { p_listing: listing, p_wishlist_code: wishlistCode });
  if (error) throw error;
  return data as number;
}

/** Kept in memory, not in the URL: it holds names, phones and addresses. */
let draft: ChatOrder | null = null;
export const setChatOrder = (o: ChatOrder | null) => {
  draft = o;
};
export const getChatOrder = (listingId: string) => (draft?.listing.id === listingId ? draft : null);

const som = (minor: number) => `${Math.round(minor / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} сом`;

/** The message is read by the shop, so it is always in Russian, whatever language the buyer uses. */
export function chatOrderMessage(o: ChatOrder): string {
  const r = o.recipient;
  const total = o.priceMinor + o.deliveryMinor;
  const lines: (string | null)[] = [
    'Здравствуйте! Хочу заказать букет из Flava.',
    '',
    `Букет: ${o.listing.title}`,
    o.deliveryMinor ? `Цена: ${som(o.priceMinor)} + доставка ${som(o.deliveryMinor)} = ${som(total)}` : `Цена: ${som(total)}`,
    `${config.siteUrl}/listing/${o.listing.id}`,
    '',
    o.delivery === 'pickup' ? 'Самовывоз' : r ? 'Доставка в подарок' : 'Доставка мне',
    `Когда: ${o.deliveryAt ? formatSlot(o.deliveryAt, 'ru-RU') : 'как можно скорее'}`,
    r ? `Получатель: ${r.name}` : null,
    r && !r.hidden ? `Телефон получателя: ${r.phone}` : null,
    r && !r.hidden ? `Адрес: ${r.address}` : null,
    r?.hidden ? `Адрес и телефон получателя скрыты, я их не вижу. Запросите их, пожалуйста, у Flava по номеру заявки ${r.request}: ${FLAVA_WHATSAPP}` : null,
    o.address ? `Адрес: ${o.address}` : null,
    r && o.surprise ? 'Это сюрприз: не говорите получателю, что внутри.' : null,
    r && o.anonymous ? 'Подарок анонимный: не говорите получателю, от кого он.' : null,
    o.cardNote.trim() ? `Текст открытки: ${o.cardNote.trim()}` : null,
    o.comment.trim() ? `Комментарий: ${o.comment.trim()}` : null,
    o.buyerName ? `Моё имя: ${o.buyerName}` : null,
    '',
    'Букет в наличии? Как можно оплатить?',
  ];
  return lines.filter((l) => l !== null).join('\n');
}
