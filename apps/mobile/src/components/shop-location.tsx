import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { track } from '@/lib/analytics';
import { open2gis, twoGisLink } from '@/lib/maps';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

import { Text } from './ui';
import { useT } from '@/lib/i18n';

/** Shop address with a button that opens the place in 2GIS. `onPaper` is for the light listing sheet. */
export function ShopLocation({
  address,
  mapUrl,
  source,
  onPaper,
}: {
  address: string | null | undefined;
  mapUrl?: string | null;
  source: string;
  onPaper?: boolean;
}) {
  const styles = useStyles();
  const colors = useColors();
  const t = useT();
  const link = twoGisLink(address, mapUrl);
  if (!address?.trim() && !link) return null;
  return (
    <View style={[styles.box, onPaper && styles.boxPaper]}>
      <Ionicons name="location-outline" size={18} color={onPaper ? colors.paperMuted : colors.textMuted} />
      <View style={styles.text}>
        {address?.trim() ? <Text tone={onPaper ? 'dark' : 'default'}>{address.trim()}</Text> : null}
        {link ? (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={t('Открыть адрес в 2ГИС')}
            onPress={() => {
              track('map_opened', { source, own_link: !!mapUrl });
              open2gis(address, mapUrl);
            }}
            style={styles.button}>
            <Ionicons name="navigate" size={14} color={colors.accentText} />
            <Text variant="label" style={styles.buttonText}>{t('Открыть в 2ГИС')}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  box: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  boxPaper: {},
  text: { flex: 1, gap: space.sm },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    alignSelf: 'flex-start',
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: 6,
  },
  buttonText: { color: colors.accentText },
}));
