// Old address of «Мои вишлисты»: wishlists now live in the «Вишлист» tab (Flava 2.0).
import { Redirect } from 'expo-router';
import { t, useT } from '@/lib/i18n';

export default function WishlistsRedirect() {
  const t = useT();
  return <Redirect href="/likes" />;
}
