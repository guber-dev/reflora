import { supabase } from './supabase';

/** «Обзвон» in the admin: shops we call, their call history and points on the map (tables crm_shops, crm_calls). */

export type CrmStatus =
  | 'new'
  | 'messaged'
  | 'no_answer'
  | 'callback'
  | 'passed_up'
  | 'lpr_contact'
  | 'lpr_sent'
  | 'lpr_replied'
  | 'visit_needed'
  | 'visit_planned'
  | 'registered'
  | 'refused';
export type CrmOutcome = Exclude<CrmStatus, 'new'> | 'note';

/** Stages of a deal in the order they usually happen. tone is a palette key from the theme; days: when to come back by default (null: never). */
export const CRM_STATUSES: {
  key: CrmStatus;
  label: string;
  tone: 'textFaint' | 'textMuted' | 'warning' | 'info' | 'accent' | 'success' | 'danger';
  days: number | null;
  /** Not offered as a button any more, kept so that saved rows still read well. */
  old?: boolean;
}[] = [
  { key: 'new', label: 'Новый', tone: 'textFaint', days: null },
  { key: 'messaged', label: 'Написал, жду ответа', tone: 'info', days: 1 },
  { key: 'no_answer', label: 'Не ответили', tone: 'textMuted', days: 1 },
  { key: 'callback', label: 'Просили перезвонить', tone: 'warning', days: 1 },
  { key: 'passed_up', label: 'Передадут руководству', tone: 'warning', days: 3 },
  { key: 'lpr_contact', label: 'Есть контакт руководства', tone: 'accent', days: 0 },
  { key: 'lpr_sent', label: 'Написал руководству', tone: 'info', days: 3 },
  { key: 'lpr_replied', label: 'Руководство ответило', tone: 'accent', days: 1 },
  { key: 'visit_needed', label: 'Нужен визит', tone: 'info', days: 1, old: true },
  { key: 'visit_planned', label: 'Визит назначен', tone: 'accent', days: 1, old: true },
  { key: 'registered', label: 'Зарегистрировался', tone: 'success', days: null },
  { key: 'refused', label: 'Отказ', tone: 'danger', days: null },
];
export const statusInfo = (s: CrmStatus) => CRM_STATUSES.find((x) => x.key === s) ?? CRM_STATUSES[0];
export const outcomeLabel = (o: CrmOutcome) => (o === 'note' ? 'Заметка' : statusInfo(o).label);

export type CrmShop = {
  id: string;
  name: string;
  district: string | null;
  address: string | null;
  phone: string | null;
  whatsapp: string | null;
  telegram: string | null;
  instagram: string | null;
  instagram_followers: number | null;
  gis_url: string | null;
  gis_rating: number | null;
  gis_reviews: number | null;
  hours: string | null;
  categories: string | null;
  price_min: number | null;
  price_median: number | null;
  kind: string | null;
  source: string | null;
  /** The manager who decides (ЛПР): name and position, own number. */
  contact_person: string | null;
  contact_phone: string | null;
  status: CrmStatus;
  assignee: string | null;
  next_step: string | null;
  next_step_at: string | null;
  last_contact_at: string | null;
  notes: string | null;
  lat: number | null;
  lng: number | null;
  seller_id: string | null;
  created_at: string;
};

export type CrmCall = { id: string; shop_id: string; outcome: CrmOutcome; note: string | null; next_step_at: string | null; created_at: string };

export async function crmShops(): Promise<CrmShop[]> {
  const out: CrmShop[] = [];
  // PostgREST caps a response at 1000 rows: page through.
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('crm_shops').select('*').order('created_at').range(from, from + 999);
    if (error) throw error;
    out.push(...((data ?? []) as CrmShop[]));
    if (!data || data.length < 1000) return out;
  }
}

export async function crmCalls(shopId: string): Promise<CrmCall[]> {
  const { data, error } = await supabase.from('crm_calls').select('*').eq('shop_id', shopId).order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as CrmCall[];
}

