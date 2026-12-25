import { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';

import { CrmMapPanel } from '@/components/admin/crm-map-panel';
import { AdminShell } from '@/components/admin/shell';
import { Text } from '@/components/ui';
import { type CrmShop, crmShops } from '@/lib/crm';

/** Map and route of the shops we call. Taken out of «Обзвон» on 2026-12-25 and not in the menu: opens by its address. */
export default function AdminCrmMap() {
  const [shops, setShops] = useState<CrmShop[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    crmShops().then(setShops).catch(() => setFailed(true));
  }, []);
  return (
    <AdminShell title="Карта магазинов">
      {failed ? (
        <Text tone="danger">Не получилось загрузить магазины.</Text>
      ) : shops ? (
        <CrmMapPanel shops={shops} onChange={(id, p) => setShops((all) => all?.map((s) => (s.id === id ? { ...s, ...p } : s)) ?? null)} />
      ) : (
        <ActivityIndicator />
      )}
    </AdminShell>
  );
}
