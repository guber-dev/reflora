import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import { Button, Text } from '@/components/ui';
import { openContact, telegramUrl, whatsappUrl } from '@/lib/contact';
import { track } from '@/lib/analytics';
import { radius, space } from '@/theme/tokens';
import { makeStyles } from '@/theme/theme';
import { useT } from '@/lib/i18n';

/** "Write to the seller" block: WhatsApp and/or Telegram, whichever the seller has set. */
export function SellerContact({
  whatsapp,
  telegram,
  message,
  orderNumber,
}: {
  whatsapp: string | null | undefined;
  telegram: string | null | undefined;
  message: string;
  orderNumber?: number;
}) {
  const styles = useStyles();
  const t = useT();
  const wa = whatsappUrl(whatsapp, message);
  const tg = telegramUrl(telegram);
  if (!wa && !tg) return null;

  return (
    <View style={styles.box}>
      <Text variant="heading">{t('Связаться с продавцом')}</Text>
      <Text variant="caption" tone="muted">{t('Уточните время, адрес или детали букета напрямую.')}</Text>
      <View style={styles.row}>
        {wa ? (
          <Button
            title="WhatsApp"
            variant="secondary"
            style={styles.btn}
            icon={<Ionicons name="logo-whatsapp" size={20} color="#25D366" />}
            onPress={() => {
              track('seller_contact', { channel: 'whatsapp', order_number: orderNumber ?? null });
              openContact(wa);
            }}
          />
        ) : null}
        {tg ? (
          <Button
            title="Telegram"
            variant="secondary"
            style={styles.btn}
            icon={<Ionicons name="paper-plane" size={18} color="#29A9EB" />}
            onPress={() => {
              track('seller_contact', { channel: 'telegram', order_number: orderNumber ?? null });
              openContact(tg);
            }}
          />
        ) : null}
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  box: { marginTop: space.xl, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, gap: space.sm },
  row: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
  btn: { flex: 1, paddingHorizontal: space.md },
}));
