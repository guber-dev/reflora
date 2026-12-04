import { Redirect } from 'expo-router';

/** Old seller link: the shop cabinet now lives at /partner (partner.flava.world). */
export default function Moved() {
  return <Redirect href="/partner/listings" />;
}
