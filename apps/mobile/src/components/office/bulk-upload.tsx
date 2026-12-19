import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { Button, Chip, Input, Screen, Text } from '@/components/ui';
import { toMinor } from '@/lib/format';
import { planErrorText } from '@/lib/plans';
import { type MySeller, submitListing } from '@/lib/selling';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

/** Most photos one bulk upload takes at once; the rest go into the next batch. */
const MAX_ROWS = 50;

type Photo = { uri: string; mime?: string };
type Row = {
  key: string;
  photo: Photo | null;
  title: string;
  price: string;
  composition: string;
  state: 'idle' | 'saving' | 'done' | 'error';
  error?: string;
};

let seq = 0;
const newRow = (photo: Photo | null = null): Row => ({ key: `r${++seq}`, photo, title: '', price: '', composition: '', state: 'idle' });

/**
 * «25 белых роз — 3 500» → title and price. The price is the number at the end of the line,
 * the title is everything before it without separators.
 */
export function parseLine(line: string): { title: string; price: string } {
  const m = line.match(/^(.*?)[\s:;,–—-]*(\d[\d\s]*)\s*(сом|с|kgs)?\.?\s*$/i);
  if (!m) return { title: line.trim(), price: '' };
  return { title: m[1].trim().replace(/[\s:;,–—-]+$/, ''), price: m[2].replace(/\s/g, '') };
}

function validate(r: Row): string | null {
  if (!r.photo) return 'Добавьте фото';
  if (r.title.trim().length < 3) return 'Добавьте название';
  const p = Number(r.price.replace(/\s/g, ''));
  if (!p || p < 100) return 'Укажите цену в сомах';
  return null;
}

/**
 * Bulk upload: many products at once, one photo per product. Each product goes to moderation
 * the same way as one added through the single form; more photos can be added later by editing it.
 */
