import { Ionicons } from '@expo/vector-icons';
import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, useWindowDimensions, View } from 'react-native';

import { AdminShell, useAdminStyles } from '@/components/admin/shell';
import { Button, Chip, Input, Text } from '@/components/ui';
import {
  CRM_STATUSES,
  type CrmCall,
  type CrmShop,
  type CrmStatus,
  crmAdd,
  crmCalls,
  crmImport,
  crmLogCall,
  crmShops,
  crmUpdate,
  outcomeLabel,
  parseSheet,
  phoneHref,
  statusInfo,
  toWa,
  waChatUrl,
  waNumber,
} from '@/lib/crm';
import { instagramUrl } from '@/lib/shop';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

const WIDE = 1000;
const CLOSED: CrmStatus[] = ['registered', 'refused'];

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => iso(new Date());
const addDays = (n: number) => iso(new Date(Date.now() + n * 86400000));

function when(ts: string | null) {
  if (!ts) return '';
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

const WA_NAME_KEY = 'flava.crm.waName';
/** Two message templates, shared by all shops and kept in this browser: to the shop and to its manager. */
const TEMPLATES = {
  shop: {
    key: 'flava.crm.waText',
    text: 'Саламатсызбы! Меня зовут {имя}, я из Flava, это приложение с цветами в Бишкеке. Хочу предложить вашему магазину сотрудничество. Подскажите, пожалуйста, с кем это можно обсудить? Сейчас вам наберу.',
  },
  lpr: {
    key: 'flava.crm.waTextLpr',
    text: 'Саламатсызбы! Меня зовут {имя}, я из Flava, это приложение с цветами в Бишкеке. Ваш контакт мне дали в магазине «{магазин}». Хочу предложить сотрудничество: размещение ваших букетов в приложении бесплатное до 8 марта. Когда вам удобно обсудить?',
  },
} as const;
type Template = keyof typeof TEMPLATES;
const readStored = (key: string) => (Platform.OS === 'web' ? localStorage.getItem(key) || '' : '');
const store = (key: string, v: string) => {
  if (Platform.OS === 'web') localStorage.setItem(key, v);
};
/** The owner's own text wins; an empty field falls back to the default. */
const readTemplate = (t: Template) => readStored(TEMPLATES[t].key) || TEMPLATES[t].text;
/** Fills {магазин} and {имя}. Without a name «Меня зовут {имя}, я» turns into «Я», so «[имя]» never goes out. */
function fillWaText(text: string, shop: string, name: string) {
  const n = name.trim();
  const t = n ? text.replace(/\{имя\}/g, n) : text.replace(/Меня зовут \{имя\},?\s*я/g, 'Я').replace(/\s*\{имя\}/g, '');
  return t.replace(/\{магазин\}/g, shop).trim();
}

const isClosed = (s: CrmShop) => CLOSED.includes(s.status);
const isDue = (s: CrmShop) => !!s.next_step_at && s.next_step_at <= today() && !isClosed(s);
const hasNumber = (s: CrmShop) => !!(waNumber(s) || s.phone || s.contact_phone);
/** Due today first, then open shops we can write to, then those without a number, closed ones last. */
const rank = (s: CrmShop) => (isDue(s) ? 0 : isClosed(s) ? 3 : hasNumber(s) ? 1 : 2);

type Filter = CrmStatus | 'all' | 'due';
/** What is typed for a shop but not saved yet: survives opening another row. */
type Draft = { stage: CrmStatus | null; next: string; note: string; f: Record<(typeof FIELDS)[number], string> };
const FIELDS = ['contact_person', 'contact_phone', 'phone', 'whatsapp', 'next_step', 'notes'] as const;
const emptyDraft = (s: CrmShop): Draft => ({
  stage: null,
  next: s.next_step_at ?? '',
  note: '',
  f: Object.fromEntries(FIELDS.map((k) => [k, s[k] ?? ''])) as Draft['f'],
});
type Saved = { id: string; name: string; label: string };

export default function AdminCrm() {
  const colors = useColors();
  const styles = useStyles();
  const adminStyles = useAdminStyles();
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;

  const [shops, setShops] = useState<CrmShop[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<Filter>('all');
  const [district, setDistrict] = useState<string>('all');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [withNumber, setWithNumber] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [panel, setPanel] = useState<'import' | 'add' | null>(null);
  const [limit, setLimit] = useState(60);
  const openRef = useRef<ComponentRef<typeof View>>(null);

  const load = useCallback(() => {
    crmShops()
      .then((rows) => {
        setShops(rows);
        setError(null);
      })
      .catch(() => {
        setShops([]);
        setError('Не получилось загрузить список. Обновите страницу.');
      });
  }, []);
  useEffect(load, [load]);

  const districts = useMemo(() => [...new Set((shops ?? []).map((s) => s.district).filter(Boolean) as string[])].sort(), [shops]);

  // Everything but the stage: the numbers on the stage buttons count the same shops the list will show.
  const pool = useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    return (shops ?? [])
      .filter((s) => (district === 'all' || s.district === district) && (!withNumber || hasNumber(s)))
      .filter((s) => {
        if (!q) return true;
        const hay = `${s.name} ${s.address ?? ''} ${s.instagram ?? ''} ${s.contact_person ?? ''}`.toLowerCase();
        return hay.includes(q) || (digits.length >= 3 && `${s.phone ?? ''} ${s.whatsapp ?? ''} ${s.contact_phone ?? ''}`.replace(/[^\d ]/g, '').includes(digits));
      })
      .sort((a, b) => rank(a) - rank(b) || (b.instagram_followers ?? 0) - (a.instagram_followers ?? 0));
  }, [shops, query, district, withNumber]);

  const filtered = useMemo(() => pool.filter((s) => (status === 'all' ? true : status === 'due' ? isDue(s) : s.status === status)), [pool, status]);
  const count = (key: CrmStatus) => pool.filter((s) => s.status === key).length;
  const due = pool.filter(isDue).length;

  // Rows above may fold or move when another shop opens: keep the open one on screen without jumping.
  useEffect(() => {
    if (!openId || Platform.OS !== 'web') return;
    const t = setTimeout(() => (openRef.current as unknown as HTMLElement | null)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 60);
    return () => clearTimeout(t);
  }, [openId]);

  const toggle = (id: string) => setOpenId((o) => (o === id ? null : id));
  /** The next shop is taken from the list as it stands before the saved one moves. */
  function goNext(id: string) {
    const i = filtered.findIndex((s) => s.id === id);
    const next = filtered[i + 1];
    if (i + 1 >= limit) setLimit((l) => l + 60);
    setOpenId(next?.id ?? null);
  }
  function dropDraft(id: string) {
    setDrafts((all) => {
      const { [id]: _, ...rest } = all;
      return rest;
    });
  }
  function onSaved(shop: CrmShop, patch: Partial<CrmShop>, next: boolean) {
    dropDraft(shop.id);
    if (next) goNext(shop.id);
    else setOpenId(null);
    setSaved({ id: shop.id, name: shop.name, label: statusInfo(patch.status ?? shop.status).label });
    setShops((all) => all?.map((s) => (s.id === shop.id ? { ...s, ...patch } : s)) ?? null);
  }
  /** Opens a shop that the current filter may have hidden. */
  function reopen(id: string) {
    setQuery('');
    setDistrict('all');
    setWithNumber(false);
    setStatus(shops?.find((s) => s.id === id)?.status ?? 'all');
    setLimit(10000);
    setOpenId(id);
  }

  const stageChips = CRM_STATUSES.filter((s) => !s.old || (shops ?? []).some((x) => x.status === s.key));

  /** What is chosen in the folded filters, shown on their button. */
  const picked = [status === 'all' || status === 'due' ? '' : statusInfo(status).label, district === 'all' ? '' : district.replace(/ район$/, '')].filter(Boolean).join(', ');

  return (
    <AdminShell
      title="Обзвон магазинов"
      actions={
        <View style={adminStyles.row}>
          <Button title="Загрузить из таблицы" variant="secondary" onPress={() => setPanel(panel === 'import' ? null : 'import')} />
          <Button title="+ Магазин" onPress={() => setPanel(panel === 'add' ? null : 'add')} />
        </View>
      }>
      {error ? <Text tone="danger" style={{ marginBottom: space.lg }}>{error}</Text> : null}

      {panel === 'import' ? <ImportPanel existing={shops ?? []} onDone={() => { setPanel(null); load(); }} /> : null}
      {panel === 'add' ? (
        <AddPanel
          onDone={(row) => {
            setPanel(null);
            setShops((all) => [...(all ?? []), row]);
            setLimit(10000);
            setStatus('all');
            setOpenId(row.id);
          }}
        />
      ) : null}

      <View style={{ gap: space.md, marginBottom: space.lg }}>
        <View style={styles.chips}>
          <View style={{ flexGrow: 1, flexBasis: 280 }}>
            <Input placeholder="Название, телефон, адрес или Instagram" value={query} onChangeText={setQuery} />
          </View>
          <Chip style={styles.chip} label={`Связаться сегодня ${due}`} selected={status === 'due'} onPress={() => setStatus(status === 'due' ? 'all' : 'due')} />
          <Chip style={styles.chip} label="Только с номером" selected={withNumber} onPress={() => setWithNumber(!withNumber)} />
          <Chip style={styles.chip} label={picked ? `Фильтры: ${picked}` : 'Фильтры'} selected={!!picked} accessibilityState={{ expanded: filtersOpen }} onPress={() => setFiltersOpen(!filtersOpen)} />
          {picked ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => {
                if (status !== 'due') setStatus('all');
                setDistrict('all');
              }}>
              <Text variant="label" tone="muted">Сбросить</Text>
            </Pressable>
          ) : null}
        </View>
        {filtersOpen ? (
          <>
            <View style={styles.chips}>
              <Chip style={styles.chip} label={`Все ${pool.length}`} selected={status === 'all'} onPress={() => setStatus('all')} />
              {stageChips.map((s) => (
                <Chip key={s.key} style={styles.chip} label={`${s.label} ${count(s.key)}`} selected={status === s.key} onPress={() => setStatus(s.key)} />
              ))}
            </View>
            <View style={styles.chips}>
              {districts.map((d) => (
                <Chip key={d} style={styles.chip} label={d.replace(/ район$/, '')} selected={district === d} onPress={() => setDistrict(district === d ? 'all' : d)} />
              ))}
            </View>
          </>
        ) : null}
      </View>

      {shops === null ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <View style={styles.table}>
          {wide ? (
            <View style={[styles.tr, styles.th]}>
              <Text variant="caption" tone="faint" style={styles.cellMain}>Магазин</Text>
              <Text variant="caption" tone="faint" style={styles.cellPhone}>Телефон</Text>
              <Text variant="caption" tone="faint" style={styles.cellStage}>Стадия</Text>
              <Text variant="caption" tone="faint" style={styles.cell}>Был контакт</Text>
              <Text variant="caption" tone="faint" style={styles.cell}>Вернуться</Text>
              <View style={styles.cellIcons} />
            </View>
          ) : null}
          {filtered.length === 0 ? (
            <Text tone="muted" style={{ padding: space.lg }}>
              {shops.length ? 'Здесь пока никого нет.' : 'Список пуст. Загрузите магазины из таблицы или добавьте вручную.'}
            </Text>
          ) : null}
          {filtered.slice(0, limit).map((s) => {
            const active = s.id === openId;
            return (
              <View key={s.id} ref={active ? openRef : undefined} style={active && styles.openRow}>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: active }} onPress={() => toggle(s.id)} style={[styles.tr, active && styles.trOpen]}>
                  <View style={styles.cellMain}>
                    <Text variant="label" numberOfLines={1}>{s.name}</Text>
                    <Text variant="caption" tone="faint" numberOfLines={1}>
                      {[s.address?.replace(/, Бишкек$/, ''), s.district?.replace(/ район$/, '')].filter(Boolean).join(' · ') || 'адреса нет'}
                    </Text>
                  </View>
                  {wide ? <Text variant="caption" tone={hasNumber(s) ? 'muted' : 'faint'} style={styles.cellPhone} numberOfLines={1}>{s.phone ?? (waNumber(s) ? `+${waNumber(s)}` : 'номера нет')}</Text> : null}
                  <View style={wide ? styles.cellStage : undefined}>
                    <Badge status={s.status} />
                    {drafts[s.id] && !active ? <Text variant="caption" style={{ color: colors.warning }}>не сохранено</Text> : null}
                  </View>
                  {wide ? (
                    <>
                      <Text variant="caption" tone="muted" style={styles.cell}>{when(s.last_contact_at)}</Text>
                      <Text variant="caption" style={[styles.cell, isDue(s) && { color: colors.warning, fontWeight: '600' }]}>{isClosed(s) ? '' : day(s.next_step_at)}</Text>
                    </>
                  ) : null}
                  <View style={styles.cellIcons}>
                    <Ionicons name={active ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textFaint} />
                  </View>
                </Pressable>
                {active ? (
                  <ShopPanel
                    shop={s}
                    draft={drafts[s.id] ?? emptyDraft(s)}
                    onDraft={(change) => setDrafts((all) => ({ ...all, [s.id]: { ...(all[s.id] ?? emptyDraft(s)), ...change } }))}
                    onSaved={(p, next) => onSaved(s, p, next)}
                    onSkip={() => {
                      dropDraft(s.id);
                      goNext(s.id);
                    }}
                    saved={saved}
                    onReopen={reopen}
                  />
                ) : null}
              </View>
            );
          })}
          {filtered.length > limit ? <Button title={`Показать ещё (${filtered.length - limit})`} variant="ghost" onPress={() => setLimit((l) => l + 100)} /> : null}
        </View>
      )}
    </AdminShell>
  );
}

