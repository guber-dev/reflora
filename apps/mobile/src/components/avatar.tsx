import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { View } from 'react-native';

import { publicUrl } from '@/lib/supabase';
import { Text } from '@/components/ui';
import { makeStyles, useColors } from '@/theme/theme';

/** Round profile picture: the uploaded photo, or the first letter of the name on the accent colour. */
export function Avatar({ path, name, size = 72 }: { path?: string | null; name?: string | null; size?: number }) {
  const styles = useStyles();
  const colors = useColors();
  const box = { width: size, height: size, borderRadius: size / 2 };
  if (path) return <Image source={{ uri: publicUrl('avatars', path) }} style={box} contentFit="cover" />;
  const letter = name?.trim()?.[0]?.toUpperCase();
  return (
    <View style={[styles.fallback, box]}>
      {letter ? <Text variant="title" style={{ color: colors.accentText, fontSize: size * 0.42, lineHeight: size * 0.5 }}>{letter}</Text> : <Ionicons name="person" size={size * 0.45} color={colors.accentText} />}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  fallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent },
}));
