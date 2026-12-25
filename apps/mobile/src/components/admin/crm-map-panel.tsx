import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { CrmMap, type CrmMapPoint } from '@/components/admin/crm-map';
import { Button, Chip, Text } from '@/components/ui';
import { CRM_STATUSES, type CrmShop, crmUpdate, geocode, googleRouteUrl, orderRoute, statusInfo, yandexRouteUrl } from '@/lib/crm';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

/** Map of the shops coloured by stage and the walking route; a tap on a point adds the shop to the route or removes it. */
export function CrmMapPanel({ shops, onChange }: { shops: CrmShop[]; onChange: (id: string, p: Partial<CrmShop>) => void }) {
  const styles = useStyles();
  const colors = useColors();
  const [route, setRoute] = useState<string[]>([]);
  const toggle = (id: string) => setRoute((r) => (r.includes(id) ? r.filter((x) => x !== id) : [...r, id]));

  const stops = useMemo(() => {
    const byId = new Map(shops.map((s) => [s.id, s]));
    return orderRoute(route.map((id) => byId.get(id)).filter((s): s is CrmShop & { lat: number; lng: number } => !!s && s.lat !== null && s.lng !== null));
  }, [route, shops]);

  const points: CrmMapPoint[] = useMemo(() => {
    const order = new Map(stops.map((s, i) => [s.id, i + 1]));
    return shops
      .filter((s) => s.lat !== null && s.lng !== null)
      .map((s) => ({ id: s.id, lat: s.lat!, lng: s.lng!, color: colors[statusInfo(s.status).tone], label: `${s.name} · ${statusInfo(s.status).label}`, order: order.get(s.id) }));
  }, [shops, stops, colors]);

  return (
    <View style={{ gap: space.xl }}>
      <View style={styles.box}>
        <Text variant="caption" tone="faint">{points.length} точек, цвет по стадии</Text>
        <CrmMap points={points} routeColor={colors.accent} onPick={toggle} />
        <Legend />
        {shops.some((s) => s.lat === null && s.address) ? <Geocoder shops={shops} onFound={onChange} /> : null}
      </View>
      <RoutePanel stops={stops} missing={route.length - stops.length} onClear={() => setRoute([])} onRemove={toggle} />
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
        <Text tone="muted">Нажимайте на точки на карте, и здесь соберётся маршрут по кратчайшему пути.</Text>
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

const useStyles = makeStyles((colors) => ({
  box: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: space.xl, gap: space.md, backgroundColor: colors.bg },
  boxHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  stop: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md },
  stopNum: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  stopNumText: { color: colors.accentText, fontWeight: '700' },
}));
