import Ionicons from '@expo/vector-icons/Ionicons';
import { t } from '@/lib/i18n';

/** Blue check next to the name of a shop that an admin has verified. */
export const verifiedColor = '#3B9BFF';

export function VerifiedBadge({ size = 16 }: { size?: number }) {
  return <Ionicons name="checkmark-circle" size={size} color={verifiedColor} accessibilityLabel={t('Проверенный магазин')} />;
}
