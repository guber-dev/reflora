import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, View } from 'react-native';

import { useHeart } from '@/lib/heart';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

import { Text } from './ui';

const IMG = {
  down: require('@/assets/images/heart-down.png'),
  sad: require('@/assets/images/heart-sad.png'),
  verysad: require('@/assets/images/heart-verysad.png'),
};

/** Shown on the feed when the buyer hasn't given flowers for a long time; hidden until the next launch once closed. */
export function HeartBanner() {
  const styles = useStyles();
  const colors = useColors();
  const { mood, daysSinceGift } = useHeart();
  const [closed, setClosed] = useState(false);
  if (mood === 'ok' || closed) return null;
  return (
    <View style={styles.box}>
      <Image source={IMG[mood]} style={styles.img} resizeMode="contain" />
      <View style={styles.text}>
        <Text variant="label">{mood === 'verysad' ? 'Сердце совсем загрустило' : mood === 'sad' ? 'Сердцу грустно' : 'Сердце скучает'}</Text>
        <Text variant="caption" tone="muted">
          Вы давно не дарили цветы{daysSinceGift ? ` (${daysSinceGift} дн.)` : ''}. Порадуйте кого-нибудь.
        </Text>
        <Pressable accessibilityRole="button" onPress={() => router.push('/catalog')}>
          <Text variant="label" style={{ color: colors.accent }}>
            Подобрать букет
          </Text>
        </Pressable>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" hitSlop={10} onPress={() => setClosed(true)}>
        <Ionicons name="close" size={18} color={colors.textMuted} />
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  box: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
    padding: space.md,
    marginBottom: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  img: { width: 48, height: 43 },
  text: { flex: 1, gap: 2 },
}));
