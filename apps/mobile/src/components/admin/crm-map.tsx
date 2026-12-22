import { View } from 'react-native';

import { Text } from '@/components/ui';
import { space } from '@/theme/tokens';

export type CrmMapPoint = { id: string; lat: number; lng: number; color: string; label: string; order?: number; focus?: boolean };

/** The map is drawn only in the web admin (crm-map.web.tsx). In the app the list and 2GIS links are enough. */
export function CrmMap(_: { points: CrmMapPoint[]; routeColor: string; focus?: { lat: number; lng: number } | null; onPick: (id: string) => void; height?: number }) {
  return (
    <View style={{ padding: space.lg }}>
      <Text tone="muted">Карта открывается в админке на компьютере: app.flava.world/admin/crm</Text>
    </View>
  );
}
