import { Pressable, StyleSheet, View } from 'react-native';

import { open2gis } from '@/lib/maps';
import { space } from '@/theme/tokens';

import { Input, Text } from './ui';

/** Exact shop address plus an optional link to the shop's card in 2GIS. */
export function ShopAddressFields({
  address,
  onAddress,
  mapUrl,
  onMapUrl,
}: {
  address: string;
  onAddress: (v: string) => void;
  mapUrl: string;
  onMapUrl: (v: string) => void;
}) {
  return (
    <View style={styles.wrap}>
      <Input
        label="Точный адрес магазина"
        value={address}
        onChangeText={onAddress}
        maxLength={200}
        placeholder="ул. Киевская 95, ТЦ «Весна», 1 этаж"
      />
      <Input
        label="Ссылка на магазин в 2ГИС (необязательно)"
        value={mapUrl}
        onChangeText={onMapUrl}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        maxLength={500}
        placeholder="https://go.2gis.com/…"
        hint="В 2ГИС откройте свой магазин → «Поделиться» → скопируйте ссылку. Без ссылки покупатель увидит поиск по адресу."
      />
      {address.trim() ? (
        <Pressable accessibilityRole="link" onPress={() => open2gis(address, mapUrl)} style={styles.check}>
          <Text variant="label" tone="accent">Проверить в 2ГИС</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  check: { alignSelf: 'flex-start', paddingVertical: space.xs },
});
