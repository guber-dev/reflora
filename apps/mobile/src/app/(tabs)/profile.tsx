import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { Button, Screen, Text } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { config } from '@/lib/config';
import { colors, radius, space } from '@/theme/tokens';

export default function ProfileScreen() {
  const { session, profile, signOut } = useAuth();
  const [copied, setCopied] = useState(false);

  if (!session) {
    return (
      <Screen>
        <Text variant="title">Профиль</Text>
        <EmptyState
          icon="person"
          title="Войдите в Reflora"
          text="Сохраняйте избранное, делитесь букетами и получайте баллы за приглашения."
          action={{ title: 'Войти или зарегистрироваться', href: '/auth' }}
        />
      </Screen>
    );
  }

  const inviteLink = profile ? `${config.siteUrl}/i/${profile.referral_code}` : '';

  return (
    <Screen scroll>
      <Text variant="title">{profile?.display_name || 'Профиль'}</Text>
      <Text tone="muted" style={styles.sub}>
        {session.user.phone ? `+${session.user.phone}` : session.user.email}
      </Text>

      <View style={styles.card}>
        <Text variant="label" tone="muted">
          Ваша ссылка-приглашение
        </Text>
        <Text variant="heading">{inviteLink}</Text>
        <Text variant="caption" tone="faint">
          За каждую покупку приглашённого друга вы получаете баллы.
        </Text>
        <Pressable
          onPress={async () => {
            await Clipboard.setStringAsync(inviteLink);
            setCopied(true);
          }}
          style={styles.copy}>
          <Ionicons name={copied ? 'checkmark' : 'copy'} size={16} color={colors.accentText} />
          <Text variant="label" style={{ color: colors.accentText }}>
            {copied ? 'Скопировано' : 'Скопировать'}
          </Text>
        </Pressable>
      </View>

      <Button title="Выйти" variant="secondary" onPress={signOut} style={styles.signOut} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  sub: { marginTop: space.xs, marginBottom: space.xl },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.sm },
  copy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    alignSelf: 'flex-start',
    backgroundColor: colors.accent,
    borderRadius: 999,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    marginTop: space.sm,
  },
  signOut: { marginTop: space.xxl },
});
