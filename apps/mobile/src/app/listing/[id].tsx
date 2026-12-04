import { useLocalSearchParams } from 'expo-router';

import { ListingDetail } from '@/components/listing-detail';

export default function ListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ListingDetail id={id} />;
}