export async function crmLogCall(shopId: string, outcome: CrmOutcome, note: string, nextStepAt: string | null) {
  const { error } = await supabase
    .from('crm_calls')
    .insert({ shop_id: shopId, outcome, note: note.trim() || null, next_step_at: nextStepAt || null });
  if (error) throw error;
}

export type CrmShopPatch = Partial<Omit<CrmShop, 'id' | 'created_at'>>;

export async function crmUpdate(id: string, patch: CrmShopPatch) {
  const { error } = await supabase.from('crm_shops').update(patch).eq('id', id);
  if (error) throw error;
}

export async function crmAdd(row: CrmShopPatch & { name: string }): Promise<CrmShop> {
  const { data, error } = await supabase.from('crm_shops').insert(row).select('*').single();
  if (error) throw error;
  return data as CrmShop;
}

export async function crmDelete(id: string) {
  const { error } = await supabase.from('crm_shops').delete().eq('id', id);
  if (error) throw error;
}

const dedupeKey = (name: string, address: string | null | undefined) => `${name.trim().toLowerCase()}|${(address ?? '').trim().toLowerCase()}`;

/** Inserts the rows that are not in the base yet (same name and address). Returns how many were added. */
export async function crmImport(rows: (CrmShopPatch & { name: string })[], existing: CrmShop[]): Promise<number> {
  const seen = new Set(existing.map((s) => dedupeKey(s.name, s.address)));
  const fresh = rows.filter((r) => {
    const k = dedupeKey(r.name, r.address);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  for (let i = 0; i < fresh.length; i += 200) {
    const { error } = await supabase.from('crm_shops').insert(fresh.slice(i, i + 200));
    if (error) throw error;
  }
  return fresh.length;
}

// --- Import from the Google Sheet «Магазины»: rows copied from Sheets paste as tab separated text. ---

const num = (v: string | undefined) => {
  if (!v) return null;
  const n = Number(v.replace(/\s/g, '').replace(',', '.').replace('%', ''));
  return Number.isFinite(n) ? n : null;
};
const int = (v: string | undefined) => {
  const n = num(v);
  return n === null ? null : Math.round(n);
};
const str = (v: string | undefined) => (v && v.trim() ? v.trim() : null);

/** Parses tab or comma separated text with a header row (columns as in the sheet «Магазины»). */
export function parseSheet(text: string): (CrmShopPatch & { name: string })[] {
  const lines = splitRows(text.replace(/\r/g, ''));
  if (lines.length < 2) return [];
  const sep = lines[0].includes('\t') ? '\t' : ',';
  const head = splitCells(lines[0], sep).map((h) => h.trim().toLowerCase());
  const col = (...names: string[]) => head.findIndex((h) => names.some((n) => h === n || h.startsWith(n)));
  const c = {
    name: col('название'),
    source: col('источник'),
    instagram: col('instagram'),
    followers: col('подписчики'),
    gis: col('2гис'),
    address: col('адрес'),
    district: col('район'),
    rating: col('рейтинг'),
    reviews: col('отзывы'),
    whatsapp: col('whatsapp'),
    phone: col('телефон'),
    telegram: col('telegram'),
    hours: col('часы'),
    categories: col('категории'),
    min: col('мин. цена', 'мин цена'),
    median: col('медиана'),
    stage: col('стадия'),
    next: col('следующий шаг'),
    comment: col('комментарий'),
  };
  if (c.name < 0) return [];
  const out: (CrmShopPatch & { name: string })[] = [];
  for (const line of lines.slice(1)) {
    const cells = splitCells(line, sep);
    const get = (i: number) => (i >= 0 ? cells[i] : undefined);
    const name = str(get(c.name));
    if (!name) continue;
    const comment = str(get(c.comment));
    out.push({
      name,
      source: str(get(c.source)),
      instagram: str(get(c.instagram)),
      instagram_followers: int(get(c.followers)),
      gis_url: str(get(c.gis)),
      address: str(get(c.address)),
      district: str(get(c.district)),
      gis_rating: num(get(c.rating)),
      gis_reviews: int(get(c.reviews)),
      whatsapp: str(get(c.whatsapp)),
      phone: str(get(c.phone)),
      telegram: str(get(c.telegram)),
      hours: str(get(c.hours)),
      categories: str(get(c.categories)),
      price_min: int(get(c.min)),
      price_median: int(get(c.median)),
      kind: comment ? comment.split('\n')[0].slice(0, 120) : null,
      notes: comment && comment.includes('\n') ? comment : null,
      next_step: str(get(c.next)),
    });
  }
  return out;
}

/** Splits into rows, keeping line breaks inside quoted cells. */
function splitRows(text: string): string[] {
  const rows: string[] = [];
  let cur = '';
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    if (ch === '\n' && !quoted) {
      if (cur.trim()) rows.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) rows.push(cur);
  return rows;
}

function splitCells(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else quoted = !quoted;
    } else if (ch === sep && !quoted) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

// --- Map and route helpers. ---

/** Finds coordinates for an address with OpenStreetMap (called from the admin's browser, at most 1 request a second). */
export async function geocode(address: string): Promise<{ lat: number; lng: number } | null> {
  const q = address.toLowerCase().includes('бишкек') ? address : `${address}, Бишкек`;
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=kg&accept-language=ru&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) return null;
  const data = (await res.json()) as { lat: string; lon: string }[];
  if (!data[0]) return null;
  return { lat: Number(data[0].lat), lng: Number(data[0].lon) };
}

type Pt = { lat: number; lng: number };
const dist = (a: Pt, b: Pt) => Math.hypot(a.lat - b.lat, (a.lng - b.lng) * Math.cos((a.lat * Math.PI) / 180));

/** Orders stops by nearest neighbour, starting from the first one. Good enough for 3–15 shops a day. */
export function orderRoute<T extends Pt>(stops: T[]): T[] {
  if (stops.length < 3) return stops;
  const left = [...stops];
  const out = [left.shift()!];
  while (left.length) {
    const last = out[out.length - 1];
    let best = 0;
    for (let i = 1; i < left.length; i++) if (dist(last, left[i]) < dist(last, left[best])) best = i;
    out.push(left.splice(best, 1)[0]);
  }
  return out;
}

export function yandexRouteUrl(stops: Pt[], mode: 'walk' | 'car') {
  return `https://yandex.ru/maps/?rtext=${stops.map((s) => `${s.lat},${s.lng}`).join('~')}&rtt=${mode === 'walk' ? 'pd' : 'auto'}`;
}

export function googleRouteUrl(stops: Pt[], mode: 'walk' | 'car') {
  return `https://www.google.com/maps/dir/?api=1&travelmode=${mode === 'walk' ? 'walking' : 'driving'}&origin=${stops[0].lat},${stops[0].lng}&destination=${stops[stops.length - 1].lat},${stops[stops.length - 1].lng}${
    stops.length > 2 ? `&waypoints=${stops.slice(1, -1).map((s) => `${s.lat},${s.lng}`).join('|')}` : ''
  }`;
}

/** Number for wa.me from a wa.me link or a phone. Kyrgyz local numbers get 996. */
export function toWa(raw: string | null): string | null {
  let d = (raw?.match(/wa\.me\/(\d+)/)?.[1] ?? raw ?? '').replace(/\D/g, '');
  if (d.length === 10 && d.startsWith('0')) d = `996${d.slice(1)}`;
  if (d.length === 9) d = `996${d}`;
  return d.length >= 11 ? d : null;
}
/** The shop's WhatsApp, else its phone. */
export const waNumber = (shop: { whatsapp: string | null; phone: string | null }) => toWa(shop.whatsapp ?? shop.phone);

/** Opens a chat in WhatsApp (the app that owns wa.me links on this device). A link cannot start a call by itself. */
export const waChatUrl = (num: string, text?: string) => `https://wa.me/${num}${text ? `?text=${encodeURIComponent(text)}` : ''}`;

export const phoneHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;
