import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { Button, Input, Screen, Text } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { showToast } from '@/lib/toast';
import { space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

/** Profile photo and name. */
export default function ProfileEditScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { session, profile, refreshProfile } = useAuth();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [avatar, setAvatar] = useState<string | null>(profile?.avatar_path ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick() {
    setError(null);
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.7 });
    if (r.canceled || !session) return;
    setBusy(true);
    try {
      const a = r.assets[0];
      const mime = a.mimeType ?? 'image/jpeg';
      const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
      const path = `${session.user.id}/avatar-${Date.now()}.${ext}`;
      const body = await (await fetch(a.uri)).arrayBuffer();
      const up = await supabase.storage.from('avatars').upload(path, body, { contentType: mime });
      if (up.error) throw up.error;
      const { error: e } = await supabase.from('profiles').update({ avatar_path: path }).eq('id', session.user.id);
      if (e) throw e;
      setAvatar(path);
      await refreshProfile();
    } catch {
      setError('Не получилось загрузить фото. Попробуйте другое (до 5 МБ).');
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!session) return;
    if (name.trim().length < 2) return setError('Имя слишком короткое');
    setBusy(true);
    setError(null);
    const { error: e } = await supabase.from('profiles').update({ display_name: name.trim() }).eq('id', session.user.id);
    setBusy(false);
    if (e) return setError('Не получилось сохранить имя');
    await refreshProfile();
    showToast('Сохранено');
    router.back();
  }

  return (
    <Screen scroll edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Pressable accessibilityRole="button" accessibilityLabel="Назад" onPress={() => (router.canGoBack() ? router.back() : router.replace('/profile'))} style={styles.round} hitSlop={6}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text variant="heading" style={styles.topTitle}>Мой профиль</Text>
        <View style={styles.spacer} />
      </View>
      <View style={styles.center}>
        <Avatar path={avatar} name={name} size={118} />
        <Button title={avatar ? 'Сменить фото' : 'Добавить фото'} variant="secondary" onPress={pick} loading={busy} />
      </View>
      <Input label="Имя" value={name} onChangeText={setName} maxLength={60} placeholder="Как к вам обращаться" />
      {error ? <Text tone="danger" style={styles.gap}>{error}</Text> : null}
      <Button title="Сохранить" onPress={save} loading={busy} style={styles.gap} />
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  topTitle: { flex: 1, textAlign: 'center', fontSize: 17.5 },
  round: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  spacer: { width: 42, height: 42 },
  center: { alignItems: 'center', gap: space.md, marginVertical: space.xl },
  gap: { marginTop: space.lg },
}));
