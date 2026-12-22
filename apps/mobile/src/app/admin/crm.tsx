import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, useWindowDimensions, View } from 'react-native';

import { AdminShell, Stat, useAdminStyles } from '@/components/admin/shell';
import { CrmMap, type CrmMapPoint } from '@/components/admin/crm-map';
import { Button, Chip, Input, Text } from '@/components/ui';
import {
  CRM_OUTCOMES,
  CRM_STATUSES,
  type CrmCall,
  type CrmOutcome,
  type CrmShop,
  type CrmStatus,
  crmAdd,
  crmCalls,
  crmImport,
  crmLogCall,
  crmShops,
  crmUpdate,
  geocode,
  googleRouteUrl,
  orderRoute,
  parseSheet,
  phoneHref,
  statusInfo,
  waChatUrl,
  waNumber,
  yandexRouteUrl,
} from '@/lib/crm';
import { instagramUrl } from '@/lib/shop';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

const WIDE = 1100;
const CLOSED: CrmStatus[] = ['registered', 'refused'];

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => iso(new Date());
const addDays = (n: number) => iso(new Date(Date.now() + n * 86400000));

function when(ts: string | null) {
  if (!ts) return 'ещё не звонили';
  const d = new Date(ts);
  const time = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  if (iso(d) === today()) return `сегодня, ${time}`;
  if (iso(d) === addDays(-1)) return `вчера, ${time}`;
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}
function day(date: string | null) {
  if (!date) return '';
  if (date === today()) return 'сегодня';
  if (date === addDays(1)) return 'завтра';
  return new Date(`${date}T12:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}
const WA_TEXT_KEY = 'flava.crm.waText';
const WA_NAME_KEY = 'flava.crm.waName';
const WA_DEFAULT =
  'Саламатсызбы! Меня зовут {имя}, я из Flava, это приложение с цветами в Бишкеке. Хочу предложить вашему магазину сотрудничество. Подскажите, пожалуйста, с кем это можно обсудить? Сейчас вам наберу.';
const readStored = (key: string) => (Platform.OS === 'web' ? localStorage.getItem(key) || '' : '');
/** The owner's own text wins; an empty field falls back to the default. */
const readWaText = () => readStored(WA_TEXT_KEY) || WA_DEFAULT;
/** Fills {магазин} and {имя}. Without a name «Меня зовут {имя}, я» turns into «Я», so «[имя]» never goes out. */
function fillWaText(text: string, shop: string, name: string) {
  const n = name.trim();
  const t = n ? text.replace(/\{имя\}/g, n) : text.replace(/Меня зовут \{имя\},?\s*я/g, 'Я').replace(/\s*\{имя\}/g, '');
  return t.replace(/\{магазин\}/g, shop).trim();
}
const isDue = (s: CrmShop) => !!s.next_step_at && s.next_step_at <= today() && !CLOSED.includes(s.status);

export default function AdminCrm() {
  const colors = useColors();
  const styles = useStyles();
  const adminStyles = useAdminStyles();
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;

  const [shops, setShops] = useState<CrmShop[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<CrmStatus | 'all' | 'due'>('all');
  const [district, setDistrict] = useState<string>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [route, setRoute] = useState<string[]>([]);
  const [panel, setPanel] = useState<'import' | 'add' | null>(null);
  const [limit, setLimit] = useState(60);

  const load = useCallback(() => {
    crmShops()
      .then((rows) => {
        setShops(rows);
        setError(null);
      })
      .catch(() => {
        setShops([]);
        setError('Не получилось загрузить список. Если раздел открыт впервые, нужно применить SQL обзвона в базе.');
      });
  }, []);
  useEffect(load, [load]);

  const patchLocal = (id: string, patch: Partial<CrmShop>) => setShops((all) => all?.map((s) => (s.id === id ? { ...s, ...patch } : s)) ?? null);

  const districts = useMemo(() => [...new Set((shops ?? []).map((s) => s.district).filter(Boolean) as string[])].sort(), [shops]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    return (shops ?? [])
      .filter((s) => (status === 'all' ? true : status === 'due' ? isDue(s) : s.status === status))
      .filter((s) => district === 'all' || s.district === district)
      .filter((s) => {
        if (!q) return true;
        const hay = `${s.name} ${s.address ?? ''} ${s.instagram ?? ''} ${s.contact_person ?? ''}`.toLowerCase();
        return hay.includes(q) || (digits.length >= 3 && `${s.phone ?? ''}${s.whatsapp ?? ''}`.replace(/\D/g, '').includes(digits));
      })
      .sort((a, b) => Number(isDue(b)) - Number(isDue(a)) || (b.instagram_followers ?? 0) - (a.instagram_followers ?? 0));
  }, [shops, query, status, district]);

  const counts = useMemo(() => {
    const all = shops ?? [];
    return {
      total: all.length,
      due: all.filter(isDue).length,
      visit: all.filter((s) => s.status === 'visit_needed' || s.status === 'visit_planned').length,
      registered: all.filter((s) => s.status === 'registered').length,
      noCoords: all.filter((s) => s.lat === null && s.address).length,
    };
  }, [shops]);

  const selected = shops?.find((s) => s.id === selectedId) ?? null;

  // The card sits under the list and the map: bring it into view when a shop is picked (web admin).
  useEffect(() => {
    if (!selectedId || Platform.OS !== 'web') return;
    const t = setTimeout(() => document.getElementById('crm-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    return () => clearTimeout(t);
  }, [selectedId]);

  const routeStops = useMemo(() => {
    const byId = new Map((shops ?? []).map((s) => [s.id, s]));
    const withCoords = route.map((id) => byId.get(id)).filter((s): s is CrmShop & { lat: number; lng: number } => !!s && s.lat !== null && s.lng !== null);
    return orderRoute(withCoords);
  }, [route, shops]);

  const points: CrmMapPoint[] = useMemo(() => {
    const order = new Map(routeStops.map((s, i) => [s.id, i + 1]));
    return filtered
      .filter((s) => s.lat !== null && s.lng !== null)
      .map((s) => ({
        id: s.id,
        lat: s.lat!,
        lng: s.lng!,
        color: colors[statusInfo(s.status).tone],
        label: `${s.name} · ${statusInfo(s.status).label}`,
        order: order.get(s.id),
        focus: s.id === selectedId,
      }));
  }, [filtered, routeStops, colors, selectedId]);

  const focus = selected && selected.lat !== null && selected.lng !== null ? { lat: selected.lat, lng: selected.lng } : null;

  const toggleRoute = (id: string) => setRoute((r) => (r.includes(id) ? r.filter((x) => x !== id) : [...r, id]));

  const list = (
    <View style={styles.table}>
      {filtered.length === 0 ? (
        <Text tone="muted" style={{ padding: space.lg }}>
          {shops?.length ? 'Под фильтр никто не подошёл.' : 'Список пуст. Загрузите магазины из таблицы или добавьте вручную.'}
        </Text>
      ) : null}
      {filtered.slice(0, limit).map((s) => {
        const info = statusInfo(s.status);
        const inRoute = route.includes(s.id);
        const active = s.id === selectedId;
        return (
          <Pressable key={s.id} onPress={() => setSelectedId(s.id)} style={[styles.tr, active && { backgroundColor: colors.accentSoft }]}>
            <Pressable onPress={() => toggleRoute(s.id)} hitSlop={8} accessibilityLabel="В маршрут">
              <Ionicons name={inRoute ? 'checkbox' : 'square-outline'} size={22} color={inRoute ? colors.accent : colors.textFaint} />
            </Pressable>
            <View style={styles.cellMain}>
              <Text variant="label" numberOfLines={1}>{s.name}</Text>
              <Text variant="caption" tone="faint" numberOfLines={1}>
                {[s.address?.replace(/, Бишкек$/, ''), s.district?.replace(/ район$/, '')].filter(Boolean).join(' · ') || 'адреса нет'}
              </Text>
            </View>
            {waNumber(s) ? (
              <Pressable onPress={() => Linking.openURL(waChatUrl(waNumber(s)!, fillWaText(readWaText(), s.name, readStored(WA_NAME_KEY))))} hitSlop={8} accessibilityLabel="Написать в WhatsApp">
                <Ionicons name="logo-whatsapp" size={22} color={colors.success} />
              </Pressable>
            ) : null}
            <Badge status={s.status} label={info.label} />
            {wide ? (
              <>
                <Text variant="caption" tone="muted" style={styles.cell}>{when(s.last_contact_at)}</Text>
                <Text variant="caption" style={[styles.cell, isDue(s) && { color: colors.warning, fontWeight: '600' }]}>
                  {s.next_step_at ? day(s.next_step_at) : s.status === 'new' ? 'первый звонок' : ''}
                </Text>
                <Text variant="caption" tone="muted" style={styles.cellSmall}>{s.assignee ?? ''}</Text>
              </>
            ) : null}
          </Pressable>
        );
      })}
      {filtered.length > limit ? <Button title={`Показать ещё (${filtered.length - limit})`} variant="ghost" onPress={() => setLimit((l) => l + 100)} /> : null}
    </View>
  );

  return (
    <AdminShell
      title="Обзвон магазинов"
      actions={
        <View style={adminStyles.row}>
          <Button title="Загрузить из таблицы" variant="secondary" onPress={() => setPanel(panel === 'import' ? null : 'import')} />
          <Button title="+ Магазин" onPress={() => setPanel(panel === 'add' ? null : 'add')} />
        </View>
      }>
      <Text tone="muted" style={{ marginBottom: space.lg }}>
        Все цветочные, которым звоним: статус, история звонков, точки на карте и маршрут обхода. Галочки слева собирают маршрут.
      </Text>
      {error ? <Text tone="danger" style={{ marginBottom: space.lg }}>{error}</Text> : null}

      {panel === 'import' ? <ImportPanel existing={shops ?? []} onDone={() => { setPanel(null); load(); }} /> : null}
      {panel === 'add' ? (
        <AddPanel
          onDone={(row) => {
            setPanel(null);
            setShops((all) => [...(all ?? []), row]);
            setSelectedId(row.id);
          }}
        />
      ) : null}

      <View style={[adminStyles.grid, { marginBottom: space.xl }]}>
        <Stat label="Всего в базе" value={String(counts.total)} />
        <Stat label="Позвонить сегодня" value={String(counts.due)} accent={counts.due > 0} />
        <Stat label="Нужен визит" value={String(counts.visit)} />
        <Stat label="Зарегистрировались" value={String(counts.registered)} />
      </View>

      <View style={{ gap: space.md, marginBottom: space.lg }}>
        <Input placeholder="Название, телефон, адрес или Instagram" value={query} onChangeText={setQuery} />
        <View style={adminStyles.row}>
          <Chip label="Все" selected={status === 'all'} onPress={() => setStatus('all')} />
          <Chip label={`На сегодня (${counts.due})`} selected={status === 'due'} onPress={() => setStatus('due')} />
          {CRM_STATUSES.map((s) => (
            <Chip key={s.key} label={s.label} selected={status === s.key} onPress={() => setStatus(s.key)} />
          ))}
        </View>
        {districts.length ? (
          <View style={adminStyles.row}>
            <Chip label="Все районы" selected={district === 'all'} onPress={() => setDistrict('all')} />
            {districts.map((d) => (
              <Chip key={d} label={d.replace(/ район$/, '')} selected={district === d} onPress={() => setDistrict(d)} />
            ))}
          </View>
        ) : null}
        <Text variant="caption" tone="faint">Показано {filtered.length} из {counts.total}</Text>
      </View>

      {shops === null ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <>
          <View style={[styles.split, !wide && { flexDirection: 'column' }]}>
            <View style={styles.left}>{list}</View>
            <View style={[styles.right, !wide && { width: '100%' }]}>
              <View style={styles.box}>
                <View style={styles.boxHead}>
                  <Text variant="heading">Карта</Text>
                  <Text variant="caption" tone="faint">{points.length} точек, цвет по статусу</Text>
                </View>
                <CrmMap points={points} routeColor={colors.accent} focus={focus} onPick={setSelectedId} />
                <Legend />
                {counts.noCoords > 0 ? <Geocoder shops={shops} onFound={patchLocal} /> : null}
              </View>
              <RoutePanel stops={routeStops} missing={route.length - routeStops.length} onClear={() => setRoute([])} onRemove={toggleRoute} />
            </View>
          </View>
          {selected ? <ShopCard key={selected.id} shop={selected} onChange={(p) => patchLocal(selected.id, p)} onClose={() => setSelectedId(null)} /> : null}
        </>
      )}
    </AdminShell>
  );
}

function Badge({ status, label }: { status: CrmStatus; label: string }) {
  const colors = useColors();
  const c = colors[statusInfo(status).tone];
  return (
    <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, borderWidth: 1, borderColor: c, minWidth: 120, alignItems: 'center' }}>
      <Text variant="caption" style={{ color: c, fontWeight: '600' }} numberOfLines={1}>{label}</Text>
    </View>
  );
}

function Legend() {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
      {CRM_STATUSES.map((s) => (
        <View key={s.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors[s.tone] }} />
          <Text variant="caption" tone="muted">{s.label}</Text>
        </View>
      ))}
    </View>
  );
}

/** Finds coordinates for shops that have an address but no point, one per second (OpenStreetMap limit), and saves them. */
function Geocoder({ shops, onFound }: { shops: CrmShop[]; onFound: (id: string, p: Partial<CrmShop>) => void }) {
  const [state, setState] = useState<{ done: number; total: number; miss: number } | null>(null);
  const stop = useRef(false);
  useEffect(() => () => { stop.current = true; }, []);

  async function run() {
    const todo = shops.filter((s) => s.lat === null && s.address);
    stop.current = false;
    let miss = 0;
    setState({ done: 0, total: todo.length, miss });
    for (let i = 0; i < todo.length && !stop.current; i++) {
      try {
        const p = await geocode(todo[i].address!);
        if (p) {
          await crmUpdate(todo[i].id, p);
          onFound(todo[i].id, p);
        } else miss++;
      } catch {
        miss++;
      }
      setState({ done: i + 1, total: todo.length, miss });
      await new Promise((r) => setTimeout(r, 1100));
    }
  }

  const missing = shops.filter((s) => s.lat === null && s.address).length;
  return (
    <View style={{ gap: space.sm }}>
      {state && state.done < state.total ? (
        <Text variant="caption" tone="muted">
          Ищу адреса на карте: {state.done} из {state.total}. Вкладку не закрывайте.
        </Text>
      ) : (
        <>
          <Text variant="caption" tone="muted">
            {state ? `Готово. Не нашлись на карте: ${state.miss}. Их можно поставить вручную в карточке. ` : ''}Без точки на карте: {missing}.
          </Text>
          <Button title="Найти адреса на карте" variant="secondary" onPress={run} />
        </>
      )}
    </View>
  );
}

function RoutePanel({ stops, missing, onClear, onRemove }: { stops: (CrmShop & { lat: number; lng: number })[]; missing: number; onClear: () => void; onRemove: (id: string) => void }) {
  const styles = useStyles();
  const [mode, setMode] = useState<'walk' | 'car'>('car');
  const [copied, setCopied] = useState(false);
  if (!stops.length && !missing) {
    return (
      <View style={styles.box}>
        <Text variant="heading">Маршрут обхода</Text>
        <Text tone="muted">Отметьте галочками магазины слева, и здесь соберётся маршрут по кратчайшему пути.</Text>
      </View>
    );
  }
  const yandex = stops.length ? yandexRouteUrl(stops, mode) : '';
  return (
    <View style={styles.box}>
      <View style={styles.boxHead}>
        <Text variant="heading">Маршрут: {stops.length}</Text>
        <Pressable onPress={onClear}><Text variant="caption" tone="accent">Очистить</Text></Pressable>
      </View>
      {missing ? <Text variant="caption" tone="danger">Без точки на карте: {missing}. Их нет в маршруте.</Text> : null}
      {stops.map((s, i) => (
        <View key={s.id} style={styles.stop}>
          <View style={styles.stopNum}><Text variant="caption" style={styles.stopNumText}>{i + 1}</Text></View>
          <View style={{ flex: 1 }}>
            <Text variant="label" numberOfLines={1}>{s.name}</Text>
            <Text variant="caption" tone="faint" numberOfLines={1}>{s.address ?? ''}</Text>
          </View>
          <Pressable onPress={() => onRemove(s.id)} hitSlop={8}><Text tone="faint">✕</Text></Pressable>
        </View>
      ))}
      {stops.length ? (
        <>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Chip label="На машине" selected={mode === 'car'} onPress={() => setMode('car')} />
            <Chip label="Пешком" selected={mode === 'walk'} onPress={() => setMode('walk')} />
          </View>
          <Button title="Открыть в Яндекс Картах" onPress={() => Linking.openURL(yandex)} />
          <Button title="Открыть в Google Картах" variant="secondary" onPress={() => Linking.openURL(googleRouteUrl(stops, mode))} />
          <Button
            title={copied ? 'Ссылка скопирована' : 'Скопировать ссылку для курьера/СММщика'}
            variant="ghost"
            onPress={async () => {
              const text = `Маршрут на ${new Date().toLocaleDateString('ru-RU')}:\n${stops.map((s, i) => `${i + 1}. ${s.name}, ${s.address ?? ''}${s.phone ? `, ${s.phone}` : ''}`).join('\n')}\n${yandex}`;
              await Clipboard.setStringAsync(text);
              setCopied(true);
            }}
          />
        </>
      ) : null}
    </View>
  );
}

function ShopCard({ shop, onChange, onClose }: { shop: CrmShop; onChange: (p: Partial<CrmShop>) => void; onClose: () => void }) {
  const styles = useStyles();
  const adminStyles = useAdminStyles();
  const [calls, setCalls] = useState<CrmCall[] | null>(null);
  const [outcome, setOutcome] = useState<CrmOutcome>('callback');
  const [note, setNote] = useState('');
  const [next, setNext] = useState(addDays(1));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [edit, setEdit] = useState({
    contact_person: shop.contact_person ?? '',
    phone: shop.phone ?? '',
    assignee: shop.assignee ?? '',
    next_step: shop.next_step ?? '',
    notes: shop.notes ?? '',
    coords: shop.lat !== null ? `${shop.lat}, ${shop.lng}` : '',
  });
  const [saved, setSaved] = useState(false);
  const [waText, setWaText] = useState(() => readWaText());
  const [waName, setWaName] = useState(() => readStored(WA_NAME_KEY));
  const saveWaText = (v: string) => {
    setWaText(v);
    if (Platform.OS === 'web') localStorage.setItem(WA_TEXT_KEY, v === WA_DEFAULT ? '' : v);
  };
  const saveWaName = (v: string) => {
    setWaName(v);
    if (Platform.OS === 'web') localStorage.setItem(WA_NAME_KEY, v);
  };

  useEffect(() => {
    crmCalls(shop.id).then(setCalls).catch(() => setCalls([]));
  }, [shop.id]);

  async function logCall() {
    setBusy(true);
    setErr(null);
    try {
      const nextAt = CLOSED.includes(outcome as CrmStatus) ? null : next || null;
      await crmLogCall(shop.id, outcome, note, nextAt);
      const now = new Date().toISOString();
      onChange({
        status: outcome === 'note' ? shop.status : (outcome as CrmStatus),
        last_contact_at: now,
        next_step_at: nextAt ?? (CLOSED.includes(outcome as CrmStatus) ? null : shop.next_step_at),
      });
      setNote('');
      setCalls(await crmCalls(shop.id));
    } catch {
      setErr('Не сохранилось. Попробуйте ещё раз.');
    } finally {
      setBusy(false);
    }
  }

  async function saveInfo() {
    setErr(null);
    const m = edit.coords.match(/(-?\d+(?:\.\d+)?)\s*[,; ]\s*(-?\d+(?:\.\d+)?)/);
    const patch: Partial<CrmShop> = {
      contact_person: edit.contact_person.trim() || null,
      phone: edit.phone.trim() || null,
      assignee: edit.assignee.trim() || null,
      next_step: edit.next_step.trim() || null,
      notes: edit.notes.trim() || null,
      ...(m ? { lat: Number(m[1]), lng: Number(m[2]) } : edit.coords.trim() ? {} : { lat: null, lng: null }),
    };
    try {
      await crmUpdate(shop.id, patch);
      onChange(patch);
      setSaved(true);
    } catch {
      setErr('Не сохранилось. Попробуйте ещё раз.');
    }
  }

  const ig = instagramUrl(shop.instagram);
  const wa = waNumber(shop);
  const links: { label: string; url: string }[] = [
    ...(shop.phone ? [{ label: `Позвонить ${shop.phone}`, url: phoneHref(shop.phone) }] : []),
    ...(ig ? [{ label: 'Instagram', url: ig }] : []),
    ...(shop.gis_url ? [{ label: '2ГИС', url: shop.gis_url }] : []),
    ...(shop.telegram ? [{ label: 'Telegram', url: shop.telegram.startsWith('http') ? shop.telegram : `https://t.me/${shop.telegram.replace(/^@/, '')}` }] : []),
  ];
  const facts = [
    shop.kind,
    shop.instagram_followers ? `${shop.instagram_followers.toLocaleString('ru-RU')} подписчиков` : null,
    shop.gis_rating ? `2ГИС ${shop.gis_rating} (${shop.gis_reviews ?? 0} отзывов)` : null,
    shop.price_median ? `букеты от ${shop.price_min ?? '?'} сом, обычно ${shop.price_median} сом` : null,
    shop.hours ? `часы: ${shop.hours}` : null,
  ].filter(Boolean);

  return (
    <View nativeID="crm-card" style={[styles.box, { marginTop: space.xl }]}>
      <View style={styles.boxHead}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text variant="title">{shop.name}</Text>
          <Text tone="muted">{[shop.address, shop.district].filter(Boolean).join(' · ') || 'Адрес не указан'}</Text>
        </View>
        <Badge status={shop.status} label={statusInfo(shop.status).label} />
        <Pressable onPress={onClose} hitSlop={8}><Text tone="faint">Закрыть</Text></Pressable>
      </View>
      {facts.length ? <Text variant="caption" tone="muted">{facts.join(' · ')}</Text> : null}
      {shop.categories ? <Text variant="caption" tone="faint">{shop.categories}</Text> : null}
      {wa ? (
        <View style={adminStyles.row}>
          <Button title="WhatsApp: звонок или чат" onPress={() => Linking.openURL(waChatUrl(wa))} />
          {waText.trim() ? (
            <Button title="WhatsApp с текстом" variant="dark" onPress={() => Linking.openURL(waChatUrl(wa, fillWaText(waText, shop.name, waName)))} />
          ) : null}
          <Text variant="caption" tone="faint" style={{ flexBasis: '100%' }}>
            Откроется чат с магазином, звонок начните кнопкой с трубкой в чате. Сразу позвонить ссылкой WhatsApp не даёт.
          </Text>
        </View>
      ) : null}
      <View style={adminStyles.row}>
        {links.map((l) => (
          <Button key={l.label} title={l.label} variant="secondary" onPress={() => Linking.openURL(l.url)} />
        ))}
      </View>
      {wa ? (
        <Input label="Ваше имя для сообщения" placeholder="Без имени сообщение начнётся с «Я из Flava…»" value={waName} onChangeText={saveWaName} />
      ) : null}
      {wa ? (
        <Input
          label="Текст первого сообщения в WhatsApp (общий для всех; {имя} и {магазин} подставятся сами)"
          placeholder="Здравствуйте! Меня зовут …"
          value={waText}
          onChangeText={saveWaText}
          multiline
        />
      ) : null}

      <View style={styles.inner}>
        <Text variant="heading">Записать звонок</Text>
        <View style={adminStyles.row}>
          {CRM_OUTCOMES.map((o) => (
            <Chip key={o.key} label={o.label} selected={outcome === o.key} onPress={() => setOutcome(o.key)} />
          ))}
        </View>
        {CLOSED.includes(outcome as CrmStatus) ? null : (
          <View style={{ gap: space.sm }}>
            <Text variant="label" tone="muted">Следующий шаг: {day(next) || 'без даты'}</Text>
            <View style={adminStyles.row}>
              {[
                ['Сегодня', today()],
                ['Завтра', addDays(1)],
                ['Через 3 дня', addDays(3)],
                ['Через неделю', addDays(7)],
                ['Без даты', ''],
              ].map(([label, value]) => (
                <Chip key={label} label={label} selected={next === value} onPress={() => setNext(value)} />
              ))}
            </View>
          </View>
        )}
        <Input placeholder="Что сказали (необязательно)" value={note} onChangeText={setNote} multiline />
        <Button title="Сохранить звонок" variant="dark" loading={busy} onPress={logCall} style={{ alignSelf: 'flex-start' }} />
        {err ? <Text tone="danger">{err}</Text> : null}
      </View>

      <View style={[styles.split, { flexWrap: 'wrap' }]}>
        <View style={{ flex: 1, minWidth: 280, gap: space.sm }}>
          <Text variant="heading">История</Text>
          {calls === null ? (
            <ActivityIndicator />
          ) : calls.length === 0 ? (
            <Text tone="muted">Звонков ещё не было.</Text>
          ) : (
            calls.map((c) => (
              <View key={c.id} style={{ flexDirection: 'row', gap: space.md }}>
                <Text variant="caption" tone="faint" style={{ width: 110 }}>{new Date(c.created_at).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</Text>
                <Text style={{ flex: 1 }}>
                  <Text variant="label">{CRM_OUTCOMES.find((o) => o.key === c.outcome)?.label ?? c.outcome}.</Text> {c.note ?? ''}
                  {c.next_step_at ? <Text tone="faint"> Дальше: {day(c.next_step_at)}.</Text> : null}
                </Text>
              </View>
            ))
          )}
        </View>
        <View style={{ flex: 1, minWidth: 280, gap: space.sm }}>
          <Text variant="heading">Данные магазина</Text>
          <Input label="Контакт (имя, должность)" value={edit.contact_person} onChangeText={(v) => { setEdit({ ...edit, contact_person: v }); setSaved(false); }} />
          <Input label="Телефон" value={edit.phone} onChangeText={(v) => { setEdit({ ...edit, phone: v }); setSaved(false); }} />
          <Input label="Кто ведёт" placeholder="Я, СММщик…" value={edit.assignee} onChangeText={(v) => { setEdit({ ...edit, assignee: v }); setSaved(false); }} />
          <Input label="Следующий шаг (что сделать)" value={edit.next_step} onChangeText={(v) => { setEdit({ ...edit, next_step: v }); setSaved(false); }} />
          <Input label="Заметки" value={edit.notes} onChangeText={(v) => { setEdit({ ...edit, notes: v }); setSaved(false); }} multiline />
          <Input
            label="Точка на карте (широта, долгота)"
            hint="Скопируйте координаты из 2ГИС или Google Карт, если адрес не нашёлся сам"
            value={edit.coords}
            onChangeText={(v) => { setEdit({ ...edit, coords: v }); setSaved(false); }}
          />
          <Button title={saved ? 'Сохранено' : 'Сохранить данные'} variant="secondary" onPress={saveInfo} style={{ alignSelf: 'flex-start' }} />
        </View>
      </View>
    </View>
  );
}

function ImportPanel({ existing, onDone }: { existing: CrmShop[]; onDone: () => void }) {
  const styles = useStyles();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const rows = useMemo(() => parseSheet(text), [text]);

  async function run() {
    setBusy(true);
    setMsg(null);
    try {
      const added = await crmImport(rows, existing);
      setMsg(`Добавлено новых: ${added}. Уже были в базе: ${rows.length - added}.`);
      setTimeout(onDone, 1500);
    } catch {
      setMsg('Не получилось загрузить. Проверьте, что скопирована строка заголовков.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.box, { marginBottom: space.xl }]}>
      <Text variant="heading">Загрузить из таблицы магазинов</Text>
      <Text tone="muted">
        Откройте таблицу «Flava — магазины цветов и подарков Бишкека», лист «Магазины», выделите строки вместе с заголовком (или весь лист) и вставьте сюда. Магазины, которые уже есть (то же название и адрес), не задублируются, их статусы не изменятся.
      </Text>
      <Input placeholder="Вставьте строки из таблицы" value={text} onChangeText={setText} multiline style={{ minHeight: 140 }} />
      <Text variant="caption" tone="faint">{text ? `Распознано магазинов: ${rows.length}` : ''}</Text>
      <Button title="Загрузить" disabled={!rows.length} loading={busy} onPress={run} style={{ alignSelf: 'flex-start' }} />
      {msg ? <Text>{msg}</Text> : null}
    </View>
  );
}

function AddPanel({ onDone }: { onDone: (row: CrmShop) => void }) {
  const styles = useStyles();
  const [f, setF] = useState({ name: '', phone: '', address: '', district: '', instagram: '' });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!f.name.trim()) return setErr('Укажите название');
    setBusy(true);
    try {
      const row = await crmAdd({
        name: f.name.trim(),
        phone: f.phone.trim() || null,
        address: f.address.trim() || null,
        district: f.district.trim() || null,
        instagram: f.instagram.trim() || null,
        source: 'вручную',
      });
      onDone(row);
    } catch {
      setErr('Не сохранилось. Возможно, магазин с таким названием и адресом уже есть.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={[styles.box, { marginBottom: space.xl }]}>
      <Text variant="heading">Новый магазин</Text>
      <Input label="Название" value={f.name} onChangeText={(v) => setF({ ...f, name: v })} />
      <Input label="Телефон" value={f.phone} onChangeText={(v) => setF({ ...f, phone: v })} />
      <Input label="Адрес" value={f.address} onChangeText={(v) => setF({ ...f, address: v })} />
      <Input label="Район" value={f.district} onChangeText={(v) => setF({ ...f, district: v })} />
      <Input label="Instagram" value={f.instagram} onChangeText={(v) => setF({ ...f, instagram: v })} />
      {err ? <Text tone="danger">{err}</Text> : null}
      <Button title="Добавить" loading={busy} onPress={save} style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  split: { flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' },
  left: { flex: 1, minWidth: 0, width: '100%' },
  right: { width: 420, gap: space.xl },
  table: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.bg },
  tr: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  cellMain: { flex: 1, minWidth: 0, gap: 2 },
  cell: { width: 100 },
  cellSmall: { width: 70 },
  box: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: space.xl, gap: space.md, backgroundColor: colors.bg },
  boxHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  inner: { backgroundColor: colors.surface, borderRadius: radius.md, padding: space.lg, gap: space.md },
  stop: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md },
  stopNum: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  stopNumText: { color: colors.accentText, fontWeight: '700' },
}));
