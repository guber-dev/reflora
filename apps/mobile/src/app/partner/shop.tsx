import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { OfficePage, OfficeTitle } from '@/components/office/kit';
import { Button, Text } from '@/components/ui';
import { VerifiedBadge } from '@/components/verified-badge';
import { accountLabel } from '@/lib/account';
import { useAuth } from '@/lib/auth';
import { useSellerMode } from '@/lib/seller-mode';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

type IconName = keyof typeof Ionicons.glyphMap;

/** Shop settings: everything that used to sit in the buyer's profile under «Режим продавца». */
export default function PartnerShopScreen() {
  const styles = useStyles();
  const { session, signOut } = useAuth();
  const { seller } = useSellerMode();
  if (!seller) return null;

  return (
    <OfficePage>
      <OfficeTitle title={seller.name} after={seller.verified_at ? <VerifiedBadge size={26} /> : null} />
      <Text tone="muted" style={styles.sub}>{session ? accountLabel(session.user) : ''}</Text>

      <View style={styles.list}>
        <Row icon="storefront-outline" title="Профиль магазина и адрес" text="Название, адрес, 2ГИС, контакты" onPress={() => router.push('/shop/edit')} />
        <Row icon="qr-code-outline" title="Оплата по QR" text="Ваш QR и реквизиты, деньги сразу вам" onPress={() => router.navigate('/partner/payment')} />
        <Row
          icon="shield-checkmark-outline"
          title="Галочка «Проверенный магазин»"
          text={seller.verified_at ? 'Магазин проверен' : 'Покупатели охотнее заказывают у проверенных'}
          onPress={() => router.push('/shop/verify')}
        />
        <Row icon="help-circle-outline" title="Помощь" text="Как добавить товар" onPress={() => router.push('/seller-help')} />
        <Row icon="open-outline" title="Моя страница в Flava" text="Как магазин видят покупатели" onPress={() => router.push({ pathname: '/seller/[id]', params: { id: seller.id } })} />
      </View>

      <Button title="Выйти" variant="ghost" onPress={() => signOut()} style={styles.signOut} />
    </OfficePage>
  );
}

function Row({ icon, title, text, onPress }: { icon: IconName; title: string; text?: string; onPress: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.row}>
      <Ionicons name={icon} size={22} color={colors.accent} />
      <View style={styles.rowText}>
        <Text variant="label">{title}</Text>
        {text ? <Text variant="caption" tone="muted">{text}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  sub: { marginTop: -space.sm, marginBottom: space.sm },
  list: { gap: space.sm, width: '100%', maxWidth: 640 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg },
  rowText: { flex: 1, gap: 2 },
  signOut: { marginTop: space.xxl, alignSelf: 'flex-start' },
}));