export function BulkUpload({ seller, onCancel, onDone }: { seller: MySeller; onCancel: () => void; onDone: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  const [rows, setRows] = useState<Row[]>([]);
  const [list, setList] = useState('');
  const [pickup, setPickup] = useState(true);
  const [delivery, setDelivery] = useState(false);
  const [deliveryPrice, setDeliveryPrice] = useState('300');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<number | null>(null);

  const patch = (key: string, p: Partial<Row>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const pending = rows.filter((r) => r.state !== 'done');

  async function pickMany() {
    const room = MAX_ROWS - pending.length;
    if (room <= 0) return setError(`За один раз можно загрузить до ${MAX_ROWS} товаров. Сохраните эти и добавьте следующие.`);
    setError(null);
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: room, quality: 0.8 });
    if (r.canceled) return;
    const photos = r.assets.slice(0, room).map((a) => ({ uri: a.uri, mime: a.mimeType }));
    setRows((all) => {
      // Fill rows that are still waiting for a photo (from a pasted list) first.
      const next = [...all];
      for (const ph of photos) {
        const i = next.findIndex((x) => !x.photo && x.state !== 'done');
        if (i >= 0) next[i] = { ...next[i], photo: ph, state: 'idle', error: undefined };
        else next.push(newRow(ph));
      }
      return next;
    });
  }

  async function pickOne(key: string) {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: false, quality: 0.8 });
    if (!r.canceled) patch(key, { photo: { uri: r.assets[0].uri, mime: r.assets[0].mimeType }, state: 'idle', error: undefined });
  }

  /** Puts pasted «название — цена» lines into the rows in order, adding rows when the list is longer. */
  function applyList() {
    const lines = list.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return;
    setError(null);
    setRows((all) => {
      const next = [...all];
      let i = 0;
      for (const line of lines) {
        const { title, price } = parseLine(line);
        while (i < next.length && next[i].state === 'done') i++;
        if (i < next.length) next[i] = { ...next[i], title, price: price || next[i].price, state: 'idle', error: undefined };
        else if (next.filter((x) => x.state !== 'done').length < MAX_ROWS) next.push({ ...newRow(), title, price });
        i++;
      }
      return next;
    });
    setList('');
  }

  async function saveAll() {
    setError(null);
    const todo = rows.filter((r) => r.state !== 'done');
    if (!todo.length) return setError('Добавьте фото товаров');
    if (!pickup && !delivery) return setError('Выберите самовывоз или доставку');
    const invalid = todo.filter((r) => validate(r)).length;
    setRows((all) =>
      all.map((r) => {
        if (r.state === 'done') return r;
        const e = validate(r);
        return e ? { ...r, state: 'error', error: e } : { ...r, state: 'idle', error: undefined };
      }),
    );
    if (invalid) return setError(`Проверьте товары с пометкой: ${invalid}`);

    setBusy(true);
    setProgress({ done: 0, total: todo.length });
    let ok = 0;
    try {
      for (const r of todo) {
        patch(r.key, { state: 'saving' });
        try {
          await submitListing({
            sellerId: seller.id,
            title: r.title.trim(),
            composition: r.composition.trim(),
            description: '',
            priceMinor: toMinor(Number(r.price.replace(/\s/g, ''))),
            oldPriceMinor: null,
            quantity: 1,
            condition: 'new',
            pickup,
            delivery,
            deliveryPriceMinor: toMinor(Number(deliveryPrice) || 0),
            anonymous: false,
            tagIds: [],
            photos: [r.photo!],
            video: null,
          });
          ok++;
          patch(r.key, { state: 'done' });
          setProgress({ done: ok, total: todo.length });
        } catch (e) {
          const planText = planErrorText(e);
          patch(r.key, { state: 'error', error: planText ?? 'Не загрузился. Попробуйте ещё раз.' });
          if (planText) {
            setError(planText);
            break;
          }
        }
      }
    } finally {
      setBusy(false);
    }
    if (ok === todo.length) setSent(ok);
    else if (ok) setError((e) => e ?? `Загружено ${ok} из ${todo.length}. Остальные остались в списке, можно попробовать ещё раз.`);
    else setError((e) => e ?? 'Не получилось загрузить. Проверьте интернет и попробуйте ещё раз.');
  }

  if (sent !== null) {
    return (
      <Screen>
        <EmptyState icon="checkmark-circle" title={`Отправлено на проверку: ${sent}`} text="После проверки модератором товары появятся в ленте. Фото, цветы и описание можно дополнить в каждом товаре." />
        <Button title="К моим букетам" onPress={onDone} />
      </Screen>
    );
  }

  return (
    <Screen scroll>
      <View style={styles.topRow}>
        <Text variant="title">Массовая загрузка</Text>
        <Button title="Отмена" variant="ghost" onPress={onCancel} disabled={busy} />
      </View>
      <Text tone="muted">
        Много товаров сразу: выберите фото всех букетов, по одному фото на товар, и впишите к каждому название и цену. Чтобы добавить один товар с несколькими фото, используйте «Добавить один товар».
      </Text>

      <View style={styles.block}>
        <Button
          title={rows.length ? 'Добавить ещё фото' : 'Выбрать фото товаров'}
          variant={rows.length ? 'secondary' : 'primary'}
          icon={<Ionicons name="images-outline" size={20} color={rows.length ? colors.text : colors.accentText} />}
          onPress={pickMany}
          disabled={busy}
        />
        <Input
          label="Названия и цены списком (необязательно)"
          hint="Каждый товар с новой строки, цена в конце. Строки лягут на товары по порядку."
          value={list}
          onChangeText={setList}
          placeholder={'25 белых роз — 3500\nБукет тюльпанов — 2200'}
          multiline
          editable={!busy}
        />
        {list.trim() ? <Button title="Разложить по товарам" variant="secondary" onPress={applyList} /> : null}
      </View>

      {rows.length ? (
        <View style={styles.list}>
          {rows.map((r, i) => (
            <View key={r.key} style={[styles.row, r.state === 'error' && styles.rowError, r.state === 'done' && styles.rowDone]}>
              <Pressable onPress={() => pickOne(r.key)} disabled={busy || r.state === 'done'} accessibilityLabel={r.photo ? 'Заменить фото' : 'Добавить фото'}>
                {r.photo ? (
                  <Image source={{ uri: r.photo.uri }} style={styles.photo} contentFit="cover" />
                ) : (
                  <View style={[styles.photo, styles.addPhoto]}>
                    <Ionicons name="camera" size={24} color={colors.accent} />
                    <Text variant="caption" tone="muted">Фото</Text>
                  </View>
                )}
              </Pressable>
              <View style={styles.fields}>
                <Text variant="caption" tone="faint">Товар {i + 1}</Text>
                <Input value={r.title} onChangeText={(t) => patch(r.key, { title: t })} placeholder="Название" maxLength={80} editable={!busy && r.state !== 'done'} />
                <View style={styles.two}>
                  <View style={styles.price}>
                    <Input value={r.price} onChangeText={(t) => patch(r.key, { price: t })} placeholder="Цена, сом" keyboardType="number-pad" editable={!busy && r.state !== 'done'} />
                  </View>
                  <View style={styles.flex}>
                    <Input value={r.composition} onChangeText={(t) => patch(r.key, { composition: t })} placeholder="Состав (необязательно)" maxLength={200} editable={!busy && r.state !== 'done'} />
                  </View>
                </View>
                {r.state === 'done' ? <Text variant="caption" tone="accent">Загружен</Text> : null}
                {r.state === 'saving' ? <Text variant="caption" tone="muted">Загружается…</Text> : null}
                {r.error ? <Text variant="caption" tone="danger">{r.error}</Text> : null}
              </View>
              {r.state !== 'done' && !busy ? (
                <Pressable onPress={() => setRows((all) => all.filter((x) => x.key !== r.key))} accessibilityLabel="Убрать товар" hitSlop={8}>
                  <Ionicons name="close" size={20} color={colors.textMuted} />
                </Pressable>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}

      {rows.length ? (
        <View style={styles.block}>
          <Text variant="label" tone="muted">Получение для всех товаров</Text>
          <View style={styles.chips}>
            <Chip label="Самовывоз" selected={pickup} onPress={() => setPickup(!pickup)} />
            <Chip label="Доставка" selected={delivery} onPress={() => setDelivery(!delivery)} />
          </View>
          {delivery ? <Input label="Стоимость доставки, сом" value={deliveryPrice} onChangeText={setDeliveryPrice} keyboardType="number-pad" /> : null}
          {progress && busy ? <Text tone="muted">Загружено {progress.done} из {progress.total}</Text> : null}
          {error ? <Text tone="danger">{error}</Text> : null}
          <Button title={`Отправить на проверку: ${pending.length}`} onPress={saveAll} loading={busy} disabled={!pending.length} />
        </View>
      ) : error ? (
        <Text tone="danger" style={styles.block}>{error}</Text>
      ) : null}
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.sm },
  block: { gap: space.md, marginTop: space.lg },
  list: { gap: space.sm, marginTop: space.lg },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: 'transparent' },
  rowError: { borderColor: colors.danger },
  rowDone: { opacity: 0.6 },
  photo: { width: 72, height: 90, borderRadius: radius.md, backgroundColor: colors.surfaceRaised },
  addPhoto: { alignItems: 'center', justifyContent: 'center', gap: 2, borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed' },
  fields: { flex: 1, gap: space.xs },
  two: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  price: { width: 120 },
  flex: { flex: 1, minWidth: 160 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
}));