function Badge({ status }: { status: CrmStatus }) {
  const colors = useColors();
  const info = statusInfo(status);
  const c = colors[info.tone];
  return (
    <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, borderWidth: 1, borderColor: c, alignSelf: 'flex-start' }}>
      <Text variant="caption" style={{ color: c, fontWeight: '600' }} numberOfLines={1}>{info.label}</Text>
    </View>
  );
}

const DATES: [string, () => string][] = [
  ['Сегодня', today],
  ['Завтра', () => addDays(1)],
  ['Через 3 дня', () => addDays(3)],
  ['Через неделю', () => addDays(7)],
  ['Без даты', () => ''],
];

/** Everything for one shop, right under its row: write, mark the stage, save once and go to the next. */
function ShopPanel({
  shop,
  draft,
  onDraft,
  onSaved,
  onSkip,
  saved,
  onReopen,
}: {
  shop: CrmShop;
  draft: Draft;
  onDraft: (change: Partial<Draft>) => void;
  onSaved: (p: Partial<CrmShop>, next: boolean) => void;
  onSkip: () => void;
  saved: Saved | null;
  onReopen: (id: string) => void;
}) {
  const { stage, next, note, f } = draft;
  const styles = useStyles();
  const [calls, setCalls] = useState<CrmCall[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [details, setDetails] = useState(false);
  const set = (k: keyof Draft['f']) => (v: string) => onDraft({ f: { ...f, [k]: v } });

  useEffect(() => {
    crmCalls(shop.id).then(setCalls).catch(() => setCalls([]));
  }, [shop.id]);

  const current = stage ?? shop.status;
  const closed = CLOSED.includes(current);
  function pick(s: CrmStatus) {
    const days = statusInfo(s).days;
    onDraft({ stage: s, next: days === null ? '' : addDays(days) });
  }

  const wa = toWa(f.whatsapp.trim() || f.phone);
  const lprWa = toWa(f.contact_phone);
  const lprStage = current === 'lpr_contact' || current === 'lpr_sent' || current === 'lpr_replied';
  const [template, setTemplate] = useState<Template>(lprWa ? 'lpr' : 'shop');
  const [texts, setTexts] = useState(() => ({ shop: readTemplate('shop'), lpr: readTemplate('lpr') }));
  const [name, setName] = useState(() => readStored(WA_NAME_KEY));
  const editText = (v: string) => {
    setTexts((t) => ({ ...t, [template]: v }));
    store(TEMPLATES[template].key, v === TEMPLATES[template].text ? '' : v);
  };
  const target = template === 'lpr' ? lprWa : wa;
  function write(withText: boolean) {
    if (!target) return;
    Linking.openURL(waChatUrl(target, withText ? fillWaText(texts[template], shop.name, name) : undefined));
    // Offer the obvious stage; it is saved only with the button.
    if (template === 'lpr' && current !== 'lpr_replied' && !closed) pick('lpr_sent');
    else if (template === 'shop' && current === 'new') pick('messaged');
  }

  const patch: Partial<CrmShop> = {};
  for (const k of FIELDS) {
    const v = f[k].trim() || null;
    if (v !== shop[k]) patch[k] = v;
  }
  const nextAt = closed ? null : next || null;
  if (nextAt !== shop.next_step_at) patch.next_step_at = nextAt;
  const logs = !!stage || !!note.trim();
  const dirty = logs || Object.keys(patch).length > 0;

  async function save(goNext: boolean) {
    setBusy(true);
    setErr(null);
    try {
      // Fields first: the call trigger keeps the date we have just written when the call has none.
      if (Object.keys(patch).length) await crmUpdate(shop.id, patch);
      if (logs) await crmLogCall(shop.id, stage && stage !== 'new' ? stage : 'note', note, nextAt);
      onSaved({ ...patch, ...(stage ? { status: stage } : {}), ...(logs ? { last_contact_at: new Date().toISOString() } : {}) }, goNext);
    } catch {
      setErr('Не сохранилось. Проверьте интернет и нажмите ещё раз.');
      setBusy(false);
    }
  }

  const ig = instagramUrl(shop.instagram);
  const links: { label: string; url: string }[] = [
    ...(f.phone.trim() ? [{ label: `Позвонить ${f.phone.trim()}`, url: phoneHref(f.phone) }] : []),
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
  const last = calls?.[0];

  return (
    <View style={styles.panel}>
      {facts.length ? <Text variant="caption" tone="muted">{facts.join(' · ')}</Text> : null}
      {last ? (
        <Text variant="caption" tone="muted">
          Последнее: {when(last.created_at)}, {outcomeLabel(last.outcome).toLowerCase()}{last.note ? `. ${last.note}` : ''}
        </Text>
      ) : null}

      <View style={styles.cols}>
        <View style={styles.col}>
          <Text variant="label">1. Написать или позвонить</Text>
          <View style={styles.chips}>
            <Chip style={styles.chip} label="Магазину" selected={template === 'shop'} onPress={() => setTemplate('shop')} />
            <Chip style={styles.chip} label="Руководству" selected={template === 'lpr'} onPress={() => setTemplate('lpr')} />
          </View>
          {template === 'lpr' || lprStage ? (
            <View style={styles.chips}>
              <View style={styles.half}>
                <Input style={styles.input} placeholder="Номер руководства" value={f.contact_phone} onChangeText={set('contact_phone')} keyboardType="phone-pad" />
              </View>
              <View style={styles.half}>
                <Input style={styles.input} placeholder="Имя, должность" value={f.contact_person} onChangeText={set('contact_person')} />
              </View>
            </View>
          ) : null}
          <Input
            accessibilityLabel="Текст сообщения"
            value={texts[template]}
            onChangeText={editText}
            multiline
            style={styles.message}
          />
          <View style={styles.nameRow}>
            <Text variant="caption" tone="faint" style={{ flex: 1 }}>Текст сохраняется сам и общий для всех. {'{имя}'} и {'{магазин}'} подставятся.</Text>
            <View style={{ width: 150 }}>
              <Input style={styles.input} placeholder="Ваше имя" value={name} onChangeText={(v) => { setName(v); store(WA_NAME_KEY, v); }} />
            </View>
          </View>
          {target ? (
            <View style={styles.chips}>
              <Button style={styles.btn} title="WhatsApp с текстом" icon={<Ionicons name="logo-whatsapp" size={18} color="#FFFFFF" />} variant="dark" onPress={() => write(true)} />
              <Button style={styles.btn} title="Без текста" variant="secondary" onPress={() => write(false)} />
            </View>
          ) : (
            <Text tone="muted">{template === 'lpr' ? 'Впишите номер руководства, и появится кнопка WhatsApp.' : 'Номера магазина нет. Напишите в Instagram или впишите номер в «Данные магазина».'}</Text>
          )}
          <View style={styles.chips}>
            {links.map((l) => (
              <Chip key={l.label} style={[styles.chip, styles.onPanel]} label={l.label} onPress={() => Linking.openURL(l.url)} />
            ))}
          </View>
        </View>

        <View style={styles.col}>
          <Text variant="label">2. На какой стадии</Text>
          <View style={styles.chips}>
            {CRM_STATUSES.filter((s) => s.key !== 'new' && (!s.old || s.key === shop.status)).map((s) => (
              <Chip key={s.key} style={[styles.chip, current !== s.key && styles.onPanel]} label={s.label} selected={current === s.key} onPress={() => pick(s.key)} />
            ))}
          </View>
          {closed ? null : (
            <>
              <Text variant="label">Когда вернуться{next ? `: ${day(next)}` : ''}</Text>
              <View style={styles.chips}>
                {DATES.map(([label, value]) => (
                  <Chip key={label} style={[styles.chip, next !== value() && styles.onPanel]} label={label} selected={next === value()} onPress={() => onDraft({ next: value() })} />
                ))}
              </View>
            </>
          )}
          <Input placeholder={current === 'refused' ? 'Почему отказались (необязательно)' : 'Что сказали (необязательно)'} value={note} onChangeText={(v) => onDraft({ note: v })} multiline style={styles.note} />
          <View style={styles.chips}>
            <Button style={styles.btn} title="Сохранить и следующий" loading={busy} disabled={!dirty} onPress={() => save(true)} />
            <Button style={styles.btn} title="Сохранить" variant="secondary" disabled={!dirty || busy} onPress={() => save(false)} />
            <Button style={styles.btn} title="Пропустить" variant="ghost" disabled={busy} onPress={onSkip} />
          </View>
          {err ? <Text tone="danger">{err}</Text> : null}
          {saved && saved.id !== shop.id ? (
            <Pressable accessibilityRole="button" onPress={() => onReopen(saved.id)}>
              <Text variant="caption" tone="muted">Сохранено: {saved.name}, {saved.label.toLowerCase()}. <Text variant="caption" tone="accent">Исправить</Text></Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <Pressable accessibilityRole="button" accessibilityState={{ expanded: details }} onPress={() => setDetails(!details)} hitSlop={8}>
        <Text variant="label" tone="muted">{details ? 'Скрыть историю и данные' : `История${calls?.length ? ` (${calls.length})` : ''}, заметки и данные магазина`}</Text>
      </Pressable>
      {details ? (
        <View style={styles.cols}>
          <View style={styles.col}>
            {calls === null ? (
              <ActivityIndicator />
            ) : calls.length === 0 ? (
              <Text tone="muted">Контактов ещё не было.</Text>
            ) : (
              calls.map((c) => (
                <View key={c.id} style={{ flexDirection: 'row', gap: space.md }}>
                  <Text variant="caption" tone="faint" style={{ width: 110 }}>{new Date(c.created_at).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</Text>
                  <Text style={{ flex: 1 }}>
                    <Text variant="label">{outcomeLabel(c.outcome)}.</Text> {c.note ?? ''}
                    {c.next_step_at ? <Text tone="faint"> Вернуться: {day(c.next_step_at)}.</Text> : null}
                  </Text>
                </View>
              ))
            )}
            {shop.categories ? <Text variant="caption" tone="faint">{shop.categories}</Text> : null}
          </View>
          <View style={styles.col}>
            <Input style={styles.input} label="Телефон магазина" value={f.phone} onChangeText={set('phone')} />
            <Input style={styles.input} label="WhatsApp, если другой номер" value={f.whatsapp} onChangeText={set('whatsapp')} />
            <Input style={styles.input} label="Что сделать дальше" value={f.next_step} onChangeText={set('next_step')} />
            <Input label="Заметки" value={f.notes} onChangeText={set('notes')} multiline style={styles.note} />
            <Text variant="caption" tone="faint">Сохраняются той же кнопкой «Сохранить».</Text>
          </View>
        </View>
      ) : null}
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  chip: { paddingVertical: 8, paddingHorizontal: 14 },
  onPanel: { backgroundColor: colors.bg },
  table: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.bg },
  th: { paddingVertical: space.sm },
  tr: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
  trOpen: { borderBottomWidth: 0 },
  openRow: { backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  cellMain: { flex: 1, minWidth: 0, gap: 2 },
  cellPhone: { width: 140 },
  cellStage: { width: 200 },
  cell: { width: 110 },
  cellIcons: { width: 20, alignItems: 'flex-end' },
  panel: { paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md },
  cols: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xl, alignItems: 'flex-start' },
  col: { flexGrow: 1, flexShrink: 1, flexBasis: 320, minWidth: 0, gap: space.md },
  half: { flexGrow: 1, flexBasis: 140 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  input: { minHeight: 42, backgroundColor: colors.bg, fontSize: 15 },
  message: { minHeight: 120, backgroundColor: colors.bg, fontSize: 15 },
  note: { minHeight: 64, backgroundColor: colors.bg, fontSize: 15 },
  btn: { minHeight: 46 },
  box: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: space.xl, gap: space.md, backgroundColor: colors.bg },
}));
