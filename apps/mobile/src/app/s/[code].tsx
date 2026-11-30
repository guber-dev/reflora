import { useLocalSearchParams } from 'expo-router';

import { LinkLanding } from '@/components/link-landing';

export default function ShareLinkScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  return <LinkLanding code={code} kind="share" />;
}
