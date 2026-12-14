// Old address of «Мои вишлисты»: wishlists now live in the «Вишлист» tab (Flava 2.0).
import { Redirect } from 'expo-router';

export default function WishlistsRedirect() {
  return <Redirect href="/likes" />;
}
